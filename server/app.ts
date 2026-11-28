import type express from 'express';
import type http from 'node:http';
import { Server } from 'socket.io';
import { RoomManager, pickBotName, type Room } from './rooms';
import { GameError, MAX_PLAYERS } from './engine';
import type { AvatarRef, GameEvent, GameOptions } from '../shared/types';
import { Rng } from './rng';

const manager = new RoomManager();
let io: Server;

const roomsBySocket = new Map<string, { code: string; playerId: string }>();
const socketByPlayer = new Map<string, string>();
const lastEventsSent = new Map<string, number>();
const botTimers = new Map<string, NodeJS.Timeout>();
const disconnectTimers = new Map<string, NodeJS.Timeout>();

function safeAvatar(a: unknown): AvatarRef {
  if (!a || typeof a !== 'object') return { kind: 'builtin', id: 'bubble' };
  const obj = a as { kind?: string; id?: string; data?: string };
  if (obj.kind === 'upload' && typeof obj.data === 'string') {
    if (!obj.data.startsWith('data:image/')) return { kind: 'builtin', id: 'bubble' };
    if (obj.data.length > 900_000) return { kind: 'builtin', id: 'bubble' };
    return { kind: 'upload', data: obj.data };
  }
  if (typeof obj.id === 'string') return { kind: 'builtin', id: obj.id };
  return { kind: 'builtin', id: 'bubble' };
}

function safeName(n: unknown, fallback = 'Player'): string {
  const name = String(n ?? '')
    .replace(/[\u0000-\u001f<>]/g, '')
    .trim()
    .slice(0, 16);
  return name || fallback;
}

function token(): string {
  return Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2);
}

function pushState(room: Room) {
  if (!room.engine) return;
  const events = room.engine.state.events;
  for (const p of room.players) {
    const socketId = socketByPlayer.get(p.id);
    if (!socketId) continue;
    const state = manager.snapshot(room, p.id);
    if (!state) continue;
    const since = lastEventsSent.get(`${room.code}:${p.id}`) ?? 0;
    const newEvents = events.filter((e) => e.seq > since) as GameEvent[];
    lastEventsSent.set(`${room.code}:${p.id}`, room.engine.state.seq);
    io.to(socketId).emit('game:state', { state, events: newEvents });
  }
  if (room.engine.state.phase === 'ended' && room.phase !== 'ended') {
    room.phase = 'ended';
    io.to(room.code).emit('lobby:state', manager.lobbyState(room));
  }
}

function pushLobby(room: Room) {
  io.to(room.code).emit('lobby:state', manager.lobbyState(room));
}

function scheduleBot(room: Room, delay = 900) {
  if (!room.engine) return;
  const key = room.code;
  const existing = botTimers.get(key);
  if (existing) clearTimeout(existing);
  const t = setTimeout(() => {
    botTimers.delete(key);
    stepBots(room);
  }, delay);
  botTimers.set(key, t);
}

function stepBots(room: Room) {
  const engine = room.engine;
  if (!engine || engine.state.phase !== 'playing') return;
  try {
    if (engine.state.pending) {
      const pid = engine.state.pending.playerId;
      const isBot = room.players.find((p) => p.id === pid)?.isBot ?? false;
      if (isBot) {
        engine.botTurn(pid);
        pushState(room);
      }
      return; // waiting on a human
    }
    const turnId = engine.state.turnState.playerId;
    const rp = room.players.find((p) => p.id === turnId);
    if (!rp) return;
    if (rp.isBot) {
      engine.botTurn(turnId);
      pushState(room);
      return scheduleBot(room, 1100);
    }
    pushState(room);
  } catch (err) {
    console.error('bot error', err);
    pushState(room);
  }
}

function currentRoom(socketId: string): Room | undefined {
  const entry = roomsBySocket.get(socketId);
  if (!entry) return undefined;
  return manager.get(entry.code);
}

function bindSocket(io: Server) {
io.on('connection', (socket) => {
  socket.on('room:create', (payload, ack) => {
    try {
      const name = safeName(payload?.name, 'Host');
      const room = manager.createRoom({
        id: `p_${token()}`,
        name,
        avatar: safeAvatar(payload?.avatar),
        connected: true,
        isBot: false,
        socketId: socket.id,
      });
      const host = room.players[0];
      room.tokenByPlayer.set(host.id, token());
      roomsBySocket.set(socket.id, { code: room.code, playerId: host.id });
      socketByPlayer.set(host.id, socket.id);
      socket.join(room.code);
      ack?.({ ok: true, room: manager.lobbyState(room), playerId: host.id });
      pushLobby(room);
    } catch (e) {
      ack?.({ ok: false, error: (e as Error).message });
    }
  });

  socket.on('room:join', (payload, ack) => {
    try {
      const code = String(payload?.code ?? '').toUpperCase().trim();
      const room = manager.get(code);
      if (!room) return ack?.({ ok: false, error: 'ROOM_NOT_FOUND' });
      if (room.phase !== 'lobby') return ack?.({ ok: false, error: 'GAME_IN_PROGRESS' });
      const player = manager.joinRoom(room, {
        id: `p_${token()}`,
        name: safeName(payload?.name, 'Player'),
        avatar: safeAvatar(payload?.avatar),
        connected: true,
        isBot: false,
        socketId: socket.id,
      });
      room.tokenByPlayer.set(player.id, token());
      roomsBySocket.set(socket.id, { code: room.code, playerId: player.id });
      socketByPlayer.set(player.id, socket.id);
      socket.join(room.code);
      ack?.({ ok: true, room: manager.lobbyState(room), playerId: player.id });
      pushLobby(room);
    } catch (e) {
      const msg = (e as Error).message;
      const map: Record<string, string> = {
        ROOM_FULL: 'That room is full (8 players).',
        GAME_IN_PROGRESS: 'That match has already started.',
        NAME_TAKEN: 'Someone in that room already has that name.',
      };
      ack?.({ ok: false, error: map[msg] ?? msg });
    }
  });

  socket.on('room:rejoin', (payload, ack) => {
    const code = String(payload?.code ?? '').toUpperCase().trim();
    const room = manager.get(code);
    if (!room) return ack?.({ ok: false, error: 'ROOM_NOT_FOUND' });
    const playerId = String(payload?.playerId ?? '');
    const player = room.players.find((p) => p.id === playerId);
    if (!player) return ack?.({ ok: false, error: 'NOT_IN_ROOM' });
    player.connected = true;
    player.socketId = socket.id;
    roomsBySocket.set(socket.id, { code: room.code, playerId });
    socketByPlayer.set(player.id, socket.id);
    socket.join(room.code);
    for (const key of [`${room.code}:${playerId}`, `lobby:${room.code}:${playerId}`]) {
      const pending = disconnectTimers.get(key);
      if (pending) {
        clearTimeout(pending);
        disconnectTimers.delete(key);
      }
    }
    ack?.({ ok: true, room: manager.lobbyState(room), playerId });
    pushLobby(room);
    pushState(room);
  });

  socket.on('lobby:ready', (ready: boolean, ack) => {
    const room = currentRoom(socket.id);
    const entry = roomsBySocket.get(socket.id);
    if (!room || !entry) return ack?.({ ok: false, error: 'NOT_IN_ROOM' });
    const p = room.players.find((x) => x.id === entry.playerId);
    if (!p) return ack?.({ ok: false, error: 'NOT_IN_ROOM' });
    p.ready = !!ready;
    pushLobby(room);
    ack?.({ ok: true });
  });

  socket.on('lobby:addBot', (_payload, ack) => {
    const room = currentRoom(socket.id);
    const entry = roomsBySocket.get(socket.id);
    if (!room || !entry) return ack?.({ ok: false, error: 'NOT_IN_ROOM' });
    if (room.hostId !== entry.playerId) return ack?.({ ok: false, error: 'Only the host can add bots' });
    if (room.phase !== 'lobby') return ack?.({ ok: false, error: 'The match already started' });
    if (room.players.length >= MAX_PLAYERS) return ack?.({ ok: false, error: 'Room is full (8 players)' });
    try {
      const rng = new Rng(Date.now() + room.players.length);
      const name = pickBotName(rng, room.players.map((p) => p.name));
      const bot = manager.joinRoom(room, {
        id: `b_${token()}`,
        name,
        avatar: { kind: 'builtin', id: rng.pick(['bubble', 'gloop', 'fizz', 'nib']) },
        connected: true,
        isBot: true,
      } as never);
      bot.ready = true;
      bot.isBot = true;
      pushLobby(room);
      ack?.({ ok: true });
    } catch (e) {
      ack?.({ ok: false, error: (e as Error).message });
    }
  });

  socket.on('lobby:removeBot', (playerId: string, ack) => {
    const room = currentRoom(socket.id);
    const entry = roomsBySocket.get(socket.id);
    if (!room || !entry) return ack?.({ ok: false, error: 'NOT_IN_ROOM' });
    if (room.hostId !== entry.playerId) return ack?.({ ok: false, error: 'NOT_HOST' });
    const bot = room.players.find((p) => p.id === playerId && p.isBot);
    if (bot) manager.removePlayer(room, bot.id);
    pushLobby(room);
    ack?.({ ok: true });
  });

  socket.on('lobby:start', (options: Partial<GameOptions>, ack) => {
    const room = currentRoom(socket.id);
    const entry = roomsBySocket.get(socket.id);
    if (!room || !entry) return ack?.({ ok: false, error: 'NOT_IN_ROOM' });
    if (room.hostId !== entry.playerId) return ack?.({ ok: false, error: 'Only the host can start' });
    const check = manager.canStart(room);
    if (!check.ok) return ack?.({ ok: false, error: check.reason });
    try {
      manager.startGame(room, {
        startingHand: Math.max(5, Math.min(10, Number(options?.startingHand) || 7)),
        cursePool: options?.cursePool === 'extended' ? 'extended' : 'classic',
      });
      io.to(room.code).emit('game:began', { code: room.code });
      pushLobby(room);
      pushState(room);
      scheduleBot(room, 1400);
      ack?.({ ok: true });
    } catch (e) {
      ack?.({ ok: false, error: (e as Error).message });
    }
  });

  socket.on('game:action', (payload: { type: string; [k: string]: unknown }, ack) => {
    const room = currentRoom(socket.id);
    const entry = roomsBySocket.get(socket.id);
    if (!room || !entry || !room.engine) return ack?.({ ok: false, error: 'NOT_IN_GAME' });
    const engine = room.engine;
    const playerId = entry.playerId;
    const player = room.players.find((p) => p.id === playerId);
    if (!player) return ack?.({ ok: false, error: 'NOT_IN_GAME' });

    try {
      let result;
      const type = String(payload?.type ?? '');
      switch (type) {
        case 'play':
          result = engine.playCard(playerId, String(payload.cardUid), {
            color: payload.color as never,
            targetId: payload.targetId as never,
            cards: payload.cards as never,
            rewardUid: payload.rewardUid as never,
            curseUid: payload.curseUid as never,
          } as never);
          break;
        case 'draw':
          result = engine.draw(playerId);
          break;
        case 'pass':
          result = engine.pass(playerId);
          break;
        case 'respond-draw2':
          result = engine.respondDrawTwo(playerId, { stackCardUid: payload.stackCardUid as string });
          break;
        case 'choose-target':
          result = engine.chooseTarget(playerId, String(payload.targetId));
          break;
        case 'choose-color':
          result = engine.chooseColor(playerId, payload.color as never);
          break;
        case 'choose-cards':
          result = engine.chooseCards(playerId, (payload.cardUids as string[]) ?? []);
          break;
        case 'choose-reward':
          result = engine.chooseReward(playerId, String(payload.ruleUid));
          break;
        case 'choose-curse':
          result = engine.chooseCurse(playerId, String(payload.ruleUid));
          break;
        case 'peek': {
          const cards = engine.peek(playerId, String(payload.targetId));
          if (!cards) return ack?.({ ok: false, error: 'Oracle unavailable' });
          ack?.({ ok: true, cards });
          pushState(room);
          return;
        }
        default:
          return ack?.({ ok: false, error: 'UNKNOWN_ACTION' });
      }
      if (!result.ok) return ack?.({ ok: false, error: result.error });
      ack?.({ ok: true });
      pushState(room);
      scheduleBot(room, 1000);
    } catch (e) {
      if (e instanceof GameError) return ack?.({ ok: false, error: e.code });
      console.error(e);
      ack?.({ ok: false, error: 'SERVER_ERROR' });
    }
  });

  /**
   * Rematch: reset the room to the lobby with the same seats, keeping bots.
   * Only the host may trigger it, and only once the match has ended.
   */
  socket.on('game:rematch', (_payload, ack) => {
    const room = currentRoom(socket.id);
    const entry = roomsBySocket.get(socket.id);
    if (!room || !entry) return ack?.({ ok: false, error: 'NOT_IN_ROOM' });
    if (room.hostId !== entry.playerId) return ack?.({ ok: false, error: 'Only the host can start a rematch' });
    if (room.phase === 'lobby') return ack?.({ ok: true });
    if (room.phase !== 'ended') return ack?.({ ok: false, error: 'The match is still running' });
    room.engine = null;
    room.phase = 'lobby';
    room.players = room.players.filter((p) => p.connected || p.isBot);
    room.players.forEach((p, i) => {
      p.seat = i;
      p.ready = true;
    });
    if (!room.players.some((p) => p.id === room.hostId)) {
      const host = room.players[0];
      room.hostId = host?.id ?? '';
      room.players.forEach((p) => (p.isHost = p.id === room.hostId));
    }
    lastEventsSent.clear();
    pushLobby(room);
    ack?.({ ok: true });
  });

  socket.on('game:leave', () => {
    const entry = roomsBySocket.get(socket.id);
    if (!entry) return;
    const room = manager.get(entry.code);
    if (!room) return;
    const leaving = room.players.find((p) => p.id === entry.playerId);
    for (const key of [`${room.code}:${entry.playerId}`, `lobby:${room.code}:${entry.playerId}`]) {
      const pending = disconnectTimers.get(key);
      if (pending) {
        clearTimeout(pending);
        disconnectTimers.delete(key);
      }
    }
    if (leaving) {
      if (room.phase === 'lobby') manager.removePlayer(room, leaving.id);
      else {
        leaving.connected = false;
        leaving.isBot = true;
        const st = room.engine?.state.players.find((p) => p.id === leaving.id);
        if (st) st.isBot = true;
      }
    }
    roomsBySocket.delete(socket.id);
    socketByPlayer.delete(entry.playerId);
    socket.leave(room.code);
    pushLobby(room);
    pushState(room);
  });

  socket.on('disconnect', () => {
    const entry = roomsBySocket.get(socket.id);
    if (!entry) return;
    const room = manager.get(entry.code);
    roomsBySocket.delete(socket.id);
    socketByPlayer.delete(entry.playerId);
    if (!room) return;
    const player = room.players.find((p) => p.id === entry.playerId);
    if (!player) return;
    player.connected = false;
    if (room.phase === 'lobby') {
      // Keep the seat for a grace period so a refresh does not lose the room.
      pushLobby(room);
      const graceKey = `lobby:${room.code}:${player.id}`;
      const graceTimer = setTimeout(() => {
        disconnectTimers.delete(graceKey);
        if (player.connected || room.phase !== 'lobby') return;
        manager.removePlayer(room, player.id);
        pushLobby(room);
      }, 45_000);
      disconnectTimers.set(graceKey, graceTimer);
      return;
    }
    pushLobby(room);
    pushState(room);
    // Give the player 2 minutes to reconnect before replacing them with a bot.
    const key = `${room.code}:${player.id}`;
    const t = setTimeout(() => {
      disconnectTimers.delete(key);
      if (player.connected) return;
      player.isBot = true;
      const engine = room.engine;
      if (engine) {
        const st = engine.state.players.find((p) => p.id === player.id);
        if (st) st.isBot = true;
      }
      pushState(room);
      scheduleBot(room, 300);
    }, 120_000);
    disconnectTimers.set(key, t);
  });
});

}

export function registerGameServer(
  server: http.Server,
  app: express.Express,
  _opts: { vite?: unknown } = {},
) {
  io = new Server(server, {
    cors: { origin: true, credentials: true },
    maxHttpBufferSize: 5e6,
  });
  bindSocket(io);

  app.get('/api/health', (_req, res) => res.json({ ok: true, rooms: manager.rooms.size }));
  app.get('/api/rooms/:code', (req, res) => {
    const room = manager.get(req.params.code);
    if (!room) return res.status(404).json({ ok: false, error: 'ROOM_NOT_FOUND' });
    res.json({ ok: true, room: manager.lobbyState(room) });
  });

  setInterval(() => manager.reap(), 1000 * 60 * 15).unref();
  return io;
}
