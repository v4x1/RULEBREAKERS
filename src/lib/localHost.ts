/**
 * In-browser game host for static hosting.
 *
 * GitHub Pages serves files and nothing else — there is no Node process, so a
 * Socket.IO server cannot exist there. Rather than showing a dead "Create Room"
 * button, this host runs the *same* `GameHost` and the same engine inside the
 * page and exposes the small slice of the socket API the app already uses
 * (`emit`, `on`, `off`).
 *
 * What this gives you on a static site:
 *   - create a room, add bots, play full matches, rankings, rematch
 *   - the genuine engine: 100-card deck, rules, chaos, curses, Shadow Pack
 *
 * What it cannot give you (and does not pretend to):
 *   - two humans on different devices. That needs a deployed server.
 *
 * The app therefore shows a clearly labelled "This device" mode instead of
 * failing with "The server did not answer".
 */
import { GameHost, type Transport } from '../../server/host';
import type { ClientGameState, GameEvent, RoomLobbyState } from '../../shared/types';

type Listener = (...args: unknown[]) => void;

const CLIENT_ID = 'local-browser';

/**
 * Message queue: the host emits before the originating call returns, exactly
 * like a server would. Local callers are asynchronous, so emissions are
 * buffered per turn and flushed on a microtask after the call completes.
 */
export class LocalHost {
  private listeners = new Map<string, Set<Listener>>();
  private host: GameHost;
  private flushing = false;
  private flushScheduled = false;
  private pending: Array<{ event: string; payload: unknown }> = [];
  private isConnected = false;

  constructor() {
    const transport: Transport = {
      id: CLIENT_ID,
      emitTo: (_clientId, event, payload) => this.deliver(event, payload),
      emitToRoom: (_roomCode, event, payload) => this.deliver(event, payload),
      now: () => Date.now(),
    };
    this.host = new GameHost(transport);
  }

  // -------------------------------------------------------- socket surface

  on(event: string, fn: (...args: never[]) => void): this {
    if (!this.listeners.has(event)) this.listeners.set(event, new Set());
    this.listeners.get(event)!.add(fn as unknown as Listener);
    return this;
  }

  off(event: string, fn?: (...args: never[]) => void): this {
    if (!fn) this.listeners.delete(event);
    else this.listeners.get(event)?.delete(fn as unknown as Listener);
    return this;
  }

  emit(event: string, ...args: unknown[]): this {
    const ack = typeof args[args.length - 1] === 'function'
      ? (args.pop() as (r: unknown) => void)
      : undefined;
    const payload = args[0];

    const result = this.handle(event, payload);
    // Deliver queued broadcasts, then acknowledge — server-equivalent ordering.
    queueMicrotask(() => {
      this.flush();
      ack?.(result ?? { ok: true });
    });
    return this;
  }

  connect(): this {
    if (!this.isConnected) {
      this.isConnected = true;
      this.host.connect(CLIENT_ID);
      queueMicrotask(() => this.emitLocal('connect'));
    }
    return this;
  }

  disconnect(): this {
    if (this.isConnected) {
      this.isConnected = false;
      this.host.disconnect(CLIENT_ID);
      queueMicrotask(() => this.emitLocal('disconnect', 'io client disconnect'));
    }
    return this;
  }

  get connected(): boolean {
    return this.isConnected;
  }

  // ------------------------------------------------------------- internals

  private handle(event: string, payload: unknown): unknown {
    const p = (payload ?? {}) as never;
    switch (event) {
      case 'room:create':
        return this.host.roomCreate(CLIENT_ID, p);
      case 'room:join':
        return this.host.roomJoin(CLIENT_ID, p);
      case 'room:rejoin':
        return this.host.roomRejoin(CLIENT_ID, p);
      case 'lobby:ready':
        return this.host.lobbyReady(CLIENT_ID, !!payload);
      case 'lobby:addBot':
        return this.host.lobbyAddBot(CLIENT_ID);
      case 'lobby:removeBot':
        return this.host.lobbyRemoveBot(CLIENT_ID, String(payload));
      case 'lobby:start':
        return this.host.lobbyStart(CLIENT_ID, p);
      case 'game:action':
        return this.host.gameAction(CLIENT_ID, p);
      case 'game:rematch':
        return this.host.gameRematch(CLIENT_ID);
      case 'game:leave':
        this.host.gameLeave(CLIENT_ID);
        return { ok: true };
      default:
        return { ok: false, error: 'UNKNOWN_ACTION' };
    }
  }

  private deliver(event: string, payload: unknown) {
    this.pending.push({ event, payload });
    // Emissions can originate from timers (bot turns), not just from `emit`,
    // so flushing cannot be tied to an incoming call.
    if (!this.flushScheduled) {
      this.flushScheduled = true;
      queueMicrotask(() => {
        this.flushScheduled = false;
        this.flush();
      });
    }
  }

  private flush() {
    if (this.flushing) return;
    this.flushing = true;
    try {
      while (this.pending.length) {
        const { event, payload } = this.pending.shift()!;
        this.emitLocal(event, payload);
      }
    } finally {
      this.flushing = false;
    }
  }

  private emitLocal(event: string, ...args: unknown[]) {
    const set = this.listeners.get(event);
    if (!set) return;
    for (const fn of [...set]) fn(...args);
  }
}

/** Shape used by the rest of the app; mirrors socket.io-client. */
export interface LocalSocketLike {
  emit(event: string, ...args: unknown[]): unknown;
  on(event: string, fn: Listener): unknown;
  off(event: string, fn?: Listener): unknown;
}

export type LocalStatePayload = { state: ClientGameState; events: GameEvent[] };
export type { RoomLobbyState };
