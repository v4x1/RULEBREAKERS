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
import { LocalHost } from './localHost';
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
  | { kind: 'here'; tabId: string }
  | { kind: 'intent'; reqId: string; tabId: string; event: string; payload: unknown; room: string | null }
  | { kind: 'ack'; reqId: string; result: unknown }
  | { kind: 'event'; event: string; payload: unknown; room: string | null; to: string | null }
  | { kind: 'claim'; tabId: string; code: string; at: number }
  | { kind: 'room-query'; tabId: string; code: string; reqId: string }
  | { kind: 'room-answer'; tabId: string; reqId: string; found: boolean; holding: boolean }
  | { kind: 'snapshot-request'; tabId: string }
  | { kind: 'snapshot'; tabId: string; state: unknown }
  | { kind: 'claimed'; tabId: string };

const CHANNEL = 'rulebreakers-local';

/** The room code an intent is aimed at, if it is room-scoped. */
function codeOf(payload: unknown): string {
  return String((payload as { code?: unknown } | undefined)?.code ?? '')
    .toUpperCase()
    .trim();
}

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
  /**
   * Rooms THIS tab serves. Leadership is per room, not per browser: a single
   * global authority meant creating a second room froze the first one, and a
   * tab that had once been an authority answered joins for rooms it did not
   * hold. Both were player-visible ("No room with that code" for a room on
   * screen).
   */
  private serving = new Set<string>();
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
  private roomAnswer: ((reply: { found: boolean; holding: boolean }) => void) | null = null;

  /** True once another tab on this origin has answered us. */
  private sawPeer = false;

  /**
   * Ask whether any other tab of this app is open on this origin.
   *
   * A room code only resolves between tabs of the same origin, so this decides
   * whether "not found" means "wrong code" or "the room is somewhere this tab
   * cannot reach" — the difference between a typo and an impossible request.
   */
  peerPresent(timeoutMs = 350): Promise<boolean> {
    if (!this.bc) return Promise.resolve(false);
    if (this.sawPeer) return Promise.resolve(true);
    return new Promise((resolve) => {
      this.bc!.postMessage({ kind: 'hello', tabId: this.tabId, hasLeader: this.isLeader } satisfies Message);
      const timer = setTimeout(() => resolve(this.sawPeer), timeoutMs);
      const check = setInterval(() => {
        if (!this.sawPeer) return;
        clearInterval(check);
        clearTimeout(timer);
        resolve(true);
      }, 50);
      setTimeout(() => clearInterval(check), timeoutMs + 50);
    });
  }
  /** True when this tab is able to answer intents locally (it runs the host). */
  private forwarder = false;
  private get isLeader(): boolean {
    return this.forwarder;
  }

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

    const code = codeOf(payload);
    // Answer locally only for rooms this tab serves. Anything else belongs to
    // another tab (or to nobody), so it must be asked rather than assumed.
    // `room:create` and `room:rejoin` are always ours to answer: the first
    // makes a room, the second asks whether a remembered one is still valid.
    if (
      this.isLeader &&
      (event === 'room:create' || event === 'room:rejoin' || !code || this.serving.has(code))
    ) {
      this.runLeaderIntent(event, payload, ack);
      return this;
    }
    void this.routeJoin(event, payload, code, ack);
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
    if (!this.deps.leaderLike) return;
    this.forwarder = true;
    this.startForwarding();
  }

  /** Serve `code` from this tab, adopting the mirrored tables that hold it. */
  private adopt(code: string) {
    if (!this.mirror || !this.deps.leaderLike?.importState) return false;
    this.deps.leaderLike.importState(this.mirror);
    this.becomeLeader();
    this.serving.add(code);
    this.bc?.postMessage({ kind: 'claim', tabId: this.tabId, code, at: Date.now() } satisfies Message);
    return true;
  }

  /** Tell the other tabs this tab now serves `code`. */
  private announce(code: string) {
    this.serving.add(code);
    this.bc?.postMessage({ kind: 'claim', tabId: this.tabId, code, at: Date.now() } satisfies Message);
  }

  private startForwarding() {
    if (this.stopLeaderForwarding || !this.deps.leaderLike) return;
    const leader = this.deps.leaderLike;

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
          state: leader.exportState?.() ?? null,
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
      // Serving is a property of the transport, not something every caller has
      // to remember: creating a room here means this tab now serves it.
      const created = (result as { room?: { code?: string } } | undefined)?.room?.code;
      if (event === 'room:create' && created) this.announce(created.toUpperCase().trim());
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

  /**
   * Ask the browser who serves this room, then send the intent there.
   *
   * A join asks the room question first: if nobody holds the code, it is simply
   * wrong and the player is told so at once instead of after a timeout. If a
   * tab holds it without serving it, it takes over and the intent is retried
   * against a live authority rather than a frozen room.
   */
  private async routeJoin(event: string, payload: unknown, code: string, ack?: (r: unknown) => void) {
    if (event === 'room:join' && code) {
      const outcome = await this.askWhoServes(code);
      if (outcome === 'none') return ack?.({ ok: false, error: 'ROOM_NOT_FOUND' });
      if (outcome === 'adopted') await this.waitForClaim(1500);
    }
    const res = await this.rawIntent(event, payload);
    const failure = (res as { error?: string } | undefined)?.error;
    // The serving tab may have closed between the question and the intent.
    if (event === 'room:join' && failure === 'LEADER_GONE') {
      const outcome = await this.askWhoServes(code);
      if (outcome === 'none') return ack?.({ ok: false, error: 'ROOM_NOT_FOUND' });
      if (outcome === 'adopted') await this.waitForClaim(1500);
      return ack?.(await this.rawIntent(event, payload));
    }
    ack?.(res);
  }

  /** One intent round-trip; resolves with LEADER_GONE if nobody answers. */
  private rawIntent(event: string, payload: unknown, timeoutMs = 2500) {
    return new Promise<unknown>((resolve) => {
      const reqId = `${this.tabId}:${Math.random().toString(36).slice(2, 8)}`;
      if (!this.bc) return resolve({ ok: false, error: 'NO_LEADER' });
      const timer = setTimeout(() => {
        if (!this.pending.delete(reqId)) return;
        // Nobody answered. If we mirrored this room's tables, take it over and
        // answer the intent ourselves; otherwise report the authority gone.
        // Every path must resolve: a hanging promise freezes the player's UI.
        void this.recover(event, payload).then((adopted) => {
          if (adopted) this.runLeaderIntent(event, payload, (r) => resolve(r));
          else resolve({ ok: false, error: 'LEADER_GONE' });
        });
      }, timeoutMs);
      this.pending.set(reqId, (r) => {
        clearTimeout(timer);
        resolve(r);
      });
      this.bc.postMessage({
        kind: 'intent',
        reqId,
        tabId: this.tabId,
        event,
        payload,
        // Scenes carry no code (lobby:ready is a boolean), so name the room the
        // intent belongs to; the serving tab filters on it.
        room: codeOf(payload) || this.room,
      } satisfies Message);
    });
  }

  /**
   * Ask whether any tab holds this room, and adopt it here if one holds it
   * without serving it.
   */
  private askWhoServes(code: string): Promise<'served' | 'adopted' | 'none'> {
    return new Promise((resolve) => {
      if (!this.bc) return resolve('none');
      let best: 'served' | 'adopted' | 'none' = 'none';
      const reqId = `${this.tabId}:${Math.random().toString(36).slice(2, 8)}`;
      const finish = () => {
        clearTimeout(timer);
        this.roomAnswer = null;
        resolve(best);
      };
      const timer = setTimeout(finish, 700);
      this.roomAnswer = (reply) => {
        if (!reply.found) return;
        // Someone serves it, or we just adopted it ourselves: either way stop
        // waiting for a better answer.
        if (reply.holding) best = 'adopted';
        else best = 'served';
        finish();
      };
      this.bc.postMessage({
        kind: 'room-query',
        tabId: this.tabId,
        code: code.toUpperCase().trim(),
        reqId,
      } satisfies Message);
    });
  }

  /** Wait for a handover we triggered to finish. */
  private waitForClaim(ms: number): Promise<boolean> {
    if (!this.bc) return Promise.resolve(false);
    const bc = this.bc;
    return new Promise((resolve) => {
      const finish = (done: boolean) => {
        clearTimeout(timer);
        bc.removeEventListener('message', onMsg as never);
        resolve(done);
      };
      const onMsg = (e: MessageEvent<Message>) => {
        if (e.data?.kind === 'claimed') finish(true);
      };
      const timer = setTimeout(() => finish(false), ms);
      bc.addEventListener('message', onMsg as never);
    });
  }

  /**
   * The tab serving an intent's room has gone. If we mirror its tables, take
   * the room over and answer the intent ourselves instead of failing.
   */
  private async recover(event: string, payload: unknown): Promise<boolean> {
    const code = codeOf(payload) || this.room;
    if (!code || !this.mirror || !this.deps.leaderLike?.importState) return false;
    const holds = (this.mirror as { rooms?: { code?: string }[] })?.rooms?.some((r) => r.code === code);
    if (!holds) return false;
    this.deps.leaderLike.importState(this.mirror);
    this.becomeLeader();
    this.announce(code);
    this.runLeaderIntent(event, payload, undefined);
    return true;
  }


  private onMessage(msg: Message) {
    if (!msg) return;
    switch (msg.kind) {
      case 'hello':
        // Answer so the asker knows it is not alone. A room code can only
        // resolve between tabs of the SAME origin: another browser, another
        // Cloudflare preview URL or a mobile device cannot see this channel,
        // and saying "wrong code" there sends the player hunting for a typo
        // that does not exist.
        if (msg.tabId !== this.tabId) {
          this.bc?.postMessage({ kind: 'here', tabId: this.tabId } satisfies Message);
        }
        break;

      case 'here':
        if (msg.tabId !== this.tabId) this.sawPeer = true;
        break;

      case 'room-query': {
        // Do we hold this room? Our own table is the truth if we serve it;
        // otherwise our mirror is, because adopting it is what happens next.
        if (this.serving.has(msg.code)) {
          this.bc?.postMessage({
            kind: 'room-answer', tabId: this.tabId, reqId: msg.reqId, found: true, holding: false,
          } satisfies Message);
          break;
        }
        const holds = (this.mirror as { rooms?: { code?: string }[] } | null)?.rooms?.some(
          (r) => r.code === msg.code,
        );
        if (!holds) break; // silence: someone else may hold it

        // Holding but not serving: the intent that follows would go unanswered.
        // Adopt it, and answer only now that the tables are live here.
        if (!this.adopt(msg.code)) break;
        this.bc?.postMessage({
          kind: 'room-answer', tabId: this.tabId, reqId: msg.reqId, found: true, holding: true,
        } satisfies Message);
        this.bc?.postMessage({ kind: 'claimed', tabId: this.tabId } satisfies Message);
        break;
      }

      case 'room-answer':
        if (msg.tabId === this.tabId) break;
        this.roomAnswer?.({ found: msg.found, holding: msg.holding });
        break;

      case 'claim':
        // Another tab now serves that room. Give up only that room — a second
        // room in another tab must not freeze the one hosted here.
        if (msg.tabId === this.tabId) break;
        this.serving.delete(msg.code);
        break;

      case 'snapshot': {
        if (msg.tabId === this.tabId) return;
        // Keep the newest authoritative tables. If that tab disappears, this
        // is what lets us carry the game on instead of ending it.
        this.mirror = msg.state;
        break;
      }

      case 'snapshot-request': {
        if (!this.isLeader || msg.tabId === this.tabId) return;
        this.bc?.postMessage({
          kind: 'snapshot',
          tabId: this.tabId,
          state: this.deps.leaderLike?.exportState?.() ?? null,
        } satisfies Message);
        break;
      }

      case 'intent': {
        if (!this.isLeader || msg.tabId === this.tabId) return;
        const target = msg.room ?? codeOf(msg.payload);
        if (target && msg.event !== 'room:rejoin' && msg.event !== 'room:create' && !this.serving.has(target)) return;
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
        if (this.isLeader && this.pending.size === 0) return;
        this.pending.get(msg.reqId)?.(msg.result);
        this.pending.delete(msg.reqId);
        this.absorbBinding(msg.result);
        break;

      case 'event':
        // A serving tab relays other tabs' events; it never consumes them.
        // (Only the private-state relay legitimately returns to its sender.)
        if (this.isLeader && msg.to === null) return;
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

/**
 * Build the cross-tab transport for this tab.
 *
 * Production and tests must construct it through here. They used to build it
 * separately, and production forgot half the hooks — which is how the recovery
 * code passed every test while being dead in the shipped app.
 */
export function createPeerHost(tabId = `tab-${Math.random().toString(36).slice(2, 10)}`): PeerHost {
  const local = new LocalHost(tabId);
  return new PeerHost({
    tabId,
    leaderLike: {
      emit: (e: string, ...a: unknown[]) => local.emit(e, ...a),
      emitAs: (id: string, e: string, a: unknown[]) => local.emitAs(id, e, a),
      setRoute: (fn: ((clientId: string, event: string, payload: unknown) => void) | null) =>
        local.setRoute(fn),
      on: (e: string, fn: (...args: never[]) => void) => local.on(e, fn as never),
      off: (e: string, fn?: (...args: never[]) => void) => local.off(e, fn as never),
      exportState: () => local.exportState(),
      importState: (snapshot: unknown) => local.importState(snapshot),
    },
  });
}

export type { ClientGameState, GameEvent };
