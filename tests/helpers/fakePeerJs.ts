/**
 * In-memory PeerJS stand-in for tests.
 *
 * It models exactly the surface `WebRtcSocket` uses — peers, ids, reliable
 * ordered data connections, errors (`unavailable-id`, `peer-unavailable`,
 * `network`), signaling drops (`disconnected` + `reconnect()`) and teardown —
 * without any browser, sockets or WebRTC. Message delivery is asynchronous
 * (microtask-flushed), like the real event loop.
 *
 * Test-only hooks let a test sever a live data channel or drop the signaling
 * connection without destroying either peer, which is how the reconnect paths
 * are exercised deterministically.
 *
 * NOTE: passing these tests proves the host-authoritative protocol works. It
 * proves nothing about NAT traversal, TURN reachability or real WebRTC.
 */

export const fakeNetworks: FakePeerNetwork[] = [];

type Listener = (...args: never[]) => void;

function on(target: { listeners: Map<string, Set<Listener>> }, event: string, cb: Listener) {
  let set = target.listeners.get(event);
  if (!set) {
    set = new Set();
    target.listeners.set(event, set);
  }
  set.add(cb);
}

function off(target: { listeners: Map<string, Set<Listener>> }, event: string, cb?: Listener) {
  if (!cb) {
    target.listeners.delete(event);
    return;
  }
  target.listeners.get(event)?.delete(cb);
}

function emit(target: { listeners: Map<string, Set<Listener>> }, event: string, ...args: unknown[]) {
  const set = target.listeners.get(event);
  if (!set) return;
  for (const cb of [...set]) (cb as (...a: unknown[]) => void)(...args);
}

export class FakeDataConnection {
  open = false;
  destroyed = false;
  readonly metadata?: unknown;
  readonly listeners = new Map<string, Set<Listener>>();
  partner: FakeDataConnection | null = null;
  /** The peer object that holds this end of the channel. */
  owner: FakePeer | null = null;

  constructor(
    private readonly network: FakePeerNetwork,
    public readonly localPeerId: string,
    public readonly remotePeerId: string,
    metadata?: unknown,
  ) {
    this.metadata = metadata;
  }

  /** PeerJS exposes the REMOTE peer's id as `conn.peer`. */
  get peer(): string {
    return this.remotePeerId;
  }

  pair(other: FakeDataConnection): void {
    this.partner = other;
  }

  on(event: string, cb: Listener): this {
    on(this, event, cb);
    return this;
  }

  off(event: string, cb?: Listener): this {
    off(this, event, cb);
    return this;
  }

  send(data: unknown): void {
    if (!this.open || this.destroyed) {
      throw new Error('Connection is not open');
    }
    const raw = structuredClone(data);
    const partner = this.partner;
    // In-order delivery: a message handed to an open channel is pumped out
    // even if the channel is torn down while it waits behind already-queued
    // work. A real channel cannot deliver `close` before earlier messages.
    const deliverable = !!partner && partner.open && !partner.destroyed;
    this.network.enqueue(() => {
      if (!deliverable || !partner) return;
      emit(partner, 'data', raw);
    });
  }

  close(): void {
    this.network.sever(this);
  }
}

export class FakePeer {
  readonly listeners = new Map<string, Set<Listener>>();
  open = false;
  destroyed = false;
  disconnected = false;

  constructor(
    private readonly network: FakePeerNetwork,
    readonly id: string,
    readonly options?: unknown,
  ) {
    network._register(this);
  }

  on(event: string, cb: Listener): this {
    on(this, event, cb);
    return this;
  }

  off(event: string, cb?: Listener): this {
    off(this, event, cb);
    return this;
  }

  connect(remoteId: string, options?: { reliable?: boolean; serialization?: string; metadata?: unknown }): FakeDataConnection {
    return this.network._createConnection(this, remoteId, options);
  }

  reconnect(): void {
    this.network._reconnect(this);
  }

  disconnect(): void {
    this.network._disconnect(this);
  }

  destroy(): void {
    this.network._destroy(this);
  }
}

export class FakePeerNetwork {
  /** id -> peer, holding ids reserved by open OR merely disconnected peers. */
  private readonly peers = new Map<string, FakePeer>();
  private readonly connections = new Set<FakeDataConnection>();
  private queue: Array<() => void> = [];
  private flushScheduled = false;
  /** When false, peers cannot open or signal (signaling outage). */
  online = true;
  private idCounter = 0;

  constructor() {
    fakeNetworks.push(this);
  }

  reset(): void {
    this.online = true;
    for (const peer of [...this.peers.values()]) this._destroy(peer);
    this.peers.clear();
    this.connections.clear();
    this.queue = [];
    this.flushScheduled = false;
  }

  /** Async delivery, like a real event loop (macrotasks, not microtasks). */
  enqueue(fn: () => void): void {
    this.queue.push(fn);
    if (this.flushScheduled) return;
    this.flushScheduled = true;
    setTimeout(() => {
      const work = this.queue;
      this.queue = [];
      this.flushScheduled = false;
      for (const fn of work) fn();
    }, 0);
  }

  has(id: string): boolean {
    const peer = this.peers.get(id);
    return !!peer && !peer.destroyed && !peer.disconnected;
  }

  /** Drop the signaling channel of one peer without touching its media. */
  dropSignaling(id: string): void {
    const peer = this.peers.get(id);
    if (!peer || peer.destroyed || peer.disconnected) return;
    peer.disconnected = true;
    peer.open = false;
    this.enqueue(() => emit(peer, 'disconnected'));
  }

  /** Permanently remove a peer (its browser closed, for good). */
  destroyPeer(id: string): void {
    const peer = this.peers.get(id);
    if (peer) this._destroy(peer);
  }

  /** Sever the data channel pair between two peers, peers survive (transient loss). */
  severConnection(idA: string, idB: string): void {
    for (const conn of [...this.connections]) {
      if (conn.localPeerId === idA && conn.remotePeerId === idB && !conn.destroyed) {
        this.sever(conn);
      }
    }
  }

  liveConnections(): number {
    return [...this.connections].filter((c) => !c.destroyed).length / 2;
  }

  /** The peer registry, exposed so tests can assert cleanup. */
  peek(id: string): FakePeer | undefined {
    return this.peers.get(id);
  }

  nextId(prefix: string): string {
    this.idCounter += 1;
    return `${prefix}-${this.idCounter.toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  }

  // ------------------------------------------------------------ internals

  _register(peer: FakePeer): void {
    this.enqueue(() => {
      if (peer.destroyed) return;
      if (!this.online) {
        emit(peer, 'error', Object.assign(new Error('Connection to the signaling server failed'), { type: 'network' }));
        return;
      }
      const existing = this.peers.get(peer.id);
      if (existing && existing !== peer && !existing.destroyed) {
        emit(peer, 'error', Object.assign(new Error('ID is taken'), { type: 'unavailable-id' }));
        return;
      }
      this.peers.set(peer.id, peer);
      peer.open = true;
      peer.disconnected = false;
      emit(peer, 'open', peer.id);
    });
  }

  _createConnection(
    from: FakePeer,
    remoteId: string,
    options?: { metadata?: unknown },
  ): FakeDataConnection {
    const conn = new FakeDataConnection(this, from.id, remoteId, options?.metadata);
    const remote = new FakeDataConnection(this, remoteId, from.id, options?.metadata);
    conn.pair(remote);
    remote.pair(conn);
    conn.owner = from;
    this.connections.add(conn);
    this.connections.add(remote);

    this.enqueue(() => {
      if (from.destroyed) return;
      if (!this.online) {
        emit(from, 'error', Object.assign(new Error('Connection to the signaling server failed'), { type: 'network' }));
        return;
      }
      const target = this.peers.get(remoteId);
      if (!target || target.destroyed || target.disconnected) {
        emit(from, 'error', Object.assign(new Error('Could not connect to peer'), { type: 'peer-unavailable' }));
        return;
      }
      remote.owner = target;
      conn.open = true;
      remote.open = true;
      emit(target, 'connection', remote);
      emit(remote, 'open');
      emit(conn, 'open');
    });
    return conn;
  }

  sever(conn: FakeDataConnection): void {
    const other = conn.partner;
    if (conn.destroyed) return;
    conn.destroyed = true;
    conn.open = false;
    if (other) {
      other.destroyed = true;
      other.open = false;
    }
    this.enqueue(() => {
      emit(conn, 'close');
      if (other) emit(other, 'close');
    });
  }

  _reconnect(peer: FakePeer): void {
    this.enqueue(() => {
      if (peer.destroyed) return;
      if (!this.online) return; // stays disconnected; caller retries
      const existing = this.peers.get(peer.id);
      if (existing && existing !== peer && !existing.destroyed) {
        emit(peer, 'error', Object.assign(new Error('ID is taken'), { type: 'unavailable-id' }));
        return;
      }
      this.peers.set(peer.id, peer);
      peer.disconnected = false;
      peer.open = true;
      emit(peer, 'open', peer.id);
    });
  }

  _disconnect(peer: FakePeer): void {
    if (peer.destroyed) return;
    peer.disconnected = true;
    peer.open = false;
    // The id stays reserved for a while, exactly like the real service.
    this.enqueue(() => emit(peer, 'disconnected'));
  }

  _destroy(peer: FakePeer): void {
    if (peer.destroyed) return;
    peer.destroyed = true;
    peer.open = false;
    peer.disconnected = true;
    if (this.peers.get(peer.id) === peer) this.peers.delete(peer.id);
    // Every data channel this peer holds is severed with it.
    for (const conn of [...this.connections]) {
      if (conn.owner === peer) {
        this.sever(conn);
      }
    }
    this.enqueue(() => emit(peer, 'close'));
  }
}

/** How the transport constructs peers: `new FakePeer(id, options)`. */
export function makePeerFactory(network: FakePeerNetwork) {
  return (id: string | undefined, _options: unknown) => {
    const peerId = id ?? network.nextId('peer');
    return new FakePeer(network, peerId, _options);
  };
}

/** Flush pending microtasks/messages until `pred` holds or we run out of patience. */
export async function waitFor(
  pred: () => boolean,
  { tries = 200, stepMs = 2 }: { tries?: number; stepMs?: number } = {},
): Promise<void> {
  for (let i = 0; i < tries; i++) {
    // Two rounds: one for queued microtasks to run, one for anything they scheduled.
    await new Promise((resolve) => setTimeout(resolve, stepMs));
    if (pred()) return;
  }
  throw new Error('waitFor: condition not met within the time budget');
}
