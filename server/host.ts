/**
 * Room / game orchestration, independent of any transport.
 *
 * This module is the single source of truth for what each client event does.
 * Two hosts drive it:
 *
 *   - `server/app.ts`      — Socket.IO, real multiplayer over the network
 *   - `src/lib/localHost.ts` — in-browser host for static hosting (GitHub Pages),
 *                              where no Node process can run
 *
 * Keeping the logic here means the static build is not a different game; it is
 * the same engine and the same rules, with a different way of moving messages.
 */
import { GameError, MAX_PLAYERS } from './engine';
import { RoomManager, pickBotName, type Room } from './rooms';
import { Rng } from './rng';
import type { AvatarRef, GameEvent, GameOptions } from '../shared/types';

/** Transport surface the host needs. Both implementations satisfy it. */
export interface Transport {
  /** Stable id for the connected client. */
  readonly id: string;
  /** Deliver an event to one client (used for private game state). */
  emitTo(clientId: string, event: string, payload: unknown): void;
  /** Deliver an event to everyone in a room. */
  emitToRoom(roomCode: string, event: string, payload: unknown): void;
  /** Current time, injectable for tests. */
  now(): number;
}

export interface Ack {
  ok: boolean;
  error?: string;
  room?: unknown;
  playerId?: string;
  /**
   * Secret seat credential. Returned on create/join and required to rejoin.
   *
   * Room codes and player ids are visible to everyone in the room, so they
   * cannot prove that a reconnecting client owns a seat. The token can.
   */
  token?: string;
  cards?: unknown;
}

interface Binding {
  code: string;
  playerId: string;
}

function token(): string {
  return Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2);
}

export function safeAvatar(a: unknown): AvatarRef {
  // Avatars are uploaded pictures only; anything else falls back to "none".
  if (!a || typeof a !== 'object') return { kind: 'none' };
  const obj = a as { kind?: string; data?: unknown };
  if (obj.kind === 'upload' && typeof obj.data === 'string') {
    if (!obj.data.startsWith('data:image/')) return { kind: 'none' };
    if (obj.data.length > 900_000) return { kind: 'none' };
    return { kind: 'upload', data: obj.data };
  }
  return { kind: 'none' };
}

export function safeName(n: unknown, fallback = 'Player'): string {
  const name = String(n ?? '')
    .replace(/[\u0000-\u001f<>]/g, '')
    .trim()
    .slice(0, 16);
  return name || fallback;
}

/**
 * Owns the rooms and routes client intents to them. One instance per host.
 */
export class GameHost {
  readonly manager = new RoomManager();
  private bindings = new Map<string, Binding>();
  private clientByPlayer = new Map<string, string>();
  private lastEventsSent = new Map<string, number>();
  private timers = new Map<string, ReturnType<typeof setTimeout>>();

  constructor(private transport: Transport) {}

  // ---------------------------------------------------------------- helpers

  private roomOf(clientId: string): { room: Room; playerId: string } | null {
    const b = this.bindings.get(clientId);
    if (!b) return null;
    const room = this.manager.get(b.code);
    if (!room) return null;
    return { room, playerId: b.playerId };
  }

  private setTimer(key: string, fn: () => void, ms: number) {
    const existing = this.timers.get(key);
    if (existing) clearTimeout(existing);
    this.timers.set(
      key,
      setTimeout(() => {
        this.timers.delete(key);
        fn();
      }, ms),
    );
  }

  private clearTimer(key: string) {
    const t = this.timers.get(key);
    if (t) {
      clearTimeout(t);
      this.timers.delete(key);
    }
  }

  private pushState(room: Room) {
    if (!room.engine) return;
    const events = room.engine.state.events;
    for (const p of room.players) {
      const clientId = this.clientByPlayer.get(p.id);
      if (!clientId) continue;
      const state = this.manager.snapshot(room, p.id);
      if (!state) continue;
      const key = `${room.code}:${p.id}`;
      const since = this.lastEventsSent.get(key) ?? 0;
      const newEvents = events.filter((e) => e.seq > since) as GameEvent[];
      /*
       * Remember when the table itself changed. The pacing of the next bot
       * beat depends on it: a curse or a chaos card re-colours your whole hand,
       * and you need longer than the time it takes a bot to play its next card
       * to notice that.
       */
      if (newEvents.some((e) => e.style === 'rule' || e.style === 'curse' || e.style === 'chaos'))
        room.lastBreakSeq = room.engine.state.seq;
      this.lastEventsSent.set(key, room.engine.state.seq);
      this.transport.emitTo(clientId, 'game:state', { state, events: newEvents });
    }
    if (room.engine.state.phase === 'ended' && room.phase !== 'ended') {
      room.phase = 'ended';
      this.transport.emitToRoom(room.code, 'lobby:state', this.manager.lobbyState(room));
    }
  }

  private pushLobby(room: Room) {
    this.transport.emitToRoom(room.code, 'lobby:state', this.manager.lobbyState(room));
  }

  /** How soon to look at the table again after a bot threw. */
  private static readonly RETRY_MS = 2000;

  /**
   * Bot thinking time, in milliseconds.
   *
   * Was ~900-1600ms per step, which for a bot turn made of several steps (play,
   * rule prompt, curse tick, forced draw) blurred into one motion. The numbers
   * are the ones the pacing test asserts on, so they are named rather than
   * buried in the function.
   */
  private static readonly BOT_THINK_MS = 1600;
  private static readonly BOT_THINK_JITTER_MS = 900;
  /** A bot whose play fired a rule or chaos effect waits longer than this. */
  private static readonly BOT_EFFECT_MS = 2200;
  private static readonly BOT_EFFECT_JITTER_MS = 800;
  /**
   * The first beat after a bot inherits a seat (a player left and a bot took
   * over). Long enough that the handover is visible rather than instantaneous.
   */
  private static readonly BOT_TAKEOVER_MS = 1400;

  /**
   * How long a bot "thinks".
   *
   * The pause has to cover what actually happens in that turn. A bot that plays
   * one card and answers one prompt was being given about a second per step,
   * which meant a whole turn — a card, a rule, the curse that followed it, the
   * extra draw — went by faster than a person could read one line of the log,
   * let alone work out what had changed in their own hand. Several bots chained
   * together made it a slideshow.
   *
   * So the beat is now long enough to follow: a card play, then a longer settle
   * when the play fires a rule or chaos effect, because that is the moment there
   * is something new on the table to read.
   */
  private botThinkMs(room: Room): number {
    const humans = room.players.filter((p) => !p.isBot).length;
    // More humans at the table means a longer, more watchable beat.
    const base = GameHost.BOT_THINK_MS + humans * 150;
    const jitter = Math.random() * GameHost.BOT_THINK_JITTER_MS;
    return Math.round(base + jitter);
  }

  /** A pause long enough to read the effect a bot just set off. */
  private botEffectMs(): number {
    return Math.round(
      GameHost.BOT_EFFECT_MS + Math.random() * GameHost.BOT_EFFECT_JITTER_MS,
    );
  }

  /**
   * Did the last batch of events change the whole table?
   *
   * A curse, a reward or a chaos card is not one more card on a pile — it can
   * re-colour every card in your hand. Those need a beat of their own before
   * the next bot moves.
   */
  private lastPushWasBreak(room: Room): boolean {
    if (!room.engine || !room.lastBreakSeq) return false;
    // Only the most recent turn counts: a rule fired three turns ago must not
    // slow the table down for ever.
    return room.engine.state.seq - room.lastBreakSeq < 8;
  }

  private scheduleBot(room: Room, delay?: number) {
    if (!room.engine) return;
    const wait =
      delay ?? (this.lastPushWasBreak(room) ? this.botEffectMs() : this.botThinkMs(room));
    // The pause is the bot's thinking time, so the hand moves *during* it and
    // the card is committed when the timer fires. Animating after the move
    // would show a bot pointing at a hand it no longer holds.
    this.animateBotChoice(room, wait);
    this.setTimer(`bot:${room.code}`, () => this.stepBots(room), wait);
  }

  /**
   * One beat of bot life, then keep the beat going.
   *
   * Every path that a bot can act on must re-arm the timer. The rule is not
   * "a bot acted", it is "the table has not stopped to wait for a human" —
   * because one bot action can immediately hand the turn to another bot. A bot
   * playing a Draw Two makes the next bot answer a pending; answering it passes
   * the turn to a third bot. That third answer used to happen with nothing
   * scheduled afterwards, so the whole table sat there until a human moved: the
   * match looked frozen at a bot's turn with no prompt and no explanation.
   */
  private stepBots(room: Room) {
    const engine = room.engine;
    if (!engine || engine.state.phase !== 'playing') return;
    try {
      if (engine.state.pending) {
        const pid = engine.state.pending.playerId;
        const isBot = room.players.find((p) => p.id === pid)?.isBot ?? false;
        if (!isBot) {
          // A human has to answer; their action re-arms the beat.
          return;
        }
        engine.botTurn(pid);
        engine.setGesture(pid, null);
        this.pushState(room);
        // Answering a pending can hand the turn straight to another bot. If the
        // answer set something off, the next bot waits to be read first.
        return this.scheduleBot(room);
      }
      // The engine addresses turns by seat index, not by player id.
      const turnId = engine.state.players[engine.state.turnIndex]?.id;
      const rp = room.players.find((p) => p.id === turnId);
      if (!rp) return;
      if (!rp.isBot) {
        // Our move: stop ticking. The beat that handed the turn over already
        // pushed the state; pushing again here means every bot turn broadcasts
        // twice and a client re-renders on a frame where nothing happened.
        return;
      }
      engine.botTurn(turnId);
      engine.setGesture(turnId, null);
      this.pushState(room);
      return this.scheduleBot(room);
    } catch (err) {
      console.error('bot error', err);
      this.pushState(room);
      // A bot that throws must not freeze the table for everyone else.
      this.scheduleBot(room, GameHost.RETRY_MS);
    }
  }

  /** Timers for the bot hand animation, so a finished table stops moving. */
  private botGs = new Map<string, ReturnType<typeof setTimeout>>();

  /**
   * Walk a bot's hand so the table can watch it think.
   *
   * A bot that answers instantly reads as a glitch: you cannot tell whether it
   * looked at its hand. The think pause already exists; this fills it with the
   * same faceless gesture a human sends — sweep across the hand, settle, hold.
   * It carries a position and a posture, never a card, so a spectator sees the
   * bot choosing without ever seeing what it chose.
   *
   * Skipped when nobody is watching (a table of bots), and for a one-card hand,
   * where there is nothing to choose between.
   */
  private animateBotChoice(room: Room, windowMs: number) {
    const engine = room.engine;
    this.clearBotGestures(room);
    if (!engine || engine.state.phase !== 'playing') return;
    if (!room.players.some((p) => !p.isBot && p.connected)) return;
    const actorId = engine.state.pending?.playerId ?? engine.state.players[engine.state.turnIndex]?.id;
    const actor = room.players.find((p) => p.id === actorId);
    if (!actorId || !actor?.isBot) return;
    const hand = engine.player(actorId).hand;
    if (hand.length < 2) return;

    const step = Math.max(40, Math.floor(windowMs / 2));
    const arm = (key: string, at: number, fn: () => void) => {
      const t = setTimeout(() => {
        this.botGs.delete(key);
        const e = room.engine;
        if (!e || e.state.phase !== 'playing') return;
        fn();
        this.pushState(room);
      }, at);
      this.botGs.set(key, t);
    };

    // One beat only: the card it means to play. The old left-to-right sweep was
    // a *hover* across the hand, and a hover drawing attention on the table is
    // exactly what the table must not do — pointing at a card is silent.
    arm(`${room.code}:${actorId}:hold`, step, () => {
      room.engine?.setGesture(actorId, { at: 0, kind: 'holding' });
    });
  }

  /** Drop any queued bot hand-animation timers (match over, rematch, leave). */
  private clearBotGestures(room: Room) {
    for (const [key, t] of this.botGs) {
      if (key.startsWith(`${room.code}:`)) {
        clearTimeout(t);
        this.botGs.delete(key);
      }
    }
  }

  // ------------------------------------------------------------- lifecycle

  /** Register a client whose transport has connected. */
  connect(clientId: string): void {
    // Nothing to do yet; rooms are created/joined explicitly.
    void clientId;
  }

  /** Detach a client, keeping its seat for a grace period. */
  disconnect(clientId: string): void {
    const entry = this.bindings.get(clientId);
    if (!entry) return;
    const room = this.manager.get(entry.code);
    this.bindings.delete(clientId);
    this.clientByPlayer.delete(entry.playerId);
    if (!room) return;
    const player = room.players.find((p) => p.id === entry.playerId);
    if (!player) return;
    player.connected = false;

    if (room.phase === 'lobby') {
      // Keep the seat for a grace period so a refresh does not lose the room.
      this.pushLobby(room);
      const graceKey = `lobby:${room.code}:${player.id}`;
      this.setTimer(
        graceKey,
        () => {
          if (player.connected || room.phase !== 'lobby') return;
          this.manager.removePlayer(room, player.id);
          this.pushLobby(room);
        },
        45_000,
      );
      return;
    }

    this.pushLobby(room);
    this.pushState(room);
    // Give the player 2 minutes to reconnect before replacing them with a bot.
    this.setTimer(
      `${room.code}:${player.id}`,
      () => {
        if (player.connected) return;
        player.isBot = true;
        const engine = room.engine;
        if (engine) {
          const st = engine.state.players.find((p) => p.id === player.id);
          if (st) st.isBot = true;
        }
        this.pushState(room);
        // A bot just took over a seat: give the table a beat to notice.
        this.scheduleBot(room, GameHost.BOT_TAKEOVER_MS);
      },
      120_000,
    );
  }

  // --------------------------------------------------------------- intents

  /**
   * Create a room.
   *
   * `reservedCode` is only for a transport that has already reserved the
   * matching network identity (P2P's `rulebreakers-ABCDE` peer id). It is a
   * separate argument, not part of the client payload, so a guest can never
   * choose a room code by adding a field to a socket message.
   */
  roomCreate(
    clientId: string,
    payload: { name?: unknown; avatar?: unknown },
    reservedCode?: string,
  ): Ack {
    try {
      const name = safeName(payload?.name, 'Host');
      const room = this.manager.createRoom(
        {
          id: `p_${token()}`,
          name,
          avatar: safeAvatar(payload?.avatar),
          connected: true,
          isBot: false,
          socketId: clientId,
        },
        reservedCode,
      );
      const host = room.players[0];
      const seatToken = token();
      room.tokenByPlayer.set(host.id, seatToken);
      this.bindings.set(clientId, { code: room.code, playerId: host.id });
      this.clientByPlayer.set(host.id, clientId);
      this.pushLobby(room);
      return { ok: true, room: this.manager.lobbyState(room), playerId: host.id, token: seatToken };
    } catch (e) {
      return { ok: false, error: (e as Error).message };
    }
  }

  roomJoin(clientId: string, payload: { code?: unknown; name?: unknown; avatar?: unknown }): Ack {
    try {
      const code = String(payload?.code ?? '').toUpperCase().trim();
      const room = this.manager.get(code);
      if (!room) return { ok: false, error: 'ROOM_NOT_FOUND' };
      if (room.phase !== 'lobby') return { ok: false, error: 'GAME_IN_PROGRESS' };
      const player = this.manager.joinRoom(room, {
        id: `p_${token()}`,
        name: safeName(payload?.name, 'Player'),
        avatar: safeAvatar(payload?.avatar),
        connected: true,
        isBot: false,
        socketId: clientId,
      });
      const seatToken = token();
      room.tokenByPlayer.set(player.id, seatToken);
      this.bindings.set(clientId, { code: room.code, playerId: player.id });
      this.clientByPlayer.set(player.id, clientId);
      this.pushLobby(room);
      return {
        ok: true,
        room: this.manager.lobbyState(room),
        playerId: player.id,
        token: seatToken,
      };
    } catch (e) {
      const msg = (e as Error).message;
      const map: Record<string, string> = {
        ROOM_FULL: `That room is full (${MAX_PLAYERS} players).`,
        GAME_IN_PROGRESS: 'That match has already started.',
        NAME_TAKEN: 'Someone in that room already has that name.',
      };
      return { ok: false, error: map[msg] ?? msg };
    }
  }

  roomRejoin(
    clientId: string,
    payload: { code?: unknown; playerId?: unknown; token?: unknown },
  ): Ack {
    const code = String(payload?.code ?? '').toUpperCase().trim();
    const room = this.manager.get(code);
    if (!room) return { ok: false, error: 'ROOM_NOT_FOUND' };
    const playerId = String(payload?.playerId ?? '');
    const player = room.players.find((p) => p.id === playerId);
    if (!player) return { ok: false, error: 'NOT_IN_ROOM' };
    /*
     * Prove seat ownership.
     *
     * The room code is public and player ids are broadcast in every lobby
     * snapshot, so accepting `{code, playerId}` alone let anyone who had seen
     * the lobby take over a disconnected player's seat. The token is a secret
     * returned only to the client that created/joined that seat.
     *
     * A missing or wrong token is reported as NOT_IN_ROOM — the same answer as
     * an unknown player — so this does not become an oracle for seat ids.
     */
    const expected = room.tokenByPlayer.get(playerId);
    const supplied = typeof payload?.token === 'string' ? payload.token : '';
    if (!expected || !supplied || supplied !== expected) {
      return { ok: false, error: 'NOT_IN_ROOM' };
    }
    player.connected = true;
    player.isBot = false;
    const enginePlayer = room.engine?.state.players.find((p) => p.id === playerId);
    if (enginePlayer) enginePlayer.isBot = false;
    player.socketId = clientId;
    this.bindings.set(clientId, { code: room.code, playerId });
    this.clientByPlayer.set(player.id, clientId);
    for (const key of [`${room.code}:${playerId}`, `lobby:${room.code}:${playerId}`]) {
      this.clearTimer(key);
    }
    this.pushLobby(room);
    this.pushState(room);
    return {
      ok: true,
      room: this.manager.lobbyState(room),
      playerId,
      token: expected,
    };
  }

  lobbyReady(clientId: string, ready: boolean): Ack {
    const ctx = this.roomOf(clientId);
    if (!ctx) return { ok: false, error: 'NOT_IN_ROOM' };
    const p = ctx.room.players.find((x) => x.id === ctx.playerId);
    if (!p) return { ok: false, error: 'NOT_IN_ROOM' };
    p.ready = !!ready;
    this.pushLobby(ctx.room);
    return { ok: true };
  }

  lobbyAddBot(clientId: string): Ack {
    const ctx = this.roomOf(clientId);
    if (!ctx) return { ok: false, error: 'NOT_IN_ROOM' };
    const { room, playerId } = ctx;
    if (room.hostId !== playerId) return { ok: false, error: 'Only the host can add bots' };
    if (room.phase !== 'lobby') return { ok: false, error: 'The match already started' };
    if (room.players.length >= MAX_PLAYERS) {
      return { ok: false, error: `Room is full (${MAX_PLAYERS} players)` };
    }
    try {
      const rng = new Rng(this.transport.now() + room.players.length);
      const name = pickBotName(rng, room.players.map((p) => p.name));
      const bot = this.manager.joinRoom(room, {
        id: `b_${token()}`,
        name,
        avatar: { kind: 'none' },
        connected: true,
        isBot: true,
      } as never);
      bot.ready = true;
      bot.isBot = true;
      this.pushLobby(room);
      return { ok: true };
    } catch (e) {
      return { ok: false, error: (e as Error).message };
    }
  }

  lobbyRemoveBot(clientId: string, playerId: string): Ack {
    const ctx = this.roomOf(clientId);
    if (!ctx) return { ok: false, error: 'NOT_IN_ROOM' };
    const { room } = ctx;
    if (room.hostId !== ctx.playerId) return { ok: false, error: 'NOT_HOST' };
    const bot = room.players.find((p) => p.id === playerId && p.isBot);
    if (bot) this.manager.removePlayer(room, bot.id);
    this.pushLobby(room);
    return { ok: true };
  }

  lobbyStart(clientId: string, options: Partial<GameOptions>): Ack {
    const ctx = this.roomOf(clientId);
    if (!ctx) return { ok: false, error: 'NOT_IN_ROOM' };
    const { room } = ctx;
    if (room.hostId !== ctx.playerId) return { ok: false, error: 'Only the host can start' };
    const check = this.manager.canStart(room);
    if (!check.ok) return { ok: false, error: check.reason };
    try {
      this.manager.startGame(room, {
        startingHand: Math.max(5, Math.min(10, Number(options?.startingHand) || 7)),
        cursePool: options?.cursePool === 'extended' ? 'extended' : 'classic',
      });
      this.transport.emitToRoom(room.code, 'game:began', { code: room.code });
      this.pushLobby(room);
      this.pushState(room);
      this.scheduleBot(room);
      return { ok: true };
    } catch (e) {
      return { ok: false, error: (e as Error).message };
    }
  }

  gameAction(clientId: string, payload: { type?: string; [k: string]: unknown }): Ack {
    const ctx = this.roomOf(clientId);
    if (!ctx || !ctx.room.engine) return { ok: false, error: 'NOT_IN_GAME' };
    const { room, playerId } = ctx;
    const engine = room.engine;
    if (!engine) return { ok: false, error: 'NOT_IN_GAME' };
    const player = room.players.find((p) => p.id === playerId);
    if (!player) return { ok: false, error: 'NOT_IN_GAME' };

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
        case 'choose-hand-card':
          result = engine.chooseHandCard(playerId, Number(payload.index));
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
        case 'gesture': {
          // Pointing at a card, not playing one: no turn, no rules, no version.
          // `cardUid` is accepted as a convenience but only turned into a
          // position here — the wire never learns which card it was.
          const uid = payload.cardUid ? String(payload.cardUid) : '';
          const idx = uid ? engine.player(playerId).hand.findIndex((c) => c.uid === uid) : -1;
          const at = idx >= 0 ? idx : Number(payload.at);
          if (payload.kind === 'clear' || at === undefined || at === null || Number.isNaN(at)) {
            engine.setGesture(playerId, null);
          } else {
            engine.setGesture(playerId, {
              at,
              kind: payload.kind === 'holding' ? 'holding' : 'hover',
            });
          }
          this.pushState(room);
          return { ok: true };
        }
        case 'peek': {
          const cards = engine.peek(playerId, String(payload.targetId));
          if (!cards) return { ok: false, error: 'Oracle unavailable' };
          this.pushState(room);
          return { ok: true, cards };
        }
        default:
          return { ok: false, error: 'UNKNOWN_ACTION' };
      }
      if (!result.ok) return { ok: false, error: result.error };
      // A committed move ends the gesture: the card left the hand, so the
      // position would point at a different card a frame later. (`gesture` and
      // `peek` return before reaching here.)
      engine.setGesture(playerId, null);
      this.pushState(room);
      this.scheduleBot(room);
      return { ok: true };
    } catch (e) {
      if (e instanceof GameError) return { ok: false, error: e.code };
      console.error(e);
      return { ok: false, error: 'SERVER_ERROR' };
    }
  }

  /**
   * Rematch: reset the room to the lobby with the same seats, keeping bots.
   * Only the host may trigger it, and only once the match has ended.
   */
  gameRematch(clientId: string): Ack {
    const ctx = this.roomOf(clientId);
    if (!ctx) return { ok: false, error: 'NOT_IN_ROOM' };
    const { room } = ctx;
    if (room.hostId !== ctx.playerId) {
      return { ok: false, error: 'Only the host can start a rematch' };
    }
    if (room.phase === 'lobby') return { ok: true };
    if (room.phase !== 'ended') return { ok: false, error: 'The match is still running' };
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
    this.lastEventsSent.clear();
    this.clearBotGestures(room);
    this.pushLobby(room);
    return { ok: true };
  }

  gameLeave(clientId: string): void {
    const entry = this.bindings.get(clientId);
    if (!entry) return;
    const room = this.manager.get(entry.code);
    if (!room) return;
    const leaving = room.players.find((p) => p.id === entry.playerId);
    for (const key of [`${room.code}:${entry.playerId}`, `lobby:${room.code}:${entry.playerId}`]) {
      this.clearTimer(key);
    }
    if (leaving) {
      if (room.phase === 'lobby') this.manager.removePlayer(room, leaving.id);
      else {
        leaving.connected = false;
        leaving.isBot = true;
        const st = room.engine?.state.players.find((p) => p.id === leaving.id);
        if (st) st.isBot = true;
      }
    }
    this.bindings.delete(clientId);
    this.clientByPlayer.delete(entry.playerId);
    if (room.engine) room.engine.setGesture(entry.playerId, null);
    this.clearBotGestures(room);
    this.pushLobby(room);
    this.pushState(room);
  }

  // ------------------------------------------------------- handoff to a peer

  /**
   * Snapshot the authoritative tables so another host can take over.
   *
   * Rooms are plain data plus one Map, so this survives structured clone and
   * lets a surviving tab keep the game alive when the tab that created it
   * closes or reloads.
   */
  exportState(): unknown {
    return {
      rooms: [...this.manager.rooms.values()].map((r) => ({
        ...r,
        tokenByPlayer: [...r.tokenByPlayer.entries()],
      })),
      bindings: [...this.bindings.entries()],
      clientByPlayer: [...this.clientByPlayer.entries()],
      lastEventsSent: [...this.lastEventsSent.entries()],
    };
  }

  /** Adopt tables produced by exportState() and carry on as the authority. */
  importState(snapshot: unknown): void {
    const snap = snapshot as
      | {
          rooms?: Array<Record<string, unknown> & { code: string; tokenByPlayer: [string, string][] }>;
          bindings?: [string, Binding][];
          clientByPlayer?: [string, string][];
          lastEventsSent?: [string, number][];
        }
      | undefined;
    if (!snap?.rooms?.length) return;

    for (const raw of snap.rooms) {
      const room = {
        ...raw,
        tokenByPlayer: new Map(raw.tokenByPlayer),
      } as unknown as Room;
      this.manager.rooms.set(room.code, room);
    }
    for (const [client, binding] of snap.bindings ?? []) this.bindings.set(client, binding);
    for (const [player, client] of snap.clientByPlayer ?? []) {
      this.clientByPlayer.set(player, client);
    }
    for (const [key, seq] of snap.lastEventsSent ?? []) this.lastEventsSent.set(key, seq);

    // Re-deliver state to every seat we now own, so the adopting tab and its
    // peers pick up exactly where the departed one stopped.
    for (const room of this.manager.rooms.values()) {
      if (room.engine) this.pushState(room);
      this.pushLobby(room);
      if (room.engine && room.engine.state.phase === 'playing')
        this.scheduleBot(room, GameHost.BOT_TAKEOVER_MS);
    }
  }

  /** Periodic room reaping; call at a coarse interval. */
  reap(): void {
    this.manager.reap();
  }
}
