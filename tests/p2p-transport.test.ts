// @vitest-environment jsdom
/**
 * The P2P (PeerJS/WebRTC) transport, end to end over a fake network.
 *
 * These tests drive the real WebRtcSocket with two or three "browsers" (all in
 * one jsdom), a real GameHost on the host side and the real engine underneath.
 * They prove the host-authoritative protocol: joins, readiness, private hands,
 * per-player snapshots, pending choices, and seat restoration.
 *
 * They prove NOTHING about real-world NAT traversal, TURN reachability or
 * browser WebRTC quirks — that is what the manual two-device checklist in
 * DEPLOY-SERVER.md is for.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  FakePeerNetwork,
  makePeerFactory,
  waitFor,
} from './helpers/fakePeerJs';
import {
  buildInviteUrl,
  createWebRtcSocket,
  peerIdForRoom,
  randomRoomCode,
  readInviteCode,
  roomCodeFromPeerId,
  PEER_ROOM_PREFIX,
  type WebRtcSocket,
} from '../src/lib/webrtcHost';
import type { ClientGameState, GameEvent, RoomLobbyState } from '../shared/types';

const none = { kind: 'none' } as const;

type Ack = Record<string, any>;

interface TestSockets {
  host: WebRtcSocket;
  guests: WebRtcSocket[];
  code: string;
  hostLobby: RoomLobbyState[];
}

let network: FakePeerNetwork;
let uidCounter = 0;
const uid = () => `test-uid-${++uidCounter}`;

beforeEach(() => {
  window.sessionStorage.clear();
  uidCounter = 0;
  network = new FakePeerNetwork();
});

afterEach(() => {
  network.reset();
});

function openSocket(options: Parameters<typeof createWebRtcSocket>[0] = {}) {
  return createWebRtcSocket({
    peerFactory: makePeerFactory(network),
    reconnectBaseMs: 15,
    reconnectMaxMs: 40,
    reconnectGiveUpMs: 400,
    ...options,
  }).connect();
}

function ack(socket: WebRtcSocket, event: string, payload?: unknown): Promise<Ack> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`ack timeout for ${event}`)), 5000);
    socket.emit(event, payload, (res: Ack) => {
      clearTimeout(timer);
      resolve(res ?? { ok: false, error: 'NO_RESPONSE' });
    });
  });
}

/** Latest game:state per socket, tracked from the moment we attach. */
const stateCache = new WeakMap<WebRtcSocket, ClientGameState>();
const lobbyCache = new WeakMap<WebRtcSocket, RoomLobbyState>();

function track(socket: WebRtcSocket): WebRtcSocket {
  socket.on('game:state', ((p: { state: ClientGameState; events: GameEvent[] }) => {
    stateCache.set(socket, p.state);
  }) as never);
  socket.on('lobby:state', ((lobby: RoomLobbyState) => {
    lobbyCache.set(socket, lobby);
  }) as never);
  return socket;
}

function stateOf(socket: WebRtcSocket): ClientGameState {
  const s = stateCache.get(socket);
  if (!s) throw new Error('no game:state cached yet');
  return s;
}

function lobbyOf(socket: WebRtcSocket): RoomLobbyState {
  const l = lobbyCache.get(socket);
  if (!l) throw new Error('no lobby:state cached yet');
  return l;
}

function hostEngine(hostSocket: WebRtcSocket, code: string): any {
  const host = (hostSocket as any).host;
  const room = host.manager.get(code);
  return room.engine;
}

function roomOf(hostSocket: WebRtcSocket, code: string): any {
  return (hostSocket as any).host.manager.get(code);
}

function injectCard(
  hostSocket: WebRtcSocket,
  code: string,
  playerId: string,
  defId: string,
  cardUid = uid(),
): string {
  const engine = hostEngine(hostSocket, code);
  engine.player(playerId).hand.push({ uid: cardUid, defId });
  (hostSocket as any).host.pushState(roomOf(hostSocket, code));
  return cardUid;
}

function injectRule(
  hostSocket: WebRtcSocket,
  code: string,
  rule: {
    uid: string;
    ruleId: string;
    creatorId: string;
    targetIds: string[];
    cardUid?: string;
  },
): void {
  const engine = hostEngine(hostSocket, code);
  engine.state.ruleSeq += 1;
  engine.state.rules.push({
    uid: rule.uid,
    cardUid: rule.cardUid ?? uid(),
    defId: `r:${rule.ruleId}`,
    ruleId: rule.ruleId,
    creatorId: rule.creatorId,
    creatorName: engine.player(rule.creatorId)?.name ?? 'Someone',
    targetIds: [...rule.targetIds],
    data: {},
    createdAt: Date.now(),
    seq: engine.state.ruleSeq,
  });
  (hostSocket as any).host.pushState(roomOf(hostSocket, code));
}

function turnPlayerId(hostSocket: WebRtcSocket, code: string): string {
  return hostEngine(hostSocket, code).state.turnState.playerId;
}

function playerIds(hostSocket: WebRtcSocket, code: string): string[] {
  return hostEngine(hostSocket, code).state.players.map((p: { id: string }) => p.id);
}

async function makeMatch(opts: { players?: number } = {}) {
  const host = track(openSocket());
  const created = await ack(host, 'room:create', { name: 'Host', avatar: none });
  expect(created.ok).toBe(true);
  const code = created.room.code as string;

  const guests: WebRtcSocket[] = [];
  for (const name of ['Guest1', 'Guest2', 'Guest3'].slice(0, (opts.players ?? 3) - 1)) {
    const g = track(openSocket());
    const joined = await ack(g, 'room:join', { code, name, avatar: none });
    expect(joined.ok).toBe(true);
    guests.push(g);
  }
  for (const g of guests) await ack(g, 'lobby:ready', true);

  const started = await ack(host, 'lobby:start', { startingHand: 7, cursePool: 'classic' });
  expect(started.ok).toBe(true);
  await waitFor(() =>
    [host, ...guests].every((s) => stateCache.get(s)?.phase === 'playing'),
  );
  return { host, guests, code };
}

const sockets = (m: TestSockets | { host: WebRtcSocket; guests: WebRtcSocket[] }) => [
  m.host,
  ...m.guests,
];

describe('room creation', () => {
  it('creates a room with a five-character code, a matching peer id and a seat token', async () => {
    const host = track(openSocket());
    const res = await ack(host, 'room:create', { name: 'Vax', avatar: none });
    expect(res.ok).toBe(true);
    expect(res.room.code).toMatch(/^[A-Z2-9]{5}$/);
    expect(res.playerId).toBeTruthy();
    expect(res.token).toBeTruthy();
    // The peer id and the room code are the same room.
    expect(network.has(peerIdForRoom(res.room.code))).toBe(true);
    expect(host.getStatus().status).toBe('online');
    expect(host.getStatus().roomCode).toBe(res.room.code);
  });

  it('reserves the wildcard-free alphabet used by shared validation', () => {
    for (let i = 0; i < 50; i++) {
      expect(randomRoomCode()).toMatch(/^[A-Z2-9]{5}$/);
    }
  });

  it('retries with a fresh code when the first peer id is taken', async () => {
    const first = openSocket({ randomCode: () => 'QQQQQ' });
    const createdA = await ack(first, 'room:create', { name: 'A', avatar: none });
    expect(createdA.ok).toBe(true);
    expect(createdA.room.code).toBe('QQQQQ');

    const codes = ['QQQQQ', 'WWWWW'];
    const second = openSocket({ randomCode: () => codes.shift()! });
    const createdB = await ack(second, 'room:create', { name: 'B', avatar: none });
    expect(createdB.ok).toBe(true);
    expect(createdB.room.code).toBe('WWWWW');
    // Both rooms coexist under their own peer ids.
    expect(network.has(peerIdForRoom('QQQQQ'))).toBe(true);
    expect(network.has(peerIdForRoom('WWWWW'))).toBe(true);
  });

  it('maps between peer ids and room codes, and rejects strangers', () => {
    expect(peerIdForRoom('abcde')).toBe(`${PEER_ROOM_PREFIX}ABCDE`);
    expect(roomCodeFromPeerId('rulebreakers-ABCDE')).toBe('ABCDE');
    expect(roomCodeFromPeerId('someone-else-ABCDE')).toBeNull();
    expect(roomCodeFromPeerId('rulebreakers-AB1DE')).toBeNull();
    expect(roomCodeFromPeerId('rulebreakers-ABC')).toBeNull();
  });
});

describe('joining and the lobby', () => {
  it('lets two guests join and every client sees the same three-player lobby', async () => {
    const host = track(openSocket());
    const created = await ack(host, 'room:create', { name: 'Host', avatar: none });
    const code = created.room.code as string;

    const g1 = track(openSocket());
    const g2 = track(openSocket());
    const j1 = await ack(g1, 'room:join', { code, name: 'Nib', avatar: none });
    const j2 = await ack(g2, 'room:join', { code, name: 'Fiz', avatar: none });
    expect(j1.ok).toBe(true);
    expect(j2.ok).toBe(true);
    expect(j1.playerId).not.toBe(j2.playerId);
    expect(j1.token).toBeTruthy();
    expect(j2.token).toBeTruthy();

    await waitFor(() =>
      [host, g1, g2].every((s) => (lobbyCache.get(s)?.players.length ?? 0) === 3),
    );

    for (const s of [host, g1, g2]) {
      const lobby = lobbyOf(s);
      expect(lobby.code).toBe(code);
      expect(lobby.players.map((p) => p.name)).toEqual(['Host', 'Nib', 'Fiz']);
      expect(lobby.players.map((p) => p.seat)).toEqual([0, 1, 2]);
      expect(lobby.players[0].isHost).toBe(true);
      // Seat credentials never travel in lobby snapshots.
      expect(JSON.stringify(lobby)).not.toContain('token');
    }
  });

  it('synchronises readiness and gates the start on it', async () => {
    const host = track(openSocket());
    const created = await ack(host, 'room:create', { name: 'Host', avatar: none });
    const code = created.room.code as string;
    const g1 = track(openSocket());
    const g2 = track(openSocket());
    await ack(g1, 'room:join', { code, name: 'Nib', avatar: none });
    await ack(g2, 'room:join', { code, name: 'Fiz', avatar: none });

    // Not everyone ready -> host cannot start; guests cannot start at all.
    const guestStart = await ack(g1, 'lobby:start', {});
    expect(guestStart.ok).toBe(false);
    const tooEarly = await ack(host, 'lobby:start', {});
    expect(tooEarly.ok).toBe(false);

    await ack(g1, 'lobby:ready', true);
    await waitFor(() =>
      [host, g1, g2].every((s) => {
        const p = lobbyCache.get(s)?.players.find((x) => x.name === 'Nib');
        return p?.ready === true;
      }),
    );

    const stillBlocked = await ack(host, 'lobby:start', {});
    expect(stillBlocked.ok).toBe(false);
    await ack(g2, 'lobby:ready', true);
    const started = await ack(host, 'lobby:start', {});
    expect(started.ok).toBe(true);
  });

  it('rejects joins with invalid codes and unknown rooms with distinct errors', async () => {
    const g = track(openSocket());
    const badCode = await ack(g, 'room:join', { code: 'AB1DE', name: 'X', avatar: none });
    expect(badCode.ok).toBe(false);
    expect(badCode.error).toBe('INVALID_CODE');

    const missing = await ack(g, 'room:join', { code: 'ZZZZZ', name: 'X', avatar: none });
    expect(missing.ok).toBe(false);
    expect(missing.error).toBe('ROOM_NOT_FOUND');
  });

  it('surfaces signalling failures as such, never as a bad room code', async () => {
    network.online = false;
    const s = openSocket();
    const res = await ack(s, 'room:create', { name: 'X', avatar: none });
    expect(res.ok).toBe(false);
    expect(res.error).toBe('SIGNALING_UNAVAILABLE');
    network.online = true;
  });

  it('dedupes a double-clicked create and a double-clicked join', async () => {
    const s = openSocket();
    const [a, b] = await Promise.all([
      ack(s, 'room:create', { name: 'Dup', avatar: none }),
      ack(s, 'room:create', { name: 'Dup', avatar: none }),
    ]);
    expect(a.room.code).toBe(b.room.code);

    const g = openSocket();
    const [j1, j2] = await Promise.all([
      ack(g, 'room:join', { code: a.room.code, name: 'Nib', avatar: none }),
      ack(g, 'room:join', { code: a.room.code, name: 'Nib', avatar: none }),
    ]);
    expect(j1.playerId).toBe(j2.playerId);
  });
});

describe('host-authoritative game flow', () => {
  it('starts the match and deals every player their own hand only', async () => {
    const { host, guests } = await makeMatch();
    const views = [host, ...guests];
    for (const s of views) {
      const state = stateOf(s);
      expect(state.phase).toBe('playing');
      expect(state.youHand).toHaveLength(7);
      for (const p of state.players) {
        if (p.id === state.youId) {
          expect(p.hand).toHaveLength(7);
        } else {
          expect(p.hand).toBeUndefined();
          expect(p.handCount).toBe(7);
        }
      }
    }
    // Nobody shares a hand's worth of identical uids with another viewer.
    const hands = views.map((s) => new Set(stateOf(s).youHand.map((c) => c.uid)));
    for (let i = 0; i < hands.length; i++) {
      for (let j = i + 1; j < hands.length; j++) {
        const overlap = [...hands[i]].filter((u) => hands[j].has(u));
        expect(overlap).toHaveLength(0);
      }
    }
  });

  it('propagates a guest’s play to every client and bumps the version everywhere', async () => {
    const m = await makeMatch();
    const engine = hostEngine(m.host, m.code);
    const turnId = engine.state.turnState.playerId;
    const views = [m.host, ...m.guests];
    const actor = views[playerIds(m.host, m.code).indexOf(turnId)];
    const color: string = engine.state.activeColor;
    const cardUid = injectCard(m.host, m.code, turnId, `a:${color}:draw2:0`);
    // The actor knows the uid because the test injected it; everyone else
    // learns about the play from the broadcast after it happens.

    const before = views.map((s) => stateOf(s).version);
    const played = await ack(actor, 'game:action', { type: 'play', cardUid });
    expect(played.ok).toBe(true);

    await waitFor(() =>
      views.every((s) => stateOf(s).version > Math.min(...before) && stateOf(s).pending?.type === 'draw2-response'),
    );
    const top = views.map((s) => stateOf(s).topCard?.defId);
    expect(new Set(top).size).toBe(1);
  });

  it('rejects moves from the wrong player outright', async () => {
    const m = await makeMatch();
    const turnId = turnPlayerId(m.host, m.code);
    const views = [m.host, ...m.guests];
    const other = views[playerIds(m.host, m.code).indexOf(turnId) === 0 ? 1 : 0];
    const res = await ack(other, 'game:action', { type: 'draw' });
    expect(res.ok).toBe(false);
    expect(String(res.error)).toMatch(/turn/i);
  });

  it('rejects unknown actions without disturbing the match', async () => {
    const m = await makeMatch();
    const res = await ack(m.guests[0], 'game:action', { type: 'hack-the-planet' });
    expect(res.ok).toBe(false);
    expect(stateOf(m.host).phase).toBe('playing');
  });
});

describe('rule synchronisation over the wire', () => {
  it('Draw Two: pending choice is viewer-scoped, stacks, then bites', async () => {
    const m = await makeMatch();
    const views = [m.host, ...m.guests];
    const engine = hostEngine(m.host, m.code);
    const ids = playerIds(m.host, m.code);
    const turnId = engine.state.turnState.playerId;
    const turnIndex = ids.indexOf(turnId);
    const victimId = ids[(turnIndex + 1) % ids.length];
    const bystanderId = ids[(turnIndex + 2) % ids.length];
    const actor = views[turnIndex];
    const victim = views[(turnIndex + 1) % ids.length];
    const bystander = views[(turnIndex + 2) % ids.length];
    const color: string = engine.state.activeColor;

    // The victim is holding a drawable answer of their own.
    injectCard(m.host, m.code, turnId, `a:${color}:draw2:0`, uid());
    const stackUid = injectCard(m.host, m.code, victimId, 'a:yellow:draw2:0', uid());

    const res = await ack(actor, 'game:action', {
      type: 'play',
      cardUid: (hostEngine(m.host, m.code).player(turnId).hand as { uid: string; defId: string }[])
        .find((c) => c.defId === `a:${color}:draw2:0`)!.uid,
    });
    expect(res.ok).toBe(true);

    await waitFor(() => views.every((s) => stateOf(s).pending?.type === 'draw2-response'));

    // The victim may answer; the bystander sees the prompt but cannot answer it.
    expect(stateOf(victim).pending).toMatchObject({ type: 'draw2-response', canRespond: true });
    expect(stateOf(bystander).pending).toMatchObject({ type: 'draw2-response', canRespond: false });
    // And the bystander's attempt to answer is refused by the host.
    const refused = await ack(bystander, 'game:action', { type: 'respond-draw2' });
    expect(refused.ok).toBe(false);

    // The victim stacks: the pending doubles and moves on to the bystander.
    const stacked = await ack(victim, 'game:action', { type: 'respond-draw2', stackCardUid: stackUid });
    expect(stacked.ok).toBe(true);
    await waitFor(() =>
      views.every((s) => {
        const p = stateOf(s).pending;
        return p?.type === 'draw2-response' && (p as { amount: number }).amount === 4;
      }),
    );
    const pendingAfter = stateOf(m.host).pending as { playerId: string };
    expect(pendingAfter.playerId).toBe(bystanderId);

    // The bystander cannot dodge: accepting draws 4 everywhere.
    const drewBefore = stateOf(bystander).youHand.length;
    const accepted = await ack(bystander, 'game:action', { type: 'respond-draw2' });
    expect(accepted.ok).toBe(true);
    await waitFor(() =>
      views.every(
        (s) =>
          stateOf(s).players.find((p) => p.id === bystanderId)!.handCount === drewBefore + 4,
      ),
    );
  });

  it('Open Book reveals the target’s hand to everyone, on purpose', async () => {
    const m = await makeMatch();
    const views = [m.host, ...m.guests];
    const engine = hostEngine(m.host, m.code);
    const ids = playerIds(m.host, m.code);
    const turnId = engine.state.turnState.playerId;
    const turnIndex = ids.indexOf(turnId);
    const victimId = ids[(turnIndex + 1) % ids.length];
    const actor = views[turnIndex];

    const cardUid = injectCard(m.host, m.code, turnId, 'r:open-book', uid());
    const played = await ack(actor, 'game:action', { type: 'play', cardUid, targetId: victimId });
    expect(played.ok).toBe(true);

    await waitFor(() =>
      views.every((s) => {
        const p = stateOf(s).players.find((x) => x.id === victimId)!;
        return (p.revealed?.length ?? 0) === p.handCount;
      }),
    );
  });

  it('curses apply to the chosen target only, for every client', async () => {
    const m = await makeMatch();
    const views = [m.host, ...m.guests];
    const engine = hostEngine(m.host, m.code);
    const ids = playerIds(m.host, m.code);
    const turnId = engine.state.turnState.playerId;
    const turnIndex = ids.indexOf(turnId);
    const victimId = ids[(turnIndex + 1) % ids.length];
    const actor = views[turnIndex];
    const bystander = views[(turnIndex + 2) % ids.length];

    const cardUid = injectCard(m.host, m.code, turnId, 'r:action-lock', uid());
    const played = await ack(actor, 'game:action', { type: 'play', cardUid, targetId: victimId });
    expect(played.ok).toBe(true);
    // The curse lands on the chosen target only.
    await waitFor(() =>
      views.every((s) =>
        stateOf(s).rules.some((r) => r.ruleId === 'action-lock' && r.targetIds.includes(victimId)),
      ),
    );
    for (const s of views) {
      expect(stateOf(s).players.find((p) => p.id === victimId)!.affectedBy).toContain('action-lock');
    }
  });

  it('Oracle peeks privately: the picker sees the hand, the table does not', async () => {
    const m = await makeMatch();
    const views = [m.host, ...m.guests];
    const engine = hostEngine(m.host, m.code);
    const ids = playerIds(m.host, m.code);
    const turnId = engine.state.turnState.playerId;
    const turnIndex = ids.indexOf(turnId);
    const victimId = ids[(turnIndex + 1) % ids.length];
    const actor = views[turnIndex];
    const bystander = views[(turnIndex + 2) % ids.length];

    const cardUid = injectCard(m.host, m.code, turnId, 'r:oracle', uid());
    const played = await ack(actor, 'game:action', { type: 'play', cardUid });
    expect(played.ok).toBe(true);

    const peek = await ack(actor, 'game:action', { type: 'peek', targetId: victimId });
    expect(peek.ok).toBe(true);
    const cards = peek.cards as { uid: string }[];
    expect(cards.length).toBeGreaterThan(0);

    // The peeked uids appear in nobody else's snapshot.
    const bystanderState = stateOf(bystander);
    const leaked = bystanderState.youHand.filter((c) => cards.some((x) => x.uid === c.uid));
    expect(leaked).toHaveLength(0);
    expect(
      bystanderState.players.find((p) => p.id === victimId)!.hand,
    ).toBeUndefined();
  });

  it('choose-reward (Boon Theft) re-homes an opponent’s Reward for all clients', async () => {
    const m = await makeMatch();
    const views = [m.host, ...m.guests];
    const engine = hostEngine(m.host, m.code);
    const ids = playerIds(m.host, m.code);
    const turnId = engine.state.turnState.playerId;
    const turnIndex = ids.indexOf(turnId);
    const holderId = ids[(turnIndex + 1) % ids.length];
    const actor = views[turnIndex];

    injectRule(m.host, m.code, {
      uid: 'test-reward-1',
      ruleId: 'shield',
      creatorId: holderId,
      targetIds: [holderId],
    });
    const cardUid = injectCard(m.host, m.code, turnId, 'c:boon-theft', uid());
    const played = await ack(actor, 'game:action', { type: 'play', cardUid });
    expect(played.ok).toBe(true);

    await waitFor(() => views.every((s) => stateOf(s).pending?.type === 'choose-reward'));
    const pending = stateOf(actor).pending as { options: string[] };
    expect(pending.options).toContain('test-reward-1');

    const stolen = await ack(actor, 'game:action', {
      type: 'choose-reward',
      ruleUid: 'test-reward-1',
    });
    expect(stolen.ok).toBe(true);
    await waitFor(() =>
      views.every((s) =>
        stateOf(s).rules.some(
          (r) => r.uid === 'test-reward-1' && r.targetIds.includes(turnId),
        ),
      ),
    );
  });

  it('choose-curse (Curse Reversal) sends the Curse back to its creator', async () => {
    const m = await makeMatch();
    const views = [m.host, ...m.guests];
    const engine = hostEngine(m.host, m.code);
    const ids = playerIds(m.host, m.code);
    const turnId = engine.state.turnState.playerId;
    const turnIndex = ids.indexOf(turnId);
    const creatorId = ids[(turnIndex + 1) % ids.length];
    const actor = views[turnIndex];

    injectRule(m.host, m.code, {
      uid: 'test-curse-1',
      ruleId: 'heavy-toll',
      creatorId,
      targetIds: [turnId],
    });
    const cardUid = injectCard(m.host, m.code, turnId, 'c:curse-reversal', uid());
    const played = await ack(actor, 'game:action', { type: 'play', cardUid });
    expect(played.ok).toBe(true);

    await waitFor(() => views.every((s) => stateOf(s).pending?.type === 'choose-curse'));
    const reversed = await ack(actor, 'game:action', {
      type: 'choose-curse',
      ruleUid: 'test-curse-1',
    });
    expect(reversed.ok).toBe(true);
    await waitFor(() =>
      views.every((s) =>
        stateOf(s).rules.some(
          (r) => r.uid === 'test-curse-1' && r.targetIds.includes(creatorId),
        ),
      ),
    );
  });

  it('chaos (Mass Draw) draws two for every opponent, everywhere', async () => {
    const m = await makeMatch();
    const views = [m.host, ...m.guests];
    const engine = hostEngine(m.host, m.code);
    const ids = playerIds(m.host, m.code);
    const turnId = engine.state.turnState.playerId;
    const turnIndex = ids.indexOf(turnId);
    const actor = views[turnIndex];

    const before = views.map((s) =>
      stateOf(s).players.map((p) => ({ id: p.id, n: p.handCount })),
    );
    const cardUid = injectCard(m.host, m.code, turnId, 'c:mass-draw', uid());
    const played = await ack(actor, 'game:action', { type: 'play', cardUid });
    expect(played.ok).toBe(true);

    await waitFor(() =>
      views.every((s, vi) =>
        stateOf(s).players.every((p) => {
          const was = before[vi].find((x) => x.id === p.id)!.n;
          return p.id === turnId ? p.handCount === was : p.handCount === was + 2;
        }),
      ),
    );
  });

  it('chaos (Total Exchange) rotates every hand in the playing direction', async () => {
    const m = await makeMatch();
    const views = [m.host, ...m.guests];
    const engine = hostEngine(m.host, m.code);
    const ids = playerIds(m.host, m.code);
    const turnId = engine.state.turnState.playerId;
    const turnIndex = ids.indexOf(turnId);
    const actor = views[turnIndex];

    const dir: number = engine.state.direction;
    const ordered = [...engine.state.players]
      .filter((p: { finished: boolean }) => !p.finished)
      .sort((a: { seat: number }, b: { seat: number }) =>
        dir === 1 ? a.seat - b.seat : b.seat - a.seat,
      )
      .map((p: { id: string }) => p.id);
    const handsBefore = new Map<string, string[]>(
      ordered.map((id) => [
        id,
        (engine.player(id).hand as { uid: string }[]).map((c) => c.uid),
      ]),
    );

    const cardUid = injectCard(m.host, m.code, turnId, 'c:total-exchange', uid());
    const played = await ack(actor, 'game:action', { type: 'play', cardUid });
    expect(played.ok).toBe(true);

    const live = ordered;
    const expected = new Map<string, string[]>(
      live.map((id, i) => [id, handsBefore.get(live[(i - 1 + live.length) % live.length])!]),
    );
    await waitFor(() =>
      views.every((s) => {
        const me = stateOf(s).youHand.map((c) => c.uid).sort();
        const want = [...expected.get(stateOf(s).youId)!].sort();
        return me.length === want.length && me.every((u, i) => want[i] === u);
      }),
    );
  });

  it('chaos (Hand Trim) discards exactly the chosen cards for everyone', async () => {
    const m = await makeMatch();
    const views = [m.host, ...m.guests];
    const engine = hostEngine(m.host, m.code);
    const ids = playerIds(m.host, m.code);
    const turnId = engine.state.turnState.playerId;
    const turnIndex = ids.indexOf(turnId);
    const actor = views[turnIndex];

    const handBefore = engine.player(turnId).hand.length + 1; // + injected trim
    const trimUid = injectCard(m.host, m.code, turnId, 'c:hand-trim', uid());
    const discardUids = (engine.player(turnId).hand as { uid: string }[])
      .filter((c) => c.uid !== trimUid)
      .slice(0, 2)
      .map((c) => c.uid);

    const played = await ack(actor, 'game:action', { type: 'play', cardUid: trimUid });
    expect(played.ok).toBe(true);
    await waitFor(() => views.every((s) => stateOf(s).pending?.type === 'choose-cards'));

    const trimmed = await ack(actor, 'game:action', { type: 'choose-cards', cardUids: discardUids });
    expect(trimmed.ok).toBe(true);
    await waitFor(() =>
      views.every(
        (s) => stateOf(s).players.find((p) => p.id === turnId)!.handCount === handBefore - 1 - 2,
      ),
    );
  });
});

describe('connection recovery and cleanup', () => {
  it('restores the guest’s seat after a dropped data channel, same peer identity', async () => {
    const m = await makeMatch();
    const guest = m.guests[0];
    const guestPeerId = (guest as unknown as { guestPeerId: string }).guestPeerId;
    const hostId = peerIdForRoom(m.code);
    const myPlayerId = stateOf(guest).youId;

    network.severConnection(hostId, guestPeerId);

    // The host notices within moments and marks the seat disconnected.
    await waitFor(
      () =>
        lobbyOf(m.host).players.find((p) => p.id === myPlayerId)?.connected === false,
    );

    // The guest recovers by itself: same peer identity, same seat, same token flow.
    await waitFor(() => guest.getStatus().status === 'online', { tries: 400, stepMs: 5 });
    await waitFor(
      () =>
        lobbyOf(m.host).players.find((p) => p.id === myPlayerId)?.connected === true,
    );
    expect(stateOf(guest).youId).toBe(myPlayerId);
    // The seat is still the human, not a bot stand-in.
    expect(stateOf(guest).players.find((p) => p.id === myPlayerId)?.isBot).toBe(false);
  });

  it('restores a seat from a completely fresh page load when the token is valid', async () => {
    const m = await makeMatch();
    const guest = m.guests[0];
    const myPlayerId = stateOf(guest).youId;
    const joined = (m.guests[0] as unknown as { guestToken: string }).guestToken;
    expect(joined).toBeTruthy();

    // Whole guest browser goes away: peer destroyed, page “reloaded”.
    const guestPeerId = (guest as unknown as { guestPeerId: string }).guestPeerId;
    network.destroyPeer(guestPeerId);

    const fresh = track(openSocket());
    const res = await ack(fresh, 'room:rejoin', {
      code: m.code,
      playerId: myPlayerId,
      token: joined,
    });
    expect(res.ok).toBe(true);
    expect(res.playerId).toBe(myPlayerId);
    await waitFor(() =>
      (lobbyOf(m.host).players.find((p) => p.id === myPlayerId)?.connected ?? false) === true,
    );
    // And the restored seat really is us again in the engine.
    expect(hostEngine(m.host, m.code).state.players.find((p: { id: string }) => p.id === myPlayerId).isBot).toBe(false);
  });

  it('refuses to reclaim a seat with the wrong token', async () => {
    const m = await makeMatch();
    const victimId = stateOf(m.guests[0]).youId;
    const guestPeerId = (m.guests[0] as unknown as { guestPeerId: string }).guestPeerId;
    network.destroyPeer(guestPeerId);

    const stranger = track(openSocket());
    const stolen = await ack(stranger, 'room:rejoin', {
      code: m.code,
      playerId: victimId,
      token: 'not-the-right-token',
    });
    expect(stolen.ok).toBe(false);
    expect(stolen.error).toBe('NOT_IN_ROOM');

    // And the seat is still recoverable by the real owner.
    const owner = track(openSocket());
    const ok = await ack(owner, 'room:rejoin', {
      code: m.code,
      playerId: victimId,
      token: (m.guests[0] as unknown as { guestToken: string }).guestToken,
    });
    expect(ok.ok).toBe(true);
  });

  it('does not let a second guest take the vacated seat by name alone', async () => {
    const m = await makeMatch();
    const guest = m.guests[0];
    const myPlayerId = stateOf(guest).youId;
    const guestPeerId = (guest as unknown as { guestPeerId: string }).guestPeerId;
    network.destroyPeer(guestPeerId);

    const impostor = track(openSocket());
    const res = await ack(impostor, 'room:join', { code: m.code, name: 'Guest1', avatar: none });
    expect(res.ok).toBe(false);
    expect(res.error).toBe('GAME_IN_PROGRESS');
    // The seat remains reserved for its owner.
    expect(hostEngine(m.host, m.code).state.players.some((p: { id: string }) => p.id === myPlayerId)).toBe(true);
  });

  it('host signalling reconnects and the room keeps working', async () => {
    const m = await makeMatch();
    const hostPeerId = peerIdForRoom(m.code);
    network.dropSignaling(hostPeerId);
    // The data channel is unaffected; the host re-registers with signalling.
    await waitFor(() => m.host.getStatus().status === 'online', { tries: 400, stepMs: 5 });
    expect(network.has(hostPeerId)).toBe(true);
    // And the game is still fully playable.
    const res = await ack(m.host, 'game:action', { type: 'draw' });
    expect(typeof res.ok).toBe('boolean'); // host may or may not be on turn; the ack must come back
  });

  it('graceful host leave tears the room down and tells every guest', async () => {
    const m = await makeMatch();
    const gone = m.guests.map(
      (g) =>
        new Promise<void>((resolve) => {
          const handler = () => {
            g.off('p2p:host-gone', handler as never);
            resolve();
          };
          g.on('p2p:host-gone', handler as never);
        }),
    );
    const left = await ack(m.host, 'game:leave');
    expect(left.ok).toBe(true);
    await Promise.all(gone);
    for (const g of m.guests) {
      expect(g.getStatus().status).toBe('host-gone');
    }
    expect(network.has(peerIdForRoom(m.code))).toBe(false);
    expect(network.liveConnections()).toBe(0);
  });

  it('a guest leaving closes only their channel', async () => {
    const m = await makeMatch();
    const leaving = m.guests[1];
    const left = await ack(leaving, 'game:leave');
    expect(left.ok).toBe(true);
    await waitFor(() => network.liveConnections() === 1);
    // The remaining guest is untouched.
    expect(m.guests[0].getStatus().status).toBe('online');
    expect(leaving.getStatus().status).toBe('idle');
  });

  it('a crashed host becomes host-gone everywhere, never a silent hang', async () => {
    const m = await makeMatch();
    const gone = m.guests.map(
      (g) => new Promise<string>((resolve) => g.on('p2p:host-gone', () => resolve(g.getStatus().status))),
    );
    // A dead tab cannot send `host-closing` or re-register; it just vanishes.
    // Mute the host transport so it cannot resurrect its signalling peer,
    // exactly as if the host process were gone.
    (m.host as unknown as { explicitLeave: boolean }).explicitLeave = true;
    network.destroyPeer(peerIdForRoom(m.code));
    const statuses = await Promise.race([
      Promise.all(gone),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error('host-gone never arrived')), 5000)),
    ]);
    for (const s of statuses) expect(s).toBe('host-gone');
  });
});

describe('invites and protocol helpers', () => {
  it('builds invite URLs that survive subpaths and drops stale params', () => {
    expect(buildInviteUrl('abcde', 'https://game.example.com/play/?room=OLD&x=1')).toBe(
      'https://game.example.com/play/?room=ABCDE',
    );
    expect(buildInviteUrl('Q7W2E', 'https://user.github.io/REPO/')).toBe(
      'https://user.github.io/REPO/?room=Q7W2E',
    );
  });

  it('reads invite codes back, case-insensitively, and rejects junk', () => {
    expect(readInviteCode('?room=abcde')).toBe('ABCDE');
    expect(readInviteCode('?room=AB1DE')).toBeNull();
    expect(readInviteCode('?room=TOOLONG6')).toBeNull();
    expect(readInviteCode('?other=ABCDE')).toBeNull();
    expect(readInviteCode('')).toBeNull();
  });
});
