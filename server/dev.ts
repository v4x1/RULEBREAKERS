/**
 * Development entry point: Vite middleware + Socket.IO on one port.
 * This keeps the preview a single origin (required by the sandbox proxy).
 */
import express from 'express';
import http from 'node:http';
import { createServer as createViteServer } from 'vite';
import { registerGameServer } from './app';

async function main() {
  const app = express();
  const server = http.createServer(app);
  const vite = await createViteServer({
    server: { middlewareMode: true, hmr: { server } },
    appType: 'spa',
  });

  registerGameServer(server, app, { vite });

  // Vite handles all remaining routes
  app.use(vite.middlewares);

  const PORT = Number(process.env.PORT ?? 5173);
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`RULEBREAKERS dev server → http://0.0.0.0:${PORT}`);
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
