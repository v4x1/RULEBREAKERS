import type {
  ActiveRule,
  AvatarRef,
  Card,
  ClientGameState,
  GameOptions,
  RoomLobbyState,
} from '../shared/types';
import { GameEngine, MAX_PLAYERS, MIN_PLAYERS, toClientState } from './engine';
import {
  isRoomCode,
  normalizeRoomCode,
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
} from '../shared/config';
import { Rng } from './rng';

export interface RoomPlayer {
  id: string;
  name: string;
  avatar: AvatarRef;
  ready: boolean;
  isHost: boolean;
  connected: boolean;
  isBot: boolean;
  socketId?: string;
  seat: number;
}

export interface Room {
  code: string;
  hostId: string;
  players: RoomPlayer[];
  phase: 'lobby' | 'playing' | 'ended';
  engine: GameEngine | null;
  options: GameOptions;
  createdAt: number;
  tokenByPlayer: Map<string, string>;
  lastActive: number;
  /**
   * The `seq` of the last event batch that changed the whole table — a rule,
   * curse, reward or chaos card. The host reads it to give those a longer beat
   * before the next bot moves, so a player has a chance to notice that every
   * card in their hand just changed colour.
   */
  lastBreakSeq?: number;
}

export class RoomManager {
  rooms = new Map<string, Room>();

  generateCode(): string {
    for (let attempt = 0; attempt < 500; attempt++) {
      let code = '';
      for (let i = 0; i < ROOM_CODE_LENGTH; i++) {
        code += ROOM_CODE_ALPHABET[Math.floor(Math.random() * ROOM_CODE_ALPHABET.length)];
      }
      if (!this.rooms.has(code)) return code;
    }
    throw new Error('Could not allocate a room code');
  }

  /**
   * Create a room, optionally with a code reserved by the transport.
   *
   * P2P must register the host's PeerJS id (`rulebreakers-ABCDE`) before the
   * room exists, so the code and the peer id cannot be allowed to drift apart.
   * The transport reserves the peer identity, then passes that same code here.
   * Server and local play leave it undefined and use generateCode().
   *
   * A caller-supplied code never comes from a guest: server/app.ts and
   * localHost call roomCreate without one, so a client cannot choose its own
   * room identifier or collide with an existing room.
   */
  createRoom(
    player: Omit<RoomPlayer, 'seat' | 'isHost' | 'ready'>,
    reservedCode?: string,
  ): Room {
    const code = reservedCode ? normalizeRoomCode(reservedCode) : this.generateCode();
    if (reservedCode && (!isRoomCode(code) || this.rooms.has(code))) {
      throw new Error('ROOM_CODE_TAKEN');
    }
    if (this.rooms.has(code)) throw new Error('ROOM_CODE_TAKEN');
    const host: RoomPlayer = {
      ...player,
      seat: 0,
      isHost: true,
      ready: true,
      connected: true,
      isBot: player.isBot ?? false,
    };
    const room: Room = {
      code,
      hostId: host.id,
      players: [host],
      phase: 'lobby',
      engine: null,
      options: { cursePool: 'classic', startingHand: 7, stalemateRounds: 3 },
      createdAt: Date.now(),
      tokenByPlayer: new Map(),
      lastActive: Date.now(),
    };
    this.rooms.set(code, room);
    return room;
  }

  get(code: string): Room | undefined {
    return this.rooms.get(code.toUpperCase().trim());
  }

  joinRoom(room: Room, player: Omit<RoomPlayer, 'seat' | 'isHost' | 'ready'>): RoomPlayer {
    if (room.players.length >= MAX_PLAYERS) throw new Error('ROOM_FULL');
    if (room.phase !== 'lobby') throw new Error('GAME_IN_PROGRESS');
    if (room.players.some((p) => p.name.toLowerCase() === player.name.toLowerCase())) {
      throw new Error('NAME_TAKEN');
    }
    const rp: RoomPlayer = {
      ...player,
      seat: room.players.length,
      isHost: false,
      ready: false,
      connected: true,
      isBot: player.isBot ?? false,
    };
    room.players.push(rp);
    room.lastActive = Date.now();
    return rp;
  }

  removePlayer(room: Room, playerId: string) {
    const idx = room.players.findIndex((p) => p.id === playerId);
    if (idx < 0) return;
    room.players.splice(idx, 1);
    if (room.phase === 'playing' && room.engine) {
      const st = room.engine.state.players.find((p) => p.id === playerId);
      if (st) {
        st.hand = [];
        st.finished = true;
      }
    }
    if (room.hostId === playerId && room.players.length) {
      const next = room.players.find((p) => p.connected) ?? room.players[0];
      room.hostId = next.id;
      room.players.forEach((p) => (p.isHost = p.id === next.id));
    }
    if (!room.players.length) {
      this.rooms.delete(room.code);
    } else {
      // A seat that no longer exists must not be reclaimable with a token
      // that was valid while it did.
      room.tokenByPlayer.delete(playerId);
    }
  }

  lobbyState(room: Room): RoomLobbyState {
    return {
      code: room.code,
      hostId: room.hostId,
      phase: room.phase,
      options: room.options,
      maxPlayers: MAX_PLAYERS,
      createdAt: room.createdAt,
      players: room.players.map((p) => ({
        id: p.id,
        name: p.name,
        avatar: p.avatar,
        ready: p.ready,
        isHost: p.id === room.hostId,
        connected: p.connected,
        isBot: p.isBot,
        seat: p.seat,
      })),
    };
  }

  canStart(room: Room): { ok: boolean; reason?: string } {
    if (room.phase !== 'lobby') return { ok: false, reason: 'Match already started' };
    if (room.players.length < MIN_PLAYERS) {
      return { ok: false, reason: `Need at least ${MIN_PLAYERS} players` };
    }
    if (room.players.length > MAX_PLAYERS) {
      return { ok: false, reason: `Room is full (${MAX_PLAYERS} players)` };
    }
    if (!room.players.every((p) => p.ready)) return { ok: false, reason: 'Everyone must be ready' };
    return { ok: true };
  }

  startGame(room: Room, options?: Partial<GameOptions>): GameEngine {
    const check = this.canStart(room);
    if (!check.ok) throw new Error(check.reason ?? 'Cannot start');
    room.options = { ...room.options, ...options };
    const engine = GameEngine.create(
      room.code,
      room.players.map((p) => ({ id: p.id, name: p.name, isBot: p.isBot })),
      room.options,
    );
    engine.state.players.forEach((sp) => {
      const rp = room.players.find((p) => p.id === sp.id);
      if (rp) {
        sp.avatar = rp.avatar;
        sp.isHost = rp.id === room.hostId;
      }
    });
    room.engine = engine;
    room.phase = 'playing';
    room.lastActive = Date.now();
    return engine;
  }

  snapshot(room: Room, playerId: string): ClientGameState | null {
    if (!room.engine) return null;
    return toClientState(room.engine, playerId);
  }

  reap(maxIdleMs = 1000 * 60 * 60 * 3) {
    const now = Date.now();
    for (const [code, room] of this.rooms) {
      if (now - room.lastActive > maxIdleMs) this.rooms.delete(code);
    }
  }
}

// --- small utilities used by the bot driver -------------------------------
export function pickBotName(rng: Rng, used: string[]): string {
  const pool = ['Gumbo', 'Zibby', 'Moxie', 'Nibbles', 'Tango', 'Wobble', 'Fizz', 'Sprocket'];
  const free = pool.filter((n) => !used.includes(n));
  if (!free.length) return `Bot ${used.length + 1}`;
  return rng.pick(free);
}

export type { ActiveRule, Card };
