import { io } from 'socket.io-client';
import { LocalHost } from './localHost';
import { PeerHost } from './peerHost';
import type { ClientGameState, GameEvent, RoomLobbyState } from '../../shared/types';

/**
 * Transport selection.
 *
 * - If a server URL is configured (`VITE_SERVER_URL` or `__RB_SERVER_URL`),
 *   the client talks to real Socket.IO: true multiplayer across devices.
 * - Otherwise, on a static host such as GitHub Pages, there is no server to
 *   reach. Rather than leaving a dead button, the game runs locally in the
 *   browser using the same engine and rules.
 */
export type Mode = 'server' | 'local';

/**
 * The slice of the socket API the app actually uses. Both socket.io-client and
 * the in-browser host satisfy it, so callers never branch on the transport.
 */
export interface SocketLike {
  emit(event: string, ...args: unknown[]): unknown;
  on(event: string, fn: (...args: never[]) => void): unknown;
  off(event: string, fn?: (...args: never[]) => void): unknown;
  connect(): unknown;
  disconnect(): unknown;
  readonly connected: boolean;
  /** Present on the cross-tab host: makes this tab authoritative for rooms. */
  becomeLeader?(): void;
}

let socket: SocketLike | null = null;
let mode: Mode = 'server';
let modeDecided = false;

function serverUrl(): string | undefined {
  const override = (globalThis as { __RB_SERVER_URL?: string }).__RB_SERVER_URL;
  if (override) return override;
  const env = (import.meta as unknown as { env?: Record<string, string> }).env;
  return env?.VITE_SERVER_URL || undefined;
}

/** True when the app is running as a static bundle with no game server. */
function prefersLocal(): boolean {
  if (serverUrl()) return false;
  // A build flag lets the Pages workflow bake in local mode deterministically.
  const env = (import.meta as unknown as { env?: Record<string, string> }).env;
  if (env?.VITE_LOCAL_MODE === '1') return true;
  // Fallback for static hosts other than GitHub Pages (Cloudflare Pages and
  // friends). Without this, a build that did not receive VITE_LOCAL_MODE
  // would try to reach a server that does not exist and time out.
  if (typeof location === 'undefined') return false;
  return /\.github\.io$/.test(location.hostname) || /\.pages\.dev$/.test(location.hostname);
}

export function getMode(): Mode {
  // Decide once, and remember it: the choice must not depend on whether the
  // socket happens to exist yet.
  if (!modeDecided) {
    mode = prefersLocal() ? 'local' : 'server';
    modeDecided = true;
  }
  return mode;
}

export function getSocket(): SocketLike {
  if (!socket) {
    if (getMode() === 'local') {
      if (typeof BroadcastChannel !== 'undefined') {
        // Tabs talk to each other, so a room code from one window works in
        // another. The tab that creates a room becomes the authority.
        // Each tab is its own client, so seats and hands stay distinct.
        const tabId = `tab-${Math.random().toString(36).slice(2, 10)}`;
        const local = new LocalHost(tabId);
        socket = new PeerHost({
          tabId,
          leaderLike: {
            emit: (e, ...a) => local.emit(e, ...a),
            emitAs: (id, e, a) => local.emitAs(id, e, a),
            setRoute: (fn) => local.setRoute(fn),
            on: (e, fn) => local.on(e, fn),
            off: (e, fn) => local.off(e, fn),
          },
        }).connect() as unknown as SocketLike;
      } else {
        socket = new LocalHost().connect() as unknown as SocketLike;
      }
    } else {
      socket = io(serverUrl(), {
        autoConnect: true,
        transports: ['websocket', 'polling'],
        reconnection: true,
        reconnectionDelay: 500,
        reconnectionDelayMax: 4000,
      }) as unknown as SocketLike;
    }
  }
  return socket;
}

export interface Ack<T = unknown> {
  /** phantom type param kept for future typed acks */
  __t?: T;
  ok: boolean;
  error?: string;
  cards?: unknown;
  room?: RoomLobbyState;
  playerId?: string;
}

export function emitAck(event: string, payload?: unknown): Promise<Ack<unknown>> {
  return new Promise((resolve) => {
    const s = getSocket();
    if (getMode() === 'local') {
      // Creating a room makes this tab the authority for the other windows.
      if (event === 'room:create') s.becomeLeader?.();
      s.emit(event, payload, (res: Ack<unknown>) => {
        const ack = (res as Ack<unknown>) ?? { ok: false, error: 'NO_RESPONSE' };
        // A join that succeeds means another tab already hosts the room.
        resolve(ack);
      });
      return;
    }
    const timer = setTimeout(() => resolve({ ok: false, error: 'TIMEOUT' }), 8000);
    s.emit(event, payload, (res: Ack<unknown>) => {
      clearTimeout(timer);
      resolve(res ?? { ok: false, error: 'NO_RESPONSE' });
    });
  });
}

export type GamePayload = { state: ClientGameState; events: GameEvent[] };
