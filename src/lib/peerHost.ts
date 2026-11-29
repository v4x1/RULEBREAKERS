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
  | { kind: 'claim'; tabId: string; at: number }
  | { kind: 'room-query'; tabId: string; code: string; reqId: string }
  | { kind: 'room-answer'; reqId: string; found: boolean }
  | { kind: 'snapshot-request'; tabId: string }
  | { kind: 'snapshot'; tabId: string; rooms: unknown[] };

const CHANNEL = 'rulebreakers-local';

export interface PeerDeps {
  /** The authoritative host, present only on the leader tab. */
  leaderLike?: {
    emit(event: string, ...args: unknown[]): unknown;
    /** Run an intent for a specific client (used for other tabs' intents). */
    emitAs?(clientId: string, event: string, args: unknown[]): unknown;
    /** Register where to send messages addressed to another tab's client. */
    setRoute?(fn: ((clientId: string, event: string, payload: unknown) => void) | null): void;
    /** Export the authoritative room tables, so another tab can take over. */
    exportState?(): unknown;
    /** Adopt exported tables when this tab becomes the authority. */
    importState?(snapshot: unknown): void;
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
  /**
   * A live mirror of the authority's tables. Kept current while the authority
   * is alive, because its memory dies with its tab — by the time we notice it
   * is gone it is too late to ask it for anything.
   */
  private mirror: unknown = undefined;
  private mirrorTimer: ReturnType<typeof setTimeout> | null = null;
  /** Pending reply to "does this room exist anywhere?". */
  private roomAnswer: ((found: boolean) => void) | null = null;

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

  becomeLeader(snapshot?: unknown) {
    if (this.isLeader || !this.deps.leaderLike) return;
    this.isLeader = true;
    const leader = this.deps.leaderLike!;

    if (snapshot !== undefined) leader.importState?.(snapshot);
    // Tell any other tab this one now owns the rooms, so a second claim cannot
    // fork the game into two authorities.
    this.bc?.postMessage({ kind: 'claim', tabId: this.tabId, at: Date.now() } satisfies Message);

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

    const publishMirror = () => {
      if (this.mirrorTimer) clearTimeout(this.mirrorTimer);
      this.mirrorTimer = setTimeout(() => {
        this.mirrorTimer = null;
        if (!this.isLeader) return;
        this.bc?.postMessage({
          kind: 'snapshot',
          tabId: this.tabId,
          rooms: (leader.exportState?.() ?? []) as unknown[],
        } satisfies Message);
      }, 120);
    };

    const handlers: Array<readonly [string, (p: unknown) => void]> = [
      ['lobby:state', (p) => {
        relay('lobby:state', p);
        broadcast('lobby:state', p);
        publishMirror();
      }],
      ['game:began', (p) => {
        relay('game:began', p);
        broadcast('game:began', p);
      }],
      ['game:state', (p) => {
        relay('game:state', p);
        publishMirror();
      }],
    ];
    for (const [ev, fn] of handlers) leader.on(ev, fn);
    this.stopLeaderForwarding = () => {
      for (const [ev, fn] of handlers) leader.off(ev, fn);
      leader.setRoute?.(null);
      if (this.mirrorTimer) clearTimeout(this.mirrorTimer);
      this.mirrorTimer = null;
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

  private async sendIntent(event: string, payload: unknown, ack?: (r: unknown) => void) {
    let res = await this.rawIntent(event, payload);
    const failure = (res as { error?: string } | undefined)?.error;

    // Joining needs a different question first. "Nobody answered" usually means
    // the code is simply wrong, not that a host died — so ask whether any tab
    // actually holds this room before saying either thing.
    if (event === 'room:join' && (failure === 'LEADER_GONE' || failure === 'ROOM_NOT_FOUND')) {
      const exists = await this.askIfRoomExists(String((payload as { code?: unknown })?.code ?? ''));
      if (!exists) return ack?.({ ok: false, error: 'ROOM_NOT_FOUND' });
    }

    if (failure === 'LEADER_GONE' || failure === 'ROOM_NOT_FOUND') {
      // The room's tab may have closed or reloaded. Try to take the game over
      // before telling the player the room is gone.
      if (await this.recoverByElection()) {
        if (this.isLeader) {
          this.runLeaderIntent(event, payload, ack);
          return;
        }
        res = await this.rawIntent(event, payload);
      }
    }
    ack?.(res);
  }

  /** One intent round-trip; resolves with LEADER_GONE if nobody answers. */
  private rawIntent(event: string, payload: unknown, timeoutMs = 2500) {
    return new Promise<unknown>((resolve) => {
      const reqId = `${this.tabId}:${Math.random().toString(36).slice(2, 8)}`;
      if (!this.bc) return resolve({ ok: false, error: 'NO_LEADER' });
      const timer = setTimeout(() => {
        if (this.pending.delete(reqId)) resolve({ ok: false, error: 'LEADER_GONE' });
      }, timeoutMs);
      this.pending.set(reqId, (r) => {
        clearTimeout(timer);
        resolve(r);
      });
      this.bc.postMessage({ kind: 'intent', reqId, tabId: this.tabId, event, payload } satisfies Message);
    });
  }

  /** Ask any live authority whether it holds this room. */
  private askIfRoomExists(code: string): Promise<boolean> {
    return new Promise<boolean>((resolve) => {
      if (!this.bc) return resolve(false);
      const reqId = `${this.tabId}:${Math.random().toString(36).slice(2, 8)}`;
      const timer = setTimeout(() => {
        this.roomAnswer = null;
        resolve(false);
      }, 600);
      this.roomAnswer = (found) => {
        clearTimeout(timer);
        resolve(found);
      };
      this.bc.postMessage({
        kind: 'room-query',
        tabId: this.tabId,
        code: code.toUpperCase().trim(),
        reqId,
      } satisfies Message);
    });
  }

  /**
   * The authority is gone (its tab was closed or reloaded). Ask the room's tab
   * for its tables; if one answers we adopt them and continue the game.
   */
  private async recoverByElection() {
    if (this.isLeader || !this.bc) return false;

    // Ask a live authority first (in case we joined a room but the host is
    // still around), then fall back to our mirror of the departed one.
    this.bc.postMessage({ kind: 'snapshot-request', tabId: this.tabId } satisfies Message);
    const live = await new Promise<unknown>((resolve) => {
      const onSnap = (data: unknown) => {
        const msg = data as Message;
        if (msg?.kind !== 'snapshot' || msg.tabId === this.tabId) return;
        this.bc?.removeEventListener('message', onSnap as never);
        resolve(msg.rooms);
      };
      this.bc!.addEventListener('message', onSnap as never);
      setTimeout(() => {
        this.bc?.removeEventListener('message', onSnap as never);
        resolve(undefined);
      }, 500);
    });

    const snapshot = live ?? this.mirror;
    if (snapshot === undefined) return false;
    this.becomeLeader(snapshot);
    return this.isLeader;
  }

  private onMessage(msg: Message) {
    if (!msg) return;
    switch (msg.kind) {
      case 'hello':
        break;

      case 'room-query': {
        // A peer is asking whether this room still exists — which means it
        // already failed to reach an authority. Answer from authority if we are
        // it, otherwise from the mirror we hold for a host that is gone.
        const mirrored = (this.mirror as { rooms?: { code: string }[] } | undefined)?.rooms?.some(
          (r) => r.code === msg.code,
        );
        let found = false;
        if (this.isLeader) {
          const rooms = (this.deps.leaderLike?.exportState?.() ?? {}) as {
            rooms?: { code: string }[];
          };
          found = Boolean(rooms.rooms?.some((r) => r.code === msg.code));
        } else if (mirrored) {
          found = true;
          // We hold the room but nobody is serving it: take over now, so the
          // asker's retry lands on a live authority instead of failing again.
          this.becomeLeader(this.mirror);
        }
        if (found) {
          this.bc?.postMessage({ kind: 'room-answer', reqId: msg.reqId, found } satisfies Message);
        }
        break;
      }

      case 'room-answer':
        if (this.isLeader) break;
        this.roomAnswer?.(msg.found);
        this.roomAnswer = null;
        break;

      case 'claim':
        // Another tab took over the rooms; stop acting as an authority.
        if (msg.tabId !== this.tabId && this.isLeader) {
          this.isLeader = false;
          this.stopLeaderForwarding?.();
          this.stopLeaderForwarding = null;
        }
        break;

      case 'snapshot': {
        if (msg.tabId === this.tabId) return;
        // Keep the newest authoritative tables. If that tab disappears, this
        // is what lets us carry the game on instead of ending it.
        this.mirror = msg.rooms;
        break;
      }

      case 'snapshot-request': {
        if (!this.isLeader || msg.tabId === this.tabId) return;
        this.bc?.postMessage({
          kind: 'snapshot',
          tabId: this.tabId,
          rooms: (this.deps.leaderLike?.exportState?.() ?? []) as unknown[],
        } satisfies Message);
        break;
      }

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
