import type express from 'express';
import type http from 'node:http';
import { Server, type Socket } from 'socket.io';
import { GameHost, type Transport } from './host';

/**
 * Socket.IO transport for the shared game host.
 *
 * All room/game logic lives in `./host.ts` so that the browser-hosted variant
 * used on static hosting runs exactly the same rules. This file only moves
 * messages.
 */

const socketsById = new Map<string, Socket>();
const socketIdByClient = new Map<string, string>();

const transport: Transport = {
  get id() {
    return 'server';
  },
  emitTo(clientId: string, event: string, payload: unknown) {
    socketsById.get(clientId)?.emit(event, payload);
  },
  emitToRoom(roomCode: string, event: string, payload: unknown) {
    io.to(roomCode).emit(event, payload);
  },
  now: () => Date.now(),
};

const host = new GameHost(transport);
let io: Server;

function registerGameServer(
  server: http.Server,
  app: express.Express,
  _opts: { vite?: unknown } = {},
) {
  io = new Server(server, {
    cors: { origin: true, credentials: true },
    maxHttpBufferSize: 5e6,
  });

  io.on('connection', (socket: Socket) => {
    const clientId = socket.id;
    socketsById.set(clientId, socket);
    socketIdByClient.set(clientId, clientId);
    host.connect(clientId);

    /**
     * Acknowledge, then broadcast.
     *
     * The host queues its broadcasts before the ack fires; deferring the ack by
     * one tick means the client has already received `lobby:state` when it
     * resolves, which keeps client-side ordering predictable.
     */
    const reply = (ack: ((r: unknown) => void) | undefined, result: unknown) => {
      const send = () => ack?.(result);
      if (typeof ack === 'function') setTimeout(send, 0);
    };

    type Handler = (payload: never, ack?: (r: unknown) => void) => unknown;
    const on = (event: string, fn: Handler) => {
      socket.on(event, (...args: unknown[]) => {
        const ack = typeof args[args.length - 1] === 'function'
          ? (args[args.length - 1] as (r: unknown) => void)
          : undefined;
        const payload = args.length > 1 || typeof args[0] !== 'function' ? args[0] : undefined;
        try {
          reply(ack, fn(payload as never, ack));
        } catch (e) {
          reply(ack, { ok: false, error: (e as Error).message });
        }
      });
    };

    on('room:create', (payload) => {
      const res = host.roomCreate(clientId, payload ?? ({} as never));
      if (res.ok) socket.join(String((res as { room?: { code?: string } }).room?.code ?? ''));
      return res;
    });

    on('room:join', (payload) => {
      const res = host.roomJoin(clientId, payload ?? ({} as never));
      if (res.ok) socket.join(String((res as { room?: { code?: string } }).room?.code ?? ''));
      return res;
    });

    on('room:rejoin', (payload) => {
      const res = host.roomRejoin(clientId, payload ?? ({} as never));
      if (res.ok) socket.join(String((res as { room?: { code?: string } }).room?.code ?? ''));
      return res;
    });

    on('lobby:ready', (ready) => host.lobbyReady(clientId, !!ready));
    on('lobby:addBot', () => host.lobbyAddBot(clientId));
    on('lobby:removeBot', (playerId) => host.lobbyRemoveBot(clientId, String(playerId)));
    on('lobby:start', (options) => host.lobbyStart(clientId, options ?? {}));
    on('game:action', (payload) => host.gameAction(clientId, (payload ?? {}) as never));
    on('game:rematch', () => host.gameRematch(clientId));

    socket.on('game:leave', () => {
      const code = (socket.rooms as Set<string>).size > 1 ? [...(socket.rooms as Set<string>)][1] : '';
      host.gameLeave(clientId);
      if (code) socket.leave(code);
    });

    socket.on('disconnect', () => {
      host.disconnect(clientId);
      socketsById.delete(clientId);
      socketIdByClient.delete(clientId);
    });
  });

  app.get('/api/health', (_req, res) =>
    res.json({ ok: true, rooms: host.manager.rooms.size, mode: 'server' }),
  );
  app.get('/api/rooms/:code', (req, res) => {
    const room = host.manager.get(req.params.code);
    if (!room) return res.status(404).json({ ok: false, error: 'ROOM_NOT_FOUND' });
    res.json({ ok: true, room: host.manager.lobbyState(room) });
  });

  setInterval(() => host.reap(), 1000 * 60 * 15).unref();
  return io;
}

export { registerGameServer };
