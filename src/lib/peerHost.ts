/**
 * Cross-tab play for static hosting, over BroadcastChannel.
 *
 * The previous local host gave every tab its own private room table, so a code
 * created in one tab could never be found in another — "No room with that code"
 * for a room that plainly existed.
 *
 * This module turns same-origin tabs into a real little network:
 *
 *   leader tab   owns the GameHost (rooms + engine) and answers intents
 *   peer tabs    send intents to the leader and receive room/state broadcasts
 *
 * The leader is simply the tab that created the room. Nothing is simulated:
 * the same `GameHost` and engine drive both windows, and each player receives
 * only their own hand.
 *
 * Scope: this is same-browser, same-device play across tabs/windows. It is not
 * a substitute for a deployed server (different devices, different people), and
 * the app says so.
 */
import type { ClientGameState, GameEvent, RoomLobbyState } from '../../shared/types';

type Listener = (...args: unknown[]) => void;

export interface PeerSocketLike {
  emit(event: string, ...args: unknown[]): unknown;
  on(event: string, fn: (...args: never[]) => void): unknown;
  off(event: string, fn?: (...args: never[]) => void): unknown;
  connect(): unknown;
  disconnect(): unknown;
  readonly connected: boolean;
}

/** Envelope exchanged between tabs. */
type Message =
  | { kind: 'hello'; tabId: string; hasLeader: boolean }
  | { kind: 'intent'; reqId: string; tabId: string; event: string; payload: unknown }
  | { kind: 'ack'; reqId: string; result: unknown }
  | { kind: 'event'; event: string; payload: unknown; room: string | null; to: string | null }
  | { kind: 'lobby-query'; tabId: string }
  | { kind: 'lobby-answer'; rooms: number };

const CHANNEL = 'rulebreakers-local';

export interface PeerDeps {
  /** The authoritative host, present only on the leader tab. */
  leaderLike?: {
    emit(event: string, ...args: unknown[]): unknown;
    /** Run an intent for a specific client (used for other tabs' intents). */
    emitAs?(clientId: string, event: string, args: unknown[]): unknown;
    /** Register where to send messages addressed to another tab's client. */
    setRoute?(fn: ((clientId: string, event: string, payload: unknown) => void) | null): void;
    on(event: string, fn: Listener): unknown;
    off(event: string, fn?: Listener): unknown;
  };
  tabId?: string;
}

/**
 * A socket-shaped object backed by BroadcastChannel instead of a server.
 */
export class PeerHost implements PeerSocketLike {
  private bc: BroadcastChannel | null = null;
  private listeners = new Map<string, Set<Listener>>();
  private tabId: string;
  private isLeader = false;
  private isConnected = false;
  /** reqId -> resolve */
  private pending = new Map<string, (r: unknown) => void>();
  /** The room this tab currently sits in, used to filter broadcasts. */
  private room: string | null = null;
  private stopLeaderForwarding: (() => void) | null = null;

  constructor(private deps: PeerDeps = {}) {
    this.tabId = deps.tabId ?? Math.random().toString(36).slice(2, 10);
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

  get connected(): boolean {
    return this.isConnected;
  }

  emit(event: string, ...args: unknown[]): this {
    const ack = typeof args[args.length - 1] === 'function'
      ? (args.pop() as (r: unknown) => void)
      : undefined;
    const payload = args[0];

    if (this.isLeader) {
      // Leader handles its own intents directly.
      this.runLeaderIntent(event, payload, ack);
      return this;
    }
    this.sendIntent(event, payload, ack);
    return this;
  }

  connect(): this {
    if (this.isConnected) return this;
    this.isConnected = true;

    if (typeof BroadcastChannel !== 'undefined') {
      this.bc = new BroadcastChannel(CHANNEL);
      this.bc.onmessage = (e: MessageEvent<Message>) => this.onMessage(e.data);
    }

    // Leadership is NOT claimed on connect: a tab that only wants to join must
    // be a client, or it would answer its own intents from an empty room table
    // (which is exactly the "No room with that code" bug). A tab becomes the
    // authority when it actually creates a room — see becomeLeader().
    queueMicrotask(() => {
      this.emitLocal('connect');
      this.bc?.postMessage({ kind: 'hello', tabId: this.tabId, hasLeader: this.isLeader } satisfies Message);
    });
    return this;
  }

  disconnect(): this {
    if (!this.isConnected) return this;
    this.isConnected = false;
    this.stopLeaderForwarding?.();
    this.bc?.close();
    this.bc = null;
    queueMicrotask(() => this.emitLocal('disconnect', 'io client disconnect'));
    return this;
  }

  // -------------------------------------------------------------- leader

  becomeLeader() {
    if (this.isLeader || !this.deps.leaderLike) return;
    this.isLeader = true;
    const leader = this.deps.leaderLike!;

    // Private state is addressed per client; forward it to the owning tab.
    const router = (clientId: string, event: string, payload: unknown) => {
      this.bc?.postMessage({ kind: 'event', event, payload, room: this.room, to: clientId } satisfies Message);
    };
    leader.setRoute?.(router);

    // Room-wide events go to the other tabs.
    const broadcast = (event: string, payload: unknown) => {
      this.bc?.postMessage({ kind: 'event', event, payload, room: this.room, to: null } satisfies Message);
    };
    // The host emits private state into its own listeners, which on this path
    // are not the app's; the app listens to this PeerHost. So re-emit it here.
    // (Remote clients' state is already handled by the router above.)
    const relay = (event: string, payload: unknown) => this.emitLocal(event, payload);

    const handlers: Array<readonly [string, (p: unknown) => void]> = [
      ['lobby:state', (p) => {
        relay('lobby:state', p);
        broadcast('lobby:state', p);
      }],
      ['game:began', (p) => {
        relay('game:began', p);
        broadcast('game:began', p);
      }],
      ['game:state', (p) => relay('game:state', p)],
    ];
    for (const [ev, fn] of handlers) leader.on(ev, fn);
    this.stopLeaderForwarding = () => {
      for (const [ev, fn] of handlers) leader.off(ev, fn);
      leader.setRoute?.(null);
    };
  }

  private runLeaderIntent(event: string, payload: unknown, ack?: (r: unknown) => void) {
    const leader = this.deps.leaderLike!;
    const answer = (result: unknown) => {
      // Track our own room/player so broadcasts are filtered correctly.
      this.absorbBinding(result);
      ack?.(result);
    };
    if (leader.emitAs) leader.emitAs(this.tabId, event, [payload, answer]);
    else leader.emit(event, payload, answer);
  }

  private absorbBinding(result: unknown) {
    const r = result as { room?: { code?: string }; playerId?: string } | undefined;
    if (r?.room?.code) this.room = r.room.code;
    void r?.playerId;
  }

  // -------------------------------------------------------------- follower

  private sendIntent(event: string, payload: unknown, ack?: (r: unknown) => void) {
    const reqId = `${this.tabId}:${Math.random().toString(36).slice(2, 8)}`;
    if (ack) this.pending.set(reqId, ack);
    if (!this.bc) {
      queueMicrotask(() => ack?.({ ok: false, error: 'NO_LEADER' }));
      return;
    }
    this.bc.postMessage({ kind: 'intent', reqId, tabId: this.tabId, event, payload } satisfies Message);
    // Do not hang forever if the leader tab is gone.
    setTimeout(() => {
      const waiting = this.pending.get(reqId);
      if (waiting) {
        this.pending.delete(reqId);
        waiting({ ok: false, error: 'LEADER_GONE' });
      }
    }, 4000);
  }

  private onMessage(msg: Message) {
    if (!msg) return;
    switch (msg.kind) {
      case 'hello':
        if (this.isLeader) {
          this.bc?.postMessage({ kind: 'lobby-answer', rooms: 1 } satisfies Message);
        }
        break;

      case 'intent': {
        if (!this.isLeader || msg.tabId === this.tabId) return;
        const leader = this.deps.leaderLike!;
        const answer = (result: unknown) => {
          this.bc?.postMessage({ kind: 'ack', reqId: msg.reqId, result } satisfies Message);
        };
        // Each remote tab is its own client: seats, hands and host rights are
        // resolved against its id, not the leader's.
        if (leader.emitAs) leader.emitAs(msg.tabId, msg.event, [msg.payload, answer]);
        else leader.emit(msg.event, msg.payload, answer);
        break;
      }

      case 'ack':
        if (this.isLeader) return;
        this.pending.get(msg.reqId)?.(msg.result);
        this.pending.delete(msg.reqId);
        this.absorbBinding(msg.result);
        break;

      case 'event':
        if (this.isLeader) return;
        // Addressed to one client: ignore unless that client is this tab.
        if (msg.to && msg.to !== this.tabId) return;
        if (msg.room && this.room && msg.room !== this.room) return;
        if (!this.room && msg.event === 'lobby:state') {
          const lobby = msg.payload as RoomLobbyState;
          this.room = lobby?.code ?? this.room;
        }
        this.emitLocal(msg.event, msg.payload);
        break;

      default:
        break;
    }
  }

  private emitLocal(event: string, ...args: unknown[]) {
    const set = this.listeners.get(event);
    if (!set) return;
    for (const fn of [...set]) fn(...args);
  }
}

export type { ClientGameState, GameEvent };
