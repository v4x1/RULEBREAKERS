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

/** Default client id; each tab passes its own so seats stay distinct. */
const DEFAULT_CLIENT_ID = 'local-browser';

/**
 * Message queue: the host emits before the originating call returns, exactly
 * like a server would. Local callers are asynchronous, so emissions are
 * buffered per turn and flushed on a microtask after the call completes.
 */
export class LocalHost {
  private listeners = new Map<string, Set<Listener>>();
  private host: GameHost;
  private clientId: string;
  private flushing = false;
  private flushScheduled = false;
  private pending: Array<{ event: string; payload: unknown; to: string | null }> = [];
  private isConnected = false;
  /** Set by PeerHost on the leader tab: forwards a message to a specific tab. */
  private route: ((clientId: string, event: string, payload: unknown) => void) | null = null;

  constructor(clientId: string = DEFAULT_CLIENT_ID) {
    this.clientId = clientId;
    const transport: Transport = {
      id: clientId,
      // Keep the addressed client so the leader can route each player's
      // private state to the tab that owns it.
      emitTo: (target, event, payload) => this.deliver(event, payload, target),
      emitToRoom: (_roomCode, event, payload) => this.deliver(event, payload, null),
      now: () => Date.now(),
    };
    this.host = new GameHost(transport);
  }

  /** Register a router for messages addressed to another tab's client. */
  setRoute(fn: ((clientId: string, event: string, payload: unknown) => void) | null) {
    this.route = fn;
  }

  /** Snapshot the authoritative tables so another tab can take over. */
  exportState(): unknown {
    return this.host.exportState();
  }

  /** Adopt tables exported by a departing authority and keep playing. */
  importState(snapshot: unknown) {
    this.host.importState(snapshot);
  }

  // -------------------------------------------------------- socket surface

  on(event: string, fn: Listener): this {
    if (!this.listeners.has(event)) this.listeners.set(event, new Set());
    this.listeners.get(event)!.add(fn as unknown as Listener);
    return this;
  }

  off(event: string, fn?: Listener): this {
    if (!fn) this.listeners.delete(event);
    else this.listeners.get(event)?.delete(fn as unknown as Listener);
    return this;
  }

  emit(event: string, ...args: unknown[]): this {
    return this.emitAs(this.clientId, event, args);
  }

  /**
   * Run an intent on behalf of a specific client. Used when one tab hosts for
   * other tabs: each remote tab keeps its own seat and identity.
   */
  emitAs(clientId: string, event: string, args: unknown[] = []): this {
    const ack = typeof args[args.length - 1] === 'function'
      ? (args.pop() as (r: unknown) => void)
      : undefined;
    const payload = args[0];

    const result = this.handle(clientId, event, payload);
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
      this.host.connect(this.clientId);
      queueMicrotask(() => this.emitLocal('connect'));
    }
    return this;
  }

  disconnect(): this {
    if (this.isConnected) {
      this.isConnected = false;
      this.host.disconnect(this.clientId);
      queueMicrotask(() => this.emitLocal('disconnect', 'io client disconnect'));
    }
    return this;
  }

  get connected(): boolean {
    return this.isConnected;
  }

  // ------------------------------------------------------------- internals

  private handle(clientId: string, event: string, payload: unknown): unknown {
    const p = (payload ?? {}) as never;
    switch (event) {
      case 'room:create':
        return this.host.roomCreate(clientId, p);
      case 'room:join':
        return this.host.roomJoin(clientId, p);
      case 'room:rejoin':
        return this.host.roomRejoin(clientId, p);
      case 'lobby:ready':
        return this.host.lobbyReady(clientId, !!payload);
      case 'lobby:addBot':
        return this.host.lobbyAddBot(clientId);
      case 'lobby:removeBot':
        return this.host.lobbyRemoveBot(clientId, String(payload));
      case 'lobby:start':
        return this.host.lobbyStart(clientId, p);
      case 'game:action':
        return this.host.gameAction(clientId, p);
      case 'game:rematch':
        return this.host.gameRematch(clientId);
      case 'game:leave':
        this.host.gameLeave(clientId);
        return { ok: true };
      default:
        return { ok: false, error: 'UNKNOWN_ACTION' };
    }
  }

  private deliver(event: string, payload: unknown, to: string | null = null) {
    this.pending.push({ event, payload, to });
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
        const { event, payload, to } = this.pending.shift()!;
        // Private state must never reach a tab it is not addressed to: only
        // emit locally when it belongs to this client (or is room-wide).
        // Deliver only what belongs to this tab. Remote clients' messages are
        // handed to the router so they reach their own tab.
        const forMe = !to || to === this.clientId;
        if (forMe) this.emitLocal(event, payload);
        // Any other client is a different tab: hand it to the router.
        if (to && !forMe && this.route) this.route(to, event, payload);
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
