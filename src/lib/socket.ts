import { io, type Socket } from 'socket.io-client';
import type { ClientGameState, GameEvent, RoomLobbyState } from '../../shared/types';

let socket: Socket | null = null;

/**
 * Same-origin by default (the dev and production servers both serve the client).
 * Tests and unusual deployments can override the target explicitly.
 */
function serverUrl(): string | undefined {
  const override = (globalThis as { __RB_SERVER_URL?: string }).__RB_SERVER_URL;
  if (override) return override;
  const env = (import.meta as unknown as { env?: Record<string, string> }).env;
  return env?.VITE_SERVER_URL || undefined;
}

export function getSocket(): Socket {
  if (!socket) {
    socket = io(serverUrl(), {
      autoConnect: true,
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionDelay: 500,
      reconnectionDelayMax: 4000,
    });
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
    const timer = setTimeout(() => resolve({ ok: false, error: 'TIMEOUT' }), 8000);
    s.emit(event, payload, (res: Ack<unknown>) => {
      clearTimeout(timer);
      resolve(res ?? { ok: false, error: 'NO_RESPONSE' });
    });
  });
}

export type GamePayload = { state: ClientGameState; events: GameEvent[] };
