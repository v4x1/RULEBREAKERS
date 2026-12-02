/**
 * PeerJS / WebRTC transport for RULEBREAKERS.
 *
 * This is a transport, not a second game. The host's browser runs the exact
 * same `GameHost` (and therefore `GameEngine`) as the Node server; guests send
 * intents to it and receive the same per-player snapshots. No rule, deck or
 * validation logic lives here.
 *
 * Topology:
 *
 *   host browser   PeerJS id `rulebreakers-ABCDE`, owns GameHost
 *   guest browser  unique peer id, one reliable data connection to the host
 *
 * The room code and the host's peer id are deliberately the same identifier:
 * the transport reserves the peer id first, then passes that code into
 * `GameHost.roomCreate(..., code)`. If PeerJS reports `unavailable-id`, the
 * host picks another code and tries again, so a collision cannot produce two
 * different room ids.
 *
 * Wire protocol (JSON over a reliable, ordered data channel):
 *
 *   guest -> host  { v, t: 'join', reqId, code, name, avatar, session? }
 *   guest -> host  { v, t: 'intent', reqId, event, payload, playerId, token }
 *   host  -> guest { v, t: 'ack', reqId, result }
 *   host  -> guest { v, t: 'event', event, payload }
 *   host  -> guest { v, t: 'host-closing' }
 *   both          { v, t: 'ping' | 'pong', at }
 *
 * Every guest intent carries a request id. The host caches the acknowledgement
 * for that id, so an application retry cannot play a card twice.
 */
import type { PeerOptions } from 'peerjs';
import { GameHost, type Ack, type Transport } from '../../server/host';
import {
  isRoomCode,
  normalizeRoomCode,
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
} from '../../shared/config';
import type {
  AvatarRef,
  ClientGameState,
  GameEvent,
  GameOptions,
  RoomLobbyState,
} from '../../shared/types';

export type { ClientGameState, GameEvent };

export const PEER_ROOM_PREFIX = 'rulebreakers-';
export const P2P_PROTOCOL_VERSION = 1;

/** Public STUN only. TURN is supplied at runtime, never hard-coded. */
export const DEFAULT_ICE_SERVERS: RTCIceServer[] = [
  { urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] },
];

export type P2PRole = 'idle' | 'host' | 'guest';
export type P2PStatus =
  | 'idle'
  | 'connecting'
  | 'online'
  | 'recovering'
  | 'host-gone'
  | 'error';

export interface P2PStatusPayload {
  mode: 'p2p';
  role: P2PRole;
  status: P2PStatus;
  roomCode: string | null;
  detail?: string;
}

// ---------------------------------------------------------------------------
// PeerJS surface (kept structural so tests can use an in-memory fake)
// ---------------------------------------------------------------------------

export interface DataConnectionLike {
  readonly peer: string;
  readonly open: boolean;
  readonly metadata?: unknown;
  on(event: string, cb: (...args: any[]) => void): unknown;
  off?(event: string, cb: (...args: any[]) => void): unknown;
  send(data: unknown): void;
  close(): void;
}

export interface PeerLike {
  readonly id: string;
  readonly open: boolean;
  readonly destroyed: boolean;
  on(event: string, cb: (...args: any[]) => void): unknown;
  off?(event: string, cb: (...args: any[]) => void): unknown;
  connect(peerId: string, options?: Record<string, unknown>): DataConnectionLike;
  reconnect(): void;
  disconnect(): void;
  destroy(): void;
}

export type PeerFactory = (
  id: string | undefined,
  options: PeerOptions,
) => PeerLike | Promise<PeerLike>;

export interface WebRtcSocketOptions {
  /** Inject an in-memory PeerJS implementation in tests. */
  peerFactory?: PeerFactory;
  /** Override PeerServer / ICE configuration. */
  peerOptions?: PeerOptions;
  /** Deterministic room codes for collision tests. */
  randomCode?: () => string;
  /** Reconnect pacing, shortened by tests. */
  reconnectBaseMs?: number;
  reconnectMaxMs?: number;
  /** How long a guest keeps trying to recover its seat. */
  reconnectGiveUpMs?: number;
}

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------

type RuntimeConfig = {
  __RB_PEER_OPTIONS__?: Partial<PeerOptions>;
  __RB_ICE_SERVERS__?: RTCIceServer[];
};

/**
 * PeerServer and ICE settings are runtime configuration.
 *
 * The default PeerJS cloud service is used for signalling so a static deploy
 * works without a server. TURN credentials are intentionally not bundled:
 * put short-lived credentials in `window.__RB_ICE_SERVERS__` from config.js
 * (or replace this function with a fetch to your own credential endpoint).
 */
export function configuredPeerOptions(): PeerOptions {
  const runtime = globalThis as unknown as RuntimeConfig;
  const overrides = runtime.__RB_PEER_OPTIONS__ ?? {};
  const configuredIce = runtime.__RB_ICE_SERVERS__;
  const iceServers =
    Array.isArray(configuredIce) && configuredIce.length > 0
      ? configuredIce
      : DEFAULT_ICE_SERVERS;
  return {
    ...overrides,
    config: {
      ...(overrides.config ?? {}),
      iceServers,
    },
  };
}

export function peerIdForRoom(code: string): string {
  return `${PEER_ROOM_PREFIX}${normalizeRoomCode(code)}`;
}

export function roomCodeFromPeerId(peerId: string): string | null {
  const id = String(peerId ?? '');
  if (!id.startsWith(PEER_ROOM_PREFIX)) return null;
  const code = id.slice(PEER_ROOM_PREFIX.length);
  return isRoomCode(code) ? code : null;
}

function secureRandom(): number {
  const cryptoApi = globalThis.crypto;
  if (cryptoApi?.getRandomValues) {
    const buf = new Uint32Array(1);
    cryptoApi.getRandomValues(buf);
    return buf[0] / 0x1_0000_0000;
  }
  return Math.random();
}

export function randomRoomCode(random: () => number = secureRandom): string {
  let code = '';
  for (let i = 0; i < ROOM_CODE_LENGTH; i++) {
    code += ROOM_CODE_ALPHABET[Math.floor(random() * ROOM_CODE_ALPHABET.length)];
  }
  return code;
}

function randomToken(): string {
  return (
    Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2)
  ).slice(0, 16);
}

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// ---------------------------------------------------------------------------
// Error mapping — a network failure must never look like a bad room code.
// ---------------------------------------------------------------------------

export class WebRtcTransportError extends Error {
  constructor(public readonly code: string, message?: string) {
    super(message ?? code);
    this.name = 'WebRtcTransportError';
  }
}

function peerErrorType(err: unknown): string {
  if (!err || typeof err !== 'object') return '';
  return String((err as { type?: unknown }).type ?? '');
}

/** PeerJS signalling errors. */
export function mapPeerError(err: unknown): string {
  switch (peerErrorType(err)) {
    case 'unavailable-id':
      return 'PEER_ID_TAKEN';
    case 'peer-unavailable':
      return 'ROOM_NOT_FOUND';
    case 'browser-incompatible':
      return 'WEBRTC_UNSUPPORTED';
    case 'network':
    case 'server-error':
    case 'socket-error':
    case 'socket-closed':
    case 'disconnected':
      return 'SIGNALING_UNAVAILABLE';
    case 'webrtc':
      return 'CONNECTION_FAILED';
    default:
      return 'CONNECTION_FAILED';
  }
}

function errorCode(err: unknown): string {
  if (err instanceof WebRtcTransportError) return err.code;
  if (err instanceof Error && err.message) return mapPeerError(err);
  return 'CONNECTION_FAILED';
}

// ---------------------------------------------------------------------------
// Wire messages
// ---------------------------------------------------------------------------

interface JoinMessage {
  v: number;
  t: 'join';
  reqId: string;
  code: string;
  name?: string;
  avatar?: AvatarRef;
  session?: { playerId?: string; token?: string };
}

interface IntentMessage {
  v: number;
  t: 'intent';
  reqId: string;
  event: string;
  payload?: unknown;
  playerId?: string;
  token?: string;
}

type WireMessage =
  | JoinMessage
  | IntentMessage
  | { v: number; t: 'ack'; reqId: string; result: Ack }
  | { v: number; t: 'event'; event: string; payload: unknown }
  | { v: number; t: 'host-closing' }
  | { v: number; t: 'ping' | 'pong'; at: number };

interface HostConnection {
  conn: DataConnectionLike;
  clientId: string;
  authed: boolean;
  playerId?: string;
  token?: string;
  authTimer: ReturnType<typeof setTimeout> | null;
  lastSeen: number;
}

interface PendingAck {
  resolve: (ack: Ack) => void;
  timer: ReturnType<typeof setTimeout>;
}

// ---------------------------------------------------------------------------
// The socket-shaped P2P transport used by the app and by tests.
// ---------------------------------------------------------------------------

export class WebRtcSocket {
  private listeners = new Map<string, Set<(...args: any[]) => void>>();
  private peer: PeerLike | null = null;
  private peerRole: 'host' | 'guest' | null = null;
  private role: P2PRole = 'idle';
  private started = false;
  private explicitLeave = false;
  private status: P2PStatus = 'idle';

  /** Local client id for the host's own seat. */
  private readonly localId = `p2p-local-${randomToken()}`;

  private host: GameHost | null = null;
  private hostCode: string | null = null;
  private hostConnections = new Map<string, HostConnection>();

  private guestPeerId: string | null = null;
  private guestPeerPromise: Promise<PeerLike> | null = null;
  private guestConn: DataConnectionLike | null = null;
  private guestHostCode: string | null = null;
  private guestPlayerId: string | null = null;
  private guestToken: string | null = null;
  private guestName = 'Player';
  private guestAvatar: AvatarRef = { kind: 'none' };
  private hostGone = false;

  private pendingAcks = new Map<string, PendingAck>();
  private seenRequests = new Map<string, { at: number; result: Ack }>();
  private joinInFlight: Promise<Ack> | null = null;
  private createInFlight: Promise<Ack> | null = null;

  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private reconnectAttempt = 0;
  private reconnectStartedAt = 0;
  private peerGeneration = 0;
  private heartbeatTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(private readonly options: WebRtcSocketOptions = {}) {
    if (typeof window !== 'undefined') {
      // Best-effort: tell the other side the room is going away instead of
      // leaving it to time out. A bfcache navigation keeps the page (and its
      // peer) alive, so only a real unload tears the room down.
      window.addEventListener('pagehide', (event) => {
        if ((event as PageTransitionEvent).persisted) return;
        this.disconnect();
      });
    }
  }

  // -------------------------------------------------------- socket surface

  get connected(): boolean {
    if (this.role === 'host') return !!this.peer?.open;
    if (this.role === 'guest') {
      return !!this.peer?.open && (!this.guestHostCode || !!this.guestConn?.open);
    }
    return !!this.peer?.open;
  }

  get currentRole(): P2PRole {
    return this.role;
  }

  get currentRoomCode(): string | null {
    return this.hostCode ?? this.guestHostCode;
  }

  getStatus(): P2PStatusPayload {
    return {
      mode: 'p2p',
      role: this.role,
      status: this.status,
      roomCode: this.currentRoomCode,
    };
  }

  on(event: string, fn: (...args: any[]) => void): this {
    if (!this.listeners.has(event)) this.listeners.set(event, new Set());
    this.listeners.get(event)!.add(fn);
    return this;
  }

  off(event: string, fn?: (...args: any[]) => void): this {
    if (!fn) this.listeners.delete(event);
    else this.listeners.get(event)?.delete(fn);
    return this;
  }

  private emitLocal(event: string, ...args: unknown[]) {
    const set = this.listeners.get(event);
    if (!set) return;
    for (const fn of [...set]) fn(...args);
  }

  connect(): this {
    if (this.started) return this;
    this.started = true;
    this.explicitLeave = false;
    // A guest identity is cheap to hold and gives us signalling presence, so
    // joining a room is one data-channel hop rather than a cold start. If the
    // user instead creates a room first, prepareForNewRoom() invalidates this
    // attempt and its failure must not clobber the room's status line.
    const generation = this.peerGeneration;
    void this.ensureGuestPeer().catch((err) => {
      if (this.peerGeneration !== generation) return;
      const code = errorCode(err);
      this.setStatus(code === 'WEBRTC_UNSUPPORTED' ? 'error' : 'recovering', code);
    });
    return this;
  }

  emit(event: string, ...args: unknown[]): this {
    const ack =
      typeof args[args.length - 1] === 'function'
        ? (args.pop() as (r: Ack) => void)
        : undefined;
    const payload = args[0];

    switch (event) {
      case 'room:create':
        void this.createRoom((payload ?? {}) as { name?: unknown; avatar?: unknown }).then(
          (res) => ack?.(res),
        );
        return this;
      case 'room:join':
        void this.joinRoom(
          (payload ?? {}) as { code?: unknown; name?: unknown; avatar?: unknown },
        ).then((res) => ack?.(res));
        return this;
      case 'room:rejoin':
        void this.rejoinRoom(
          (payload ?? {}) as { code?: unknown; playerId?: unknown; token?: unknown },
        ).then((res) => ack?.(res));
        return this;
      case 'game:leave':
        void this.leave().then((res) => ack?.(res));
        return this;
      default:
        break;
    }

    if (this.role === 'host' && this.host) {
      const result = this.dispatchHostIntent(this.localId, event, payload);
      queueMicrotask(() => ack?.(result));
      return this;
    }
    if (this.role === 'guest') {
      void this.sendGuestIntent(event, payload).then((res) => ack?.(res));
      return this;
    }
    ack?.({ ok: false, error: 'NOT_CONNECTED' });
    return this;
  }

  disconnect(): this {
    if (this.explicitLeave) return this;
    this.explicitLeave = true;
    this.clearReconnect();
    this.clearHeartbeat();
    if (this.role === 'host') this.notifyHostClosing();
    if (this.role === 'guest' && this.guestConn?.open) {
      try {
        this.guestConn.send({
          v: P2P_PROTOCOL_VERSION,
          t: 'intent',
          reqId: this.requestId(),
          event: 'game:leave',
          payload: undefined,
          playerId: this.guestPlayerId ?? undefined,
          token: this.guestToken ?? undefined,
        } satisfies IntentMessage);
      } catch {
        /* the peer is already gone */
      }
    }
    this.teardownPeer();
    this.resetRoomState();
    this.setStatus('idle');
    this.emitLocal('disconnect', 'p2p disconnect');
    return this;
  }

  // ------------------------------------------------------------- status

  private setStatus(status: P2PStatus, detail?: string) {
    this.status = status;
    const payload: P2PStatusPayload = {
      mode: 'p2p',
      role: this.role,
      status,
      roomCode: this.currentRoomCode,
      detail,
    };
    this.emitLocal('p2p:status', payload);
  }

  private requestId(): string {
    return `${this.peer?.id ?? this.localId}:${Date.now().toString(36)}:${randomToken()}`;
  }

  // --------------------------------------------------------------- peers

  private async buildPeer(id: string | undefined): Promise<PeerLike> {
    const factory = this.options.peerFactory;
    if (factory) return factory(id, this.options.peerOptions ?? configuredPeerOptions());
    // Lazy-loaded so the PeerJS bundle is only fetched when P2P is used, and
    // so non-browser tests never evaluate a WebRTC implementation.
    const mod = await import('peerjs');
    const PeerCtor = mod.default;
    return (
      id ? new PeerCtor(id, this.options.peerOptions ?? configuredPeerOptions())
        : new PeerCtor(this.options.peerOptions ?? configuredPeerOptions())
    ) as unknown as PeerLike;
  }

  private waitPeerOpen(peer: PeerLike, timeoutMs = 12_000): Promise<PeerLike> {
    if (peer.open) return Promise.resolve(peer);
    return new Promise((resolve, reject) => {
      let settled = false;
      const finish = (err?: unknown) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        peer.off?.('open', onOpen);
        peer.off?.('error', onError);
        if (err) reject(err);
        else resolve(peer);
      };
      const onOpen = () => finish();
      const onError = (err: unknown) => finish(new WebRtcTransportError(mapPeerError(err)));
      const timer = setTimeout(
        () => finish(new WebRtcTransportError('SIGNALING_UNAVAILABLE')),
        timeoutMs,
      );
      peer.on('open', onOpen);
      peer.on('error', onError);
    });
  }

  private loadGuestPeerId(): string {
    if (this.guestPeerId) return this.guestPeerId;
    let stored: string | null = null;
    try {
      stored = window.sessionStorage.getItem('rulebreakers.p2p.peerId.v1');
    } catch {
      /* no storage */
    }
    if (stored && /^[A-Za-z0-9_-]{6,64}$/.test(stored)) {
      this.guestPeerId = stored;
      return stored;
    }
    const id = `rulebreakers-guest-${randomToken()}`;
    this.guestPeerId = id;
    try {
      window.sessionStorage.setItem('rulebreakers.p2p.peerId.v1', id);
    } catch {
      /* no storage */
    }
    return id;
  }

  private replaceGuestPeerId(): string {
    const id = `rulebreakers-guest-${randomToken()}`;
    this.guestPeerId = id;
    try {
      window.sessionStorage.setItem('rulebreakers.p2p.peerId.v1', id);
    } catch {
      /* no storage */
    }
    return id;
  }

  private ensureGuestPeer(): Promise<PeerLike> {
    if (this.role === 'host') {
      return Promise.reject(new WebRtcTransportError('NOT_CONNECTED'));
    }
    this.role = 'guest';
    if (this.peer && this.peerRole === 'guest' && this.peer.open && !this.peer.destroyed) {
      return Promise.resolve(this.peer);
    }
    if (this.guestPeerPromise) return this.guestPeerPromise;
    const run = this.openGuestPeerWithRetry().finally(() => {
      this.guestPeerPromise = null;
    });
    this.guestPeerPromise = run;
    return run;
  }

  private async openGuestPeerWithRetry(): Promise<PeerLike> {
    let lastError = 'SIGNALING_UNAVAILABLE';
    for (let attempt = 0; attempt < 4; attempt++) {
      if (this.explicitLeave) throw new WebRtcTransportError('NOT_CONNECTED');
      const generation = this.peerGeneration;
      let id = this.loadGuestPeerId();
      let peer: PeerLike | null = null;
      try {
        this.setStatus('connecting');
        peer = await this.buildPeer(id);
        if (generation !== this.peerGeneration) {
          try {
            peer.destroy();
          } catch {
            /* ignore */
          }
          throw new WebRtcTransportError('NOT_CONNECTED');
        }
        await this.waitPeerOpen(peer);
        if (generation !== this.peerGeneration) {
          try {
            peer.destroy();
          } catch {
            /* ignore */
          }
          throw new WebRtcTransportError('NOT_CONNECTED');
        }
        this.peer = peer;
        this.peerRole = 'guest';
        this.attachCommonPeerHandlers(peer, 'guest');
        this.reconnectAttempt = 0;
        this.setStatus('online');
        this.emitLocal('connect');
        return peer;
      } catch (err) {
        const code = errorCode(err);
        lastError = code;
        try {
          peer?.destroy();
        } catch {
          /* ignore */
        }
        if (this.peer === peer) {
          this.peer = null;
          this.peerRole = null;
        }
        if (code === 'PEER_ID_TAKEN') {
          // The old page/session still owns that signalling id. A fresh
          // identity can still recover the seat because the seat token, not
          // the peer id, proves ownership.
          id = this.replaceGuestPeerId();
          continue;
        }
        if (code === 'WEBRTC_UNSUPPORTED') break;
        if (code === 'SIGNALING_UNAVAILABLE' || code === 'CONNECTION_FAILED') {
          await delay(Math.min(400 * 2 ** attempt, 3000));
          continue;
        }
        break;
      }
    }
    throw new WebRtcTransportError(lastError);
  }

  private attachCommonPeerHandlers(peer: PeerLike, role: 'host' | 'guest') {
    peer.on('open', () => {
      if (this.peer !== peer) return;
      this.reconnectAttempt = 0;
      this.clearReconnect();
      if (role === 'host') {
        this.setStatus('online');
      } else if (this.guestHostCode && !this.guestConn?.open) {
        this.setStatus('recovering');
        void this.reconnectGuest();
      } else {
        this.setStatus('online');
        this.emitLocal('connect');
      }
    });
    peer.on('error', (err: unknown) => {
      if (this.peer !== peer) return;
      const code = mapPeerError(err);
      this.emitLocal('p2p:error', { code });
      if (code === 'PEER_ID_TAKEN' || code === 'ROOM_NOT_FOUND') return;
      if (code === 'WEBRTC_UNSUPPORTED') {
        this.setStatus('error', code);
        return;
      }
      // Signalling hiccups are recoverable. Existing WebRTC data channels
      // keep working while we re-register with the signalling server.
      this.schedulePeerReconnect(peer, role);
    });
    peer.on('disconnected', () => {
      if (this.peer !== peer) return;
      if (role === 'guest' && this.guestConn?.open) {
        // The data path is still alive; this is only the signalling socket.
        this.schedulePeerReconnect(peer, role);
        return;
      }
      this.setStatus('recovering', 'SIGNALING_UNAVAILABLE');
      this.schedulePeerReconnect(peer, role);
    });
    peer.on('close', () => {
      if (this.peer !== peer) return;
      if (this.explicitLeave) return;
      this.setStatus('recovering', 'SIGNALING_UNAVAILABLE');
      this.schedulePeerReconnect(peer, role);
    });
  }

  private schedulePeerReconnect(peer: PeerLike, role: 'host' | 'guest') {
    if (this.explicitLeave || this.reconnectTimer) return;
    const base = this.options.reconnectBaseMs ?? 700;
    const max = this.options.reconnectMaxMs ?? 8000;
    const wait = Math.min(base * 2 ** this.reconnectAttempt, max);
    this.reconnectAttempt = Math.min(this.reconnectAttempt + 1, 10);
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (this.explicitLeave || this.peer !== peer) return;
      void (async () => {
        try {
          if (peer.destroyed) {
            const id = role === 'host' && this.hostCode ? peerIdForRoom(this.hostCode) : this.loadGuestPeerId();
            const replacement = await this.buildPeer(id);
            if (this.peer !== peer) {
              replacement.destroy();
              return;
            }
            this.peer = replacement;
            this.peerRole = role;
            this.attachCommonPeerHandlers(replacement, role);
            await this.waitPeerOpen(replacement);
          } else {
            peer.reconnect();
          }
        } catch {
          this.schedulePeerReconnect(peer, role);
        }
      })();
    }, wait);
  }

  private clearReconnect() {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.reconnectAttempt = 0;
    this.reconnectStartedAt = 0;
  }

  private teardownPeer() {
    this.peerGeneration++;
    this.clearReconnect();
    this.clearHeartbeat();
    const peer = this.peer;
    this.peer = null;
    this.peerRole = null;
    this.guestPeerPromise = null;
    if (peer) {
      try {
        peer.destroy();
      } catch {
        /* ignore */
      }
    }
  }

  // ----------------------------------------------------------- host side

  private createRoom(payload: { name?: unknown; avatar?: unknown }): Promise<Ack> {
    if (!this.createInFlight) {
      this.createInFlight = this.doCreateRoom(payload).finally(() => {
        this.createInFlight = null;
      });
    }
    return this.createInFlight;
  }

  private async doCreateRoom(payload: { name?: unknown; avatar?: unknown }): Promise<Ack> {
    this.prepareForNewRoom();
    this.setStatus('connecting');
    const tried = new Set<string>();
    let networkRetries = 0;

    for (let attempt = 0; attempt < 12; attempt++) {
      const candidate = normalizeRoomCode(
        this.options.randomCode ? this.options.randomCode() : randomRoomCode(),
      );
      if (!isRoomCode(candidate) || tried.has(candidate)) continue;
      tried.add(candidate);

      let peer: PeerLike | null = null;
      try {
        peer = await this.buildPeer(peerIdForRoom(candidate));
        await this.waitPeerOpen(peer);
      } catch (err) {
        const code = errorCode(err);
        try {
          peer?.destroy();
        } catch {
          /* ignore */
        }
        if (code === 'PEER_ID_TAKEN') continue; // room-code collision
        if (code === 'WEBRTC_UNSUPPORTED') {
          this.setStatus('error', code);
          return { ok: false, error: code };
        }
        if (networkRetries < 2) {
          networkRetries++;
          await delay(500 * networkRetries);
          attempt--;
          continue;
        }
        this.setStatus('error', code);
        return { ok: false, error: code };
      }

      // The peer id is now reserved. Bind the room manager to that exact code
      // before any guest can learn it.
      this.role = 'host';
      this.peer = peer;
      this.peerRole = 'host';
      this.hostCode = candidate;
      this.hostConnections = new Map();
      this.host = new GameHost(this.makeHostTransport());
      this.attachCommonPeerHandlers(peer, 'host');
      peer.on('connection', (conn: DataConnectionLike) => this.onHostConnection(conn));
      this.startHeartbeat();

      const result = this.host.roomCreate(this.localId, payload, candidate);
      if (!result.ok) {
        this.resetForNewRoom();
        return result;
      }
      this.reconnectAttempt = 0;
      this.setStatus('online');
      this.emitLocal('connect');
      return result;
    }
    this.setStatus('error', 'ROOM_CODE_TAKEN');
    return { ok: false, error: 'ROOM_CODE_TAKEN' };
  }

  private makeHostTransport(): Transport {
    return {
      id: this.localId,
      emitTo: (clientId, event, payload) => {
        if (clientId === this.localId) {
          this.emitLocal(event, payload);
          return;
        }
        const target = this.hostConnections.get(clientId);
        if (!target || !target.conn.open) return;
        this.sendTo(target.conn, { v: P2P_PROTOCOL_VERSION, t: 'event', event, payload });
      },
      emitToRoom: (_roomCode, event, payload) => {
        this.emitLocal(event, payload);
        for (const target of this.hostConnections.values()) {
          // Unauthenticated sockets get nothing: the lobby is public to
          // members, but there is no reason to stream it to a stranger.
          if (!target.authed || !target.conn.open) continue;
          this.sendTo(target.conn, { v: P2P_PROTOCOL_VERSION, t: 'event', event, payload });
        }
      },
      now: () => Date.now(),
    };
  }

  private onHostConnection(conn: DataConnectionLike) {
    if (this.role !== 'host' || !this.host) {
      try {
        conn.close();
      } catch {
        /* ignore */
      }
      return;
    }
    const clientId = conn.peer;
    const previous = this.hostConnections.get(clientId);
    if (previous) {
      // Same peer identity reconnecting: replace the old socket, but do not
      // let its eventual close event tear down the new one.
      if (previous.authTimer) clearTimeout(previous.authTimer);
      try {
        previous.conn.close();
      } catch {
        /* ignore */
      }
    }
    const state: HostConnection = {
      conn,
      clientId,
      authed: false,
      authTimer: null,
      lastSeen: Date.now(),
    };
    state.authTimer = setTimeout(() => {
      if (state.authed) return;
      try {
        conn.close();
      } catch {
        /* ignore */
      }
      if (this.hostConnections.get(clientId) === state) this.hostConnections.delete(clientId);
    }, 15_000);
    this.hostConnections.set(clientId, state);

    conn.on('data', (raw: unknown) => this.onHostData(state, raw));
    conn.on('close', () => {
      if (state.authTimer) clearTimeout(state.authTimer);
      if (this.hostConnections.get(clientId) !== state) return;
      this.hostConnections.delete(clientId);
      if (state.authed) this.host?.disconnect(clientId);
    });
    conn.on('error', () => {
      // `close` follows and performs the authoritative cleanup.
    });
  }

  private onHostData(state: HostConnection, raw: unknown) {
    const msg = raw as Partial<WireMessage> | null;
    if (!msg || typeof msg !== 'object' || typeof msg.t !== 'string') return;
    state.lastSeen = Date.now();

    if (msg.t === 'ping') {
      this.sendTo(state.conn, { v: P2P_PROTOCOL_VERSION, t: 'pong', at: Date.now() });
      return;
    }
    if (msg.t === 'pong') return;

    if (msg.t === 'join') {
      const join = msg as JoinMessage;
      const reqId = String(join.reqId ?? '');
      if (!reqId) return;
      const cached = this.seenRequests.get(reqId);
      if (cached) {
        this.sendTo(state.conn, {
          v: P2P_PROTOCOL_VERSION,
          t: 'ack',
          reqId,
          result: cached.result,
        });
        return;
      }
      const code = normalizeRoomCode(join.code);
      if (!this.host || !this.hostCode || code !== this.hostCode) {
        const result: Ack = { ok: false, error: 'ROOM_NOT_FOUND' };
        this.rememberRequest(reqId, result);
        this.sendTo(state.conn, { v: P2P_PROTOCOL_VERSION, t: 'ack', reqId, result });
        return;
      }
      if (state.authed && state.playerId) {
        const room = this.host.manager.get(code);
        const result: Ack = {
          ok: true,
          room: room ? this.host.manager.lobbyState(room) : undefined,
          playerId: state.playerId,
          token: state.token,
        };
        this.sendTo(state.conn, { v: P2P_PROTOCOL_VERSION, t: 'ack', reqId, result });
        return;
      }

      let result: Ack;
      if (join.session?.playerId) {
        result = this.host.roomRejoin(state.clientId, {
          code,
          playerId: join.session.playerId,
          token: join.session.token,
        });
      } else {
        result = this.host.roomJoin(state.clientId, {
          code,
          name: join.name,
          avatar: join.avatar,
        });
      }
      this.rememberRequest(reqId, result);
      if (result.ok && result.playerId) {
        state.authed = true;
        state.playerId = result.playerId;
        state.token = result.token;
        if (state.authTimer) {
          clearTimeout(state.authTimer);
          state.authTimer = null;
        }
      }
      this.sendTo(state.conn, { v: P2P_PROTOCOL_VERSION, t: 'ack', reqId, result });
      if (result.ok) {
        // The join/rejoin broadcast above is skipped for a socket that was
        // not authenticated at the instant it was emitted. Send the current
        // lobby directly so the newcomer always sees the full room.
        const room = this.host.manager.get(code);
        if (room) {
          this.sendTo(state.conn, {
            v: P2P_PROTOCOL_VERSION,
            t: 'event',
            event: 'lobby:state',
            payload: this.host.manager.lobbyState(room),
          });
        }
      }
      return;
    }

    if (msg.t === 'intent') {
      const intent = msg as IntentMessage;
      const reqId = String(intent.reqId ?? '').slice(0, 120);
      if (!reqId) return;
      const cached = this.seenRequests.get(reqId);
      if (cached) {
        this.sendTo(state.conn, {
          v: P2P_PROTOCOL_VERSION,
          t: 'ack',
          reqId,
          result: cached.result,
        });
        return;
      }
      if (!state.authed) {
        const result: Ack = { ok: false, error: 'NOT_IN_ROOM' };
        this.sendTo(state.conn, { v: P2P_PROTOCOL_VERSION, t: 'ack', reqId, result });
        return;
      }
      const result = this.dispatchHostIntent(state.clientId, intent.event, intent.payload);
      this.rememberRequest(reqId, result);
      this.sendTo(state.conn, { v: P2P_PROTOCOL_VERSION, t: 'ack', reqId, result });
      return;
    }
  }

  /** Route one intent through the existing GameHost — the only rules path. */
  private dispatchHostIntent(clientId: string, event: string, payload: unknown): Ack {
    const host = this.host;
    if (!host) return { ok: false, error: 'NOT_IN_ROOM' };
    switch (event) {
      case 'lobby:ready':
        return host.lobbyReady(clientId, !!payload);
      case 'lobby:addBot':
        return host.lobbyAddBot(clientId);
      case 'lobby:removeBot':
        return host.lobbyRemoveBot(clientId, String(payload));
      case 'lobby:start':
        return host.lobbyStart(clientId, (payload ?? {}) as Partial<GameOptions>);
      case 'game:action':
        return host.gameAction(clientId, (payload ?? {}) as { type?: string });
      case 'game:rematch':
        return host.gameRematch(clientId);
      case 'game:leave':
        host.gameLeave(clientId);
        return { ok: true };
      case 'room:rejoin':
        return host.roomRejoin(clientId, (payload ?? {}) as never);
      default:
        return { ok: false, error: 'UNKNOWN_ACTION' };
    }
  }

  private rememberRequest(reqId: string, result: Ack) {
    this.seenRequests.set(reqId, { at: Date.now(), result });
    if (this.seenRequests.size > 1500) {
      const cutoff = Date.now() - 10 * 60_000;
      for (const [id, entry] of this.seenRequests) {
        if (entry.at < cutoff) this.seenRequests.delete(id);
      }
      // Still too large (a very long match): drop oldest insertion order.
      while (this.seenRequests.size > 1500) {
        const oldest = this.seenRequests.keys().next().value;
        if (!oldest) break;
        this.seenRequests.delete(oldest);
      }
    }
  }

  private notifyHostClosing() {
    for (const target of this.hostConnections.values()) {
      if (!target.conn.open) continue;
      this.sendTo(target.conn, { v: P2P_PROTOCOL_VERSION, t: 'host-closing' });
    }
  }

  private startHeartbeat() {
    this.clearHeartbeat();
    this.heartbeatTimer = setInterval(() => {
      const now = Date.now();
      for (const target of this.hostConnections.values()) {
        if (target.conn.open) {
          this.sendTo(target.conn, { v: P2P_PROTOCOL_VERSION, t: 'ping', at: now });
        }
      }
    }, 15_000);
    // Do not hold a Node test process open.
    (this.heartbeatTimer as { unref?: () => void }).unref?.();
  }

  private clearHeartbeat() {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }

  private sendTo(conn: DataConnectionLike, message: WireMessage) {
    try {
      conn.send(message);
    } catch {
      /* a dead channel is cleaned up by its close handler */
    }
  }

  // ---------------------------------------------------------- guest side

  private joinRoom(payload: {
    code?: unknown;
    name?: unknown;
    avatar?: unknown;
  }): Promise<Ack> {
    if (!this.joinInFlight) {
      this.joinInFlight = this.doJoinRoom(payload).finally(() => {
        this.joinInFlight = null;
      });
    }
    return this.joinInFlight;
  }

  private async doJoinRoom(payload: {
    code?: unknown;
    name?: unknown;
    avatar?: unknown;
  }): Promise<Ack> {
    const code = normalizeRoomCode(payload.code);
    if (!isRoomCode(code)) return { ok: false, error: 'INVALID_CODE' };
    if (this.role === 'host') this.prepareForNewRoom();
    if (this.guestHostCode && this.guestHostCode !== code) {
      this.guestPlayerId = null;
      this.guestToken = null;
      this.guestHostCode = null;
      this.closeGuestConnection();
    }
    this.guestName = String(payload.name ?? 'Player');
    this.guestAvatar = (payload.avatar as AvatarRef) ?? { kind: 'none' };
    this.hostGone = false;
    this.setStatus('connecting');

    let peer: PeerLike;
    try {
      peer = await this.ensureGuestPeer();
    } catch (err) {
      const code = errorCode(err);
      this.setStatus('error', code);
      return { ok: false, error: code };
    }

    const result = await this.connectToHost(peer, code, {
      code,
      name: this.guestName,
      avatar: this.guestAvatar,
    });
    if (!result.ok) {
      this.setStatus('error', result.error);
      return result;
    }
    this.setStatus('online');
    this.emitLocal('connect');
    return result;
  }

  private async rejoinRoom(payload: {
    code?: unknown;
    playerId?: unknown;
    token?: unknown;
  }): Promise<Ack> {
    const code = normalizeRoomCode(payload.code);
    if (!isRoomCode(code)) return { ok: false, error: 'INVALID_CODE' };
    const playerId = String(payload.playerId ?? '');
    const token = String(payload.token ?? '');
    if (!playerId || !token) return { ok: false, error: 'NOT_IN_ROOM' };

    if (this.role === 'host' && this.hostCode === code && this.host) {
      return this.host.roomRejoin(this.localId, { code, playerId, token });
    }
    if (this.role === 'host') this.prepareForNewRoom();
    this.guestHostCode = code;
    this.guestPlayerId = playerId;
    this.guestToken = token;
    this.hostGone = false;
    this.setStatus('recovering');

    let peer: PeerLike;
    try {
      peer = await this.ensureGuestPeer();
    } catch (err) {
      const code = errorCode(err);
      this.setStatus('error', code);
      return { ok: false, error: code };
    }
    const result = await this.connectToHost(peer, code, { code, session: { playerId, token } });
    if (!result.ok) {
      this.setStatus(result.error === 'ROOM_NOT_FOUND' ? 'host-gone' : 'error', result.error);
      return result;
    }
    this.setStatus('online');
    this.emitLocal('connect');
    return result;
  }

  private async connectToHost(
    peer: PeerLike,
    code: string,
    join: { code: string; name?: string; avatar?: AvatarRef; session?: { playerId?: string; token?: string } },
  ): Promise<Ack> {
    const target = peerIdForRoom(code);
    let lastError = 'CONNECTION_FAILED';
    for (let attempt = 0; attempt < 3; attempt++) {
      if (this.explicitLeave || this.hostGone) {
        return { ok: false, error: 'HOST_UNAVAILABLE' };
      }
      try {
        if (!peer.open || peer.destroyed) peer = await this.ensureGuestPeer();
        const conn = await this.openGuestConnection(peer, target);
        this.closeGuestConnection();
        this.guestConn = conn;
        this.attachGuestConnection(conn);
        const result = await this.requestJoin(conn, join);
        if (!result.ok) {
          this.closeGuestConnection();
          return result;
        }
        this.guestHostCode = code;
        this.guestPlayerId = result.playerId ?? this.guestPlayerId;
        this.guestToken = result.token ?? this.guestToken;
        this.reconnectAttempt = 0;
        this.reconnectStartedAt = 0;
        this.startGuestHeartbeat();
        return result;
      } catch (err) {
        lastError = errorCode(err);
        if (lastError === 'ROOM_NOT_FOUND') return { ok: false, error: lastError };
        if (lastError === 'WEBRTC_UNSUPPORTED') return { ok: false, error: lastError };
        await delay(400 * 2 ** attempt);
      }
    }
    return { ok: false, error: lastError };
  }

  private openGuestConnection(
    peer: PeerLike,
    targetPeerId: string,
  ): Promise<DataConnectionLike> {
    return new Promise((resolve, reject) => {
      let conn: DataConnectionLike | null = null;
      let settled = false;
      const finish = (err: unknown, value?: DataConnectionLike) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        peer.off?.('error', onPeerError);
        conn?.off?.('open', onOpen);
        conn?.off?.('error', onConnError);
        conn?.off?.('close', onClose);
        if (err) reject(err);
        else resolve(value!);
      };
      const onPeerError = (err: unknown) => {
        const code = mapPeerError(err);
        if (code === 'ROOM_NOT_FOUND') finish(new WebRtcTransportError('ROOM_NOT_FOUND'));
        else if (code === 'SIGNALING_UNAVAILABLE') {
          finish(new WebRtcTransportError('SIGNALING_UNAVAILABLE'));
        }
      };
      const onOpen = () => finish(null, conn!);
      const onConnError = (err: unknown) =>
        finish(new WebRtcTransportError(mapPeerError(err)));
      const onClose = () => {
        if (!settled) finish(new WebRtcTransportError('CONNECTION_FAILED'));
      };
      const timer = setTimeout(
        () => finish(new WebRtcTransportError('CONNECTION_FAILED')),
        12_000,
      );
      peer.on('error', onPeerError);
      try {
        conn = peer.connect(targetPeerId, {
          reliable: true,
          serialization: 'json',
          metadata: { protocol: P2P_PROTOCOL_VERSION },
        });
      } catch (err) {
        finish(err);
        return;
      }
      conn.on('open', onOpen);
      conn.on('error', onConnError);
      conn.on('close', onClose);
    });
  }

  private requestJoin(
    conn: DataConnectionLike,
    join: { code: string; name?: string; avatar?: AvatarRef; session?: { playerId?: string; token?: string } },
  ): Promise<Ack> {
    const reqId = this.requestId();
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        this.pendingAcks.delete(reqId);
        resolve({ ok: false, error: 'TIMEOUT' });
      }, 10_000);
      this.pendingAcks.set(reqId, { resolve, timer });
      this.sendTo(conn, {
        v: P2P_PROTOCOL_VERSION,
        t: 'join',
        reqId,
        code: join.code,
        name: join.name,
        avatar: join.avatar,
        session: join.session,
      });
    });
  }

  private attachGuestConnection(conn: DataConnectionLike) {
    conn.on('data', (raw: unknown) => this.onGuestData(raw));
    conn.on('close', () => {
      if (this.guestConn !== conn) return;
      this.guestConn = null;
      this.clearHeartbeat();
      for (const [id, pending] of this.pendingAcks) {
        clearTimeout(pending.timer);
        pending.resolve({ ok: false, error: 'CONNECTION_LOST' });
        this.pendingAcks.delete(id);
      }
      if (this.explicitLeave || this.hostGone) return;
      this.setStatus('recovering', 'CONNECTION_LOST');
      this.reconnectStartedAt = this.reconnectStartedAt || Date.now();
      void this.reconnectGuest();
    });
    conn.on('error', () => {
      /* close follows */
    });
  }

  private onGuestData(raw: unknown) {
    const msg = raw as Partial<WireMessage> | null;
    if (!msg || typeof msg !== 'object' || typeof msg.t !== 'string') return;
    switch (msg.t) {
      case 'ack': {
        const ack = msg as { reqId?: string; result?: Ack };
        const reqId = String(ack.reqId ?? '');
        const pending = this.pendingAcks.get(reqId);
        if (!pending) return;
        clearTimeout(pending.timer);
        this.pendingAcks.delete(reqId);
        pending.resolve(ack.result ?? { ok: false, error: 'NO_RESPONSE' });
        return;
      }
      case 'event': {
        const event = msg as { event?: string; payload?: unknown };
        if (event.event) this.emitLocal(event.event, event.payload);
        return;
      }
      case 'host-closing':
        this.hostGone = true;
        this.clearReconnect();
        this.setStatus('host-gone', 'HOST_CLOSED');
        this.emitLocal('p2p:host-gone', { reason: 'HOST_CLOSED' });
        return;
      case 'ping':
        if (this.guestConn?.open) {
          this.sendTo(this.guestConn, {
            v: P2P_PROTOCOL_VERSION,
            t: 'pong',
            at: Date.now(),
          });
        }
        return;
      default:
        return;
    }
  }

  private async reconnectGuest(): Promise<void> {
    if (this.explicitLeave || this.hostGone) return;
    if (this.role !== 'guest' || !this.guestHostCode) return;
    if (this.reconnectTimer) return;
    const giveUp = this.options.reconnectGiveUpMs ?? 120_000;
    if (this.reconnectStartedAt && Date.now() - this.reconnectStartedAt > giveUp) {
      this.hostGone = true;
      this.setStatus('host-gone', 'HOST_UNAVAILABLE');
      this.emitLocal('p2p:host-gone', { reason: 'HOST_UNAVAILABLE' });
      return;
    }
    const base = this.options.reconnectBaseMs ?? 700;
    const max = this.options.reconnectMaxMs ?? 8000;
    const wait = Math.min(base * 2 ** this.reconnectAttempt, max);
    this.reconnectAttempt = Math.min(this.reconnectAttempt + 1, 12);
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      void (async () => {
        if (this.explicitLeave || this.hostGone) return;
        const code = this.guestHostCode;
        const playerId = this.guestPlayerId;
        const token = this.guestToken;
        if (!code || !playerId || !token) {
          this.setStatus('host-gone', 'HOST_UNAVAILABLE');
          return;
        }
        try {
          const peer = await this.ensureGuestPeer();
          const result = await this.connectToHost(peer, code, {
            code,
            session: { playerId, token },
          });
          if (result.ok) {
            this.reconnectAttempt = 0;
            this.reconnectStartedAt = 0;
            this.setStatus('online');
            this.emitLocal('connect');
            return;
          }
          if (result.error === 'ROOM_NOT_FOUND') {
            // The host's peer id is not registered. It may be restarting its
            // signalling socket, so keep trying until the grace window ends.
            this.setStatus('recovering', 'HOST_UNAVAILABLE');
          }
        } catch {
          /* retried below */
        }
        void this.reconnectGuest();
      })();
    }, wait);
  }

  private startGuestHeartbeat() {
    this.clearHeartbeat();
    this.heartbeatTimer = setInterval(() => {
      if (this.guestConn?.open) {
        this.sendTo(this.guestConn, {
          v: P2P_PROTOCOL_VERSION,
          t: 'ping',
          at: Date.now(),
        });
      }
    }, 15_000);
    (this.heartbeatTimer as { unref?: () => void }).unref?.();
  }

  private sendGuestIntent(event: string, payload: unknown): Promise<Ack> {
    const conn = this.guestConn;
    if (!conn?.open || !this.guestPlayerId) {
      return Promise.resolve({ ok: false, error: 'NOT_IN_ROOM' });
    }
    const reqId = this.requestId();
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        this.pendingAcks.delete(reqId);
        resolve({ ok: false, error: 'TIMEOUT' });
      }, 10_000);
      this.pendingAcks.set(reqId, { resolve, timer });
      this.sendTo(conn, {
        v: P2P_PROTOCOL_VERSION,
        t: 'intent',
        reqId,
        event,
        payload,
        playerId: this.guestPlayerId ?? undefined,
        token: this.guestToken ?? undefined,
      });
    });
  }

  private closeGuestConnection() {
    const conn = this.guestConn;
    this.guestConn = null;
    this.clearHeartbeat();
    if (conn) {
      try {
        conn.close();
      } catch {
        /* ignore */
      }
    }
  }

  // -------------------------------------------------------------- leave

  private async leave(): Promise<Ack> {
    this.explicitLeave = true;
    this.clearReconnect();
    if (this.role === 'host') {
      this.notifyHostClosing();
      const result = this.host
        ? this.dispatchHostIntent(this.localId, 'game:leave', undefined)
        : { ok: true };
      this.teardownPeer();
      this.resetRoomState();
      this.setStatus('idle');
      // The socket object is reused for the next room the player creates or
      // joins; only a real page unload keeps explicitLeave set.
      this.explicitLeave = false;
      return result;
    }
    if (this.role === 'guest') {
      const conn = this.guestConn;
      if (conn?.open && this.guestPlayerId) {
        await new Promise<void>((resolve) => {
          const reqId = this.requestId();
          const done = () => {
            clearTimeout(timer);
            this.pendingAcks.delete(reqId);
            resolve();
          };
          const timer = setTimeout(done, 400);
          this.pendingAcks.set(reqId, {
            resolve: () => done(),
            timer,
          });
          this.sendTo(conn, {
            v: P2P_PROTOCOL_VERSION,
            t: 'intent',
            reqId,
            event: 'game:leave',
            payload: undefined,
            playerId: this.guestPlayerId ?? undefined,
            token: this.guestToken ?? undefined,
          });
        });
      }
      this.closeGuestConnection();
      this.resetRoomState();
      this.setStatus('idle');
      this.explicitLeave = false;
      return { ok: true };
    }
    this.explicitLeave = false;
    return { ok: true };
  }

  private prepareForNewRoom() {
    if (this.role === 'host') this.notifyHostClosing();
    this.teardownPeer();
    this.resetRoomState();
    this.explicitLeave = false;
    this.hostGone = false;
    this.role = 'idle';
  }

  private resetRoomState() {
    this.host = null;
    this.hostCode = null;
    for (const target of this.hostConnections.values()) {
      if (target.authTimer) clearTimeout(target.authTimer);
      try {
        target.conn.close();
      } catch {
        /* ignore */
      }
    }
    this.hostConnections.clear();
    this.guestConn = null;
    this.guestHostCode = null;
    this.guestPlayerId = null;
    this.guestToken = null;
    this.role = 'idle';
    this.seenRequests.clear();
    for (const pending of this.pendingAcks.values()) {
      clearTimeout(pending.timer);
      pending.resolve({ ok: false, error: 'NOT_CONNECTED' });
    }
    this.pendingAcks.clear();
  }

  private resetForNewRoom() {
    this.prepareForNewRoom();
  }
}

// ---------------------------------------------------------------------------
// Invitation links
// ---------------------------------------------------------------------------

export function buildInviteUrl(code: string, base?: string): string {
  const fallback = typeof location !== 'undefined' ? location.href : 'https://localhost/';
  const url = new URL(base ?? fallback);
  url.search = '';
  url.hash = '';
  url.searchParams.set('room', normalizeRoomCode(code));
  return url.toString();
}

export function readInviteCode(search?: string): string | null {
  try {
    const query =
      search ?? (typeof location !== 'undefined' ? location.search : '');
    const code = normalizeRoomCode(new URLSearchParams(query).get('room'));
    return isRoomCode(code) ? code : null;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Diagnostics
// ---------------------------------------------------------------------------

export interface ConnectionDiagnostic {
  webrtc: boolean;
  signaling: 'ok' | 'failed' | 'skipped';
  ice: {
    host: boolean;
    srflx: boolean;
    relay: boolean;
    candidates: string[];
  };
  error?: string;
}

/**
 * One-shot connection check used by the identity screen.
 *
 * It creates a throwaway PeerJS identity (signalling) and a throwaway
 * RTCPeerConnection (ICE), then reports which candidate types were gathered.
 * `relay` only appears when a TURN server is configured and reachable.
 */
export async function runConnectionDiagnostics(options: {
  peerFactory?: PeerFactory;
  peerOptions?: PeerOptions;
  timeoutMs?: number;
} = {}): Promise<ConnectionDiagnostic> {
  const timeoutMs = options.timeoutMs ?? 8000;
  const report: ConnectionDiagnostic = {
    webrtc: typeof RTCPeerConnection !== 'undefined',
    signaling: 'skipped',
    ice: { host: false, srflx: false, relay: false, candidates: [] },
  };

  const peerOptions = options.peerOptions ?? configuredPeerOptions();

  // ICE first: it needs no network service beyond the configured STUN/TURN.
  if (report.webrtc) {
    let pc: RTCPeerConnection | null = null;
    try {
      pc = new RTCPeerConnection({ iceServers: peerOptions.config?.iceServers });
      pc.createDataChannel('diagnostics');
      const done = new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, Math.min(timeoutMs, 6000));
        pc!.addEventListener('icecandidate', (event) => {
          const candidate = event.candidate;
          if (!candidate) {
            clearTimeout(timer);
            resolve();
            return;
          }
          const text = candidate.candidate || '';
          report.ice.candidates.push(text);
          const type = (candidate as RTCIceCandidate & { type?: string }).type
            ?? / typ (\w+)/.exec(text)?.[1]
            ?? '';
          if (type === 'host') report.ice.host = true;
          if (type === 'srflx' || type === 'prflx') report.ice.srflx = true;
          if (type === 'relay') report.ice.relay = true;
        });
      });
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      await done;
    } catch (err) {
      report.error = (err as Error).message;
    } finally {
      try {
        pc?.close();
      } catch {
        /* ignore */
      }
    }
  }

  // Signalling: a throwaway peer id must be accepted by the PeerServer.
  let peer: PeerLike | null = null;
  try {
    const factory = options.peerFactory;
    if (factory) {
      peer = await factory(`rulebreakers-diag-${randomToken()}`, peerOptions);
    } else {
      const mod = await import('peerjs');
      const PeerCtor = mod.default;
      peer = new PeerCtor(
        `rulebreakers-diag-${randomToken()}`,
        peerOptions,
      ) as unknown as PeerLike;
    }
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new WebRtcTransportError('SIGNALING_UNAVAILABLE')),
        timeoutMs,
      );
      peer!.on('open', () => {
        clearTimeout(timer);
        resolve();
      });
      peer!.on('error', (err: unknown) => {
        clearTimeout(timer);
        reject(new WebRtcTransportError(mapPeerError(err)));
      });
    });
    report.signaling = 'ok';
  } catch (err) {
    report.signaling = 'failed';
    report.error = errorCode(err);
  } finally {
    try {
      peer?.destroy();
    } catch {
      /* ignore */
    }
  }
  return report;
}

/** Construct the P2P transport. Tests pass a fake PeerJS factory. */
export function createWebRtcSocket(options: WebRtcSocketOptions = {}): WebRtcSocket {
  return new WebRtcSocket(options);
}

export type { RoomLobbyState };