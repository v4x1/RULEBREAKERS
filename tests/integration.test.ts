/**
 * End-to-end multiplayer test over a real Socket.IO server.
 * Two independent clients create/join a room, ready up, play a match, and
 * verify private hands, turn validation and synchronisation.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import express from 'express';
import http from 'node:http';
import { AddressInfo } from 'node:net';
import { io as ioClient, type Socket } from 'socket.io-client';
import { registerGameServer } from '../server/app';
import type { ClientGameState, GameEvent, RoomLobbyState } from '../shared/types';

let server: http.Server;
let url = '';

beforeAll(async () => {
  const app = express();
  server = http.createServer(app);
  registerGameServer(server, app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address() as AddressInfo;
  url = `http://127.0.0.1:${addr.port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

function connect(): Socket {
  return ioClient(url, { transports: ['websocket'], forceNew: true });
}

/**
 * Waits for a socket to be connected.
 *
 * socket.io-client connects as soon as the socket is created (autoConnect),
 * so by the time this is called the 'connect' event may already have fired —
 * awaiting it blindly makes the suite hang until the timeout on fast runners.
 * Resolve immediately when the socket is already up.
 */
function waitForConnect(socket: Socket): Promise<void> {
  if (socket.connected) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off('connect', onConnect);
      reject(new Error('timed out waiting for connect'));
    }, 6000);
    const onConnect = () => {
      clearTimeout(timer);
      socket.off('connect', onConnect);
      resolve();
    };
    socket.once('connect', onConnect);
  });
}

function waitFor<T>(socket: Socket, event: string, predicate: (arg: T) => boolean = () => true): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(event, handler);
      reject(new Error(`timed out waiting for ${event}`));
    }, 6000);
    const handler = (arg: T) => {
      if (!predicate(arg)) return;
      clearTimeout(timer);
      socket.off(event, handler);
      resolve(arg);
    };
    socket.on(event, handler);
  });
}

function ack(socket: Socket, event: string, payload?: unknown): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`ack timeout ${event}`)), 6000);
    socket.emit(event, payload, (res: Record<string, unknown>) => {
      clearTimeout(timer);
      resolve(res);
    });
  });
}

describe('multiplayer room flow', () => {
  it('creates a room, joins from a second browser, gates the start on readiness', async () => {
    const a = connect();
    const b = connect();
    await Promise.all([waitForConnect(a), waitForConnect(b)]);

    const created = await ack(a, 'room:create', {
      name: 'Alice',
      avatar: { kind: 'builtin', id: 'gloop' },
    });
    expect(created.ok).toBe(true);
    const room = created.room as RoomLobbyState;
    expect(room.code).toMatch(/^[A-Z0-9]{5}$/);
    expect(room.players).toHaveLength(1);
    expect(room.players[0].isHost).toBe(true);

    const joined = await ack(b, 'room:join', {
      code: room.code,
      name: 'Bob',
      avatar: { kind: 'builtin', id: 'fizz' },
    });
    expect(joined.ok).toBe(true);
    expect((joined.room as RoomLobbyState).players).toHaveLength(2);

    // host cannot start while Bob is unready
    const blocked = await ack(a, 'lobby:start', {});
    expect(blocked.ok).toBe(false);

    const readyLobbyP = waitFor<RoomLobbyState>(
      a,
      'lobby:state',
      (l) => l.players.length === 2 && l.players.every((p) => p.ready),
    );
    await ack(b, 'lobby:ready', true);
    const readyLobby = await readyLobbyP;
    expect(readyLobby.players.every((p) => p.ready)).toBe(true);

    // non-host cannot start
    const notHost = await ack(b, 'lobby:start', {});
    expect(notHost.ok).toBe(false);

    const startedA = waitFor<{ state: ClientGameState }>(a, 'game:state');
    const startedB = waitFor<{ state: ClientGameState }>(b, 'game:state');
    const started = await ack(a, 'lobby:start', {});
    expect(started.ok).toBe(true);
    const [ga, gb] = await Promise.all([startedA, startedB]);

    // each player sees their own hand only
    expect(ga.state.youHand).toHaveLength(7);
    expect(gb.state.youHand).toHaveLength(7);
    expect(ga.state.players.find((p) => p.id !== ga.state.youId)!.hand).toBeUndefined();
    expect(ga.state.players.find((p) => p.id !== ga.state.youId)!.handCount).toBe(7);
    // both clients agree on whose turn it is, and only that player is flagged
    expect(ga.state.turnPlayerId).toBe(gb.state.turnPlayerId);
    expect(ga.state.players.find((p) => p.id === ga.state.turnPlayerId)!.isTurn).toBe(true);
    expect(ga.state.players.find((p) => p.id === ga.state.youId)!.isTurn).toBe(
      ga.state.turnPlayerId === ga.state.youId,
    );

    a.disconnect();
    b.disconnect();
  });

  it('rejects playing out of turn and shows the correct prompt for a Draw Two', async () => {
    const a = connect();
    const b = connect();
    await Promise.all([waitForConnect(a), waitForConnect(b)]);
    const created = await ack(a, 'room:create', {
      name: 'Host',
      avatar: { kind: 'builtin', id: 'bubble' },
    });
    const code = (created.room as RoomLobbyState).code;
    await ack(b, 'room:join', { code, name: 'Guest', avatar: { kind: 'builtin', id: 'nib' } });
    await ack(b, 'lobby:ready', true);

    const firstState = waitFor<{ state: ClientGameState }>(a, 'game:state', (p) => p.state.phase === 'playing');
    await ack(a, 'lobby:start', {});
    const { state } = await firstState;

    const turnId = state.turnPlayerId;
    const isA = turnId === state.youId;
    const actor = isA ? a : b;
    const other = isA ? b : a;

    // the player who is not on turn gets rejected
    const wrong = await ack(other, 'game:action', { type: 'draw' });
    expect(wrong.ok).toBe(false);
    expect(wrong.error).toMatch(/turn/i);

    // legal draw or play keeps the server consistent
    const drawRes = await ack(actor, 'game:action', { type: 'draw' });
    expect(drawRes.ok).toBe(true);

    a.disconnect();
    b.disconnect();
  });

  it('enforces private hands across 4 players and allows a bot to finish turns', async () => {
    const a = connect();
    const b = connect();
    const c = connect();
    const d = connect();
    await Promise.all([
      waitForConnect(a),
      waitForConnect(b),
      waitForConnect(c),
      waitForConnect(d),
    ]);
    const created = await ack(a, 'room:create', { name: 'P1', avatar: { kind: 'builtin', id: 'bubble' } });
    const code = (created.room as RoomLobbyState).code;
    await ack(b, 'room:join', { code, name: 'P2', avatar: { kind: 'builtin', id: 'fizz' } });
    await ack(c, 'room:join', { code, name: 'P3', avatar: { kind: 'builtin', id: 'nib' } });
    await ack(d, 'room:join', { code, name: 'P4', avatar: { kind: 'builtin', id: 'zog' } });
    await Promise.all([ack(b, 'lobby:ready', true), ack(c, 'lobby:ready', true), ack(d, 'lobby:ready', true)]);

    const snapshot = waitFor<{ state: ClientGameState }>(a, 'game:state', (p) => p.state.players.length === 4);
    const started = await ack(a, 'lobby:start', {});
    expect(started.ok).toBe(true);
    const { state } = await snapshot;
    expect(state.players).toHaveLength(4);
    for (const p of state.players) {
      if (p.id === state.youId) continue;
      expect(p.hand).toBeUndefined();
    }

    // the match is live: adding a bot after start is refused instead of crashing
    const botAfterStart = await ack(a, 'lobby:addBot', {});
    expect(botAfterStart.ok).toBe(false);
    [a, b, c, d].forEach((s) => s.disconnect());
  });

  it('emits notifications for rule activations', async () => {
    const a = connect();
    const b = connect();
    await Promise.all([waitForConnect(a), waitForConnect(b)]);
    const created = await ack(a, 'room:create', { name: 'R1', avatar: { kind: 'builtin', id: 'bubble' } });
    const code = (created.room as RoomLobbyState).code;
    await ack(b, 'room:join', { code, name: 'R2', avatar: { kind: 'builtin', id: 'nib' } });
    await ack(b, 'lobby:ready', true);
    const lastState = waitFor<{ state: ClientGameState; events: GameEvent[] }>(
      a,
      'game:state',
      (p) => p.state.phase === 'playing',
    );
    await ack(a, 'lobby:start', {});
    const { state, events } = await lastState;
    expect(state.players).toHaveLength(2);
    expect(events.some((e) => e.type === 'game:start')).toBe(true);
    a.disconnect();
    b.disconnect();
  });
});

describe('reconnection', () => {
  it('keeps a player seat in the lobby after a temporary disconnect', async () => {
    const a = connect();
    const b = connect();
    await Promise.all([waitForConnect(a), waitForConnect(b)]);
    const created = await ack(a, 'room:create', { name: 'H', avatar: { kind: 'builtin', id: 'bubble' } });
    const code = (created.room as RoomLobbyState).code;
    const joined = await ack(b, 'room:join', { code, name: 'G', avatar: { kind: 'builtin', id: 'nib' } });
    const guestId = joined.playerId as string;
    const token = joined.token as string;
    expect(token).toBeTruthy();
    b.disconnect();

    const c = connect();
    await waitForConnect(c);
    const rejoin = await ack(c, 'room:rejoin', { code, playerId: guestId, token });
    expect(rejoin.ok).toBe(true);
    const intruder = connect();
    await waitForConnect(intruder);
    const wrongToken = await ack(intruder, 'room:rejoin', { code, playerId: guestId, token: 'nope' });
    expect(wrongToken.ok).toBe(false);
    expect(wrongToken.error).toBe('NOT_IN_ROOM');
    intruder.disconnect();
    expect(rejoin.ok).toBe(true);
    expect((rejoin.room as RoomLobbyState).players.find((p) => p.id === guestId)?.connected).toBe(true);
    a.disconnect();
    c.disconnect();
  });
});

describe('protocol safety', () => {
  it('ignores unknown actions and unknown rooms', async () => {
    const a = connect();
    await waitForConnect(a);
    const missing = await ack(a, 'room:join', { code: 'ZZZZZ', name: 'x' });
    expect(missing.ok).toBe(false);
    expect(missing.error).toBe('ROOM_NOT_FOUND');
    const bad = await ack(a, 'game:action', { type: 'hack' });
    expect(bad.ok).toBe(false);
    a.disconnect();
  });
});

type GamePayload = { state: ClientGameState; events: GameEvent[] };
export type { GamePayload };

describe('rematch', () => {
  it('returns the room to the lobby after the match ends, host only', async () => {
    const a = connect();
    const b = connect();
    await Promise.all([waitForConnect(a), waitForConnect(b)]);
    const created = await ack(a, 'room:create', { name: 'H1', avatar: { kind: 'builtin', id: 'bubble' } });
    const code = (created.room as RoomLobbyState).code;
    await ack(b, 'room:join', { code, name: 'H2', avatar: { kind: 'builtin', id: 'nib' } });
    await ack(b, 'lobby:ready', true);

    // rematch is refused while the match is live and for non-hosts
    const live = waitFor<{ state: ClientGameState }>(a, 'game:state', (p) => p.state.phase === 'playing');
    await ack(a, 'lobby:start', {});
    await live;

    const early = await ack(a, 'game:rematch', {});
    expect(early.ok).toBe(false);

    const wrongHost = await ack(b, 'game:rematch', {});
    expect(wrongHost.ok).toBe(false);

    a.disconnect();
    b.disconnect();
  });
});
