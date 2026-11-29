import { io } from 'socket.io-client';
import { LocalHost } from './localHost';
import { createPeerHost } from './peerHost';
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
  /** Present on the cross-tab host: lets this tab answer intents locally. */
  becomeLeader?(): void;
  /** Present on the cross-tab host: is another tab of this app open here? */
  peerPresent?(timeoutMs?: number): Promise<boolean>;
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
        // One factory, shared with the tests: a transport that differs between
        // the suite and the browser is a transport nobody has tested.
        socket = createPeerHost().connect() as unknown as SocketLike;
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

/**
 * A join failed to find the room. Distinguish the two cases the player cannot
 * tell apart from the message they get:
 *  - another tab is open here, so the room belongs to a different window or the
 *    code is genuinely wrong → say the code does not exist;
 *  - no other tab is open at all, so nothing here could ever resolve the code.
 *    Blaming the letters sends the player hunting for a typo that isn't there.
 */
async function explainMissingRoom(s: SocketLike, ack: Ack<unknown>): Promise<Ack<unknown>> {
  const peer = s.peerPresent?.() ?? Promise.resolve(true);
  const present = await peer;
  if (present) return ack;
  return { ok: false, error: 'SOLO_TAB' };
}

export function emitAck(event: string, payload?: unknown): Promise<Ack<unknown>> {
  return new Promise((resolve) => {
    const s = getSocket();
    if (getMode() === 'local') {
      // Creating a room makes this tab serve it for the other windows, and
      // announce it so a join from another window is routed here.
      if (event === 'room:create') s.becomeLeader?.();
      s.emit(event, payload, async (res: Ack<unknown>) => {
        const ack = (res as Ack<unknown>) ?? { ok: false, error: 'NO_RESPONSE' };
        // The transport itself marks a created room as served by this tab, so
        // nothing here has to remember to. (It used to, and forgot.)
        if (event === 'room:join' && !ack.ok && ack.error === 'ROOM_NOT_FOUND') {
          resolve(await explainMissingRoom(s, ack));
          return;
        }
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
