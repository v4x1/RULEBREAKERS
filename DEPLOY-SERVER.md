# Real multiplayer across devices

The Pages site is **static**. A static site cannot run a Node
process, so there is no socket server on it. In that mode the app runs the real
engine inside your browser and a room code only resolves between **tabs of the
same browser**. That is why a code from a friend in another country is refused:
their room is real, but nothing in your browser can reach it.

Cross-device play needs a game server. There are two pieces:

1. **A game server** — `server/prod.ts`, a small Node process that owns rooms and
   runs the authoritative engine (`npm start`).
2. **A static build pointed at it** — the client reads the server URL from
   `public/config.js` (`window.__RB_SERVER_URL`).

## 1. Deploy the server

The repo is ready for any Node host (Render, Railway, Fly.io, a VPS…). It listens
on `PORT` and serves both `dist/` and Socket.IO on that one port, so there is no
CORS or second-origin problem.

```bash
npm ci
npm run build     # builds dist/ and type-checks the server
npm start         # NODE_ENV=production, listens on :3000 (or $PORT)
```

### Render (free tier, no card) — the two-click path

`render.yaml` in the repository describes the whole service, so:

- Render dashboard → **New** → **Blueprint** → pick this repository → **Deploy**.
- Then open the service and copy its URL, e.g.
  `https://rulebreakers.onrender.com`.

Nothing to configure: the blueprint sets `npm ci && npm run build`, `npm start`,
Node 22, and health-checks `/api/health` — an endpoint that returns
`{"ok":true,"mode":"server"}`, which is the proof the *server* transport is live
(as opposed to the browser one).

If you prefer a blank Web Service instead, the same three values work:

| Field | Value |
| --- | --- |
| Build command | `npm ci && npm run build` |
| Start command | `npm start` |
| Health check path | `/api/health` |

The free tier sleeps after inactivity: the first page load can take ~30 s to
wake it. That is covered — see *What the app says* below.

### Railway / Fly / VPS

Any host that runs `npm start` and exposes `PORT` works. Do **not** serve the
site from a CDN in front of Socket.IO unless it forwards WebSocket upgrades.

Check it is alive — this is the single most useful URL to open when something
is wrong:

```bash
curl -s https://YOUR-SERVER/api/health
# {"ok":true,"rooms":0,"mode":"server"}
```

If that does not answer, nothing else can work: the client will say *"Cannot
reach the game server… a server problem, not a wrong room code."*

Note: `npm start` serves the built client **and** Socket.IO on the same port, so
you can play directly at `https://YOUR-SERVER/` — two different devices, no
second deployment. Pointing the Pages site at it (step 2) is only needed if you
want the nicer URL.

## 2. Point the static site at it

Edit `public/config.js` **in the deployed site** (Cloudflare Pages → your
project → the deployed `config.js`), or in the repo before building:

```js
window.__RB_SERVER_URL = 'https://rulebreakers-server.onrender.com';
```

Rebuild only if you changed the file in the repo (`npm run build:pages` copies
`public/` into `dist/`). Changing it on the host is enough on the next page load
— no rebuild.

You can also bake it in at build time with `VITE_SERVER_URL`; a non-empty
`window.__RB_SERVER_URL` wins over it.

## What the app says now

| Situation | Message |
| --- | --- |
| No server configured (codes are same-browser only) | says so on the identity screen, names this site, and says a friend's code cannot be joined from here |
| Server configured but unreachable | **"Cannot reach the game server… that is a server problem, not a wrong room code."** — never blamed on the code |
| Server reachable, code wrong | "No room with that code." |
| Server reachable, room gone | "That room is no longer available. Ask the host for a new code." |

The last two are the only cases where the code itself is the problem.

## Verifying it yourself

Two browser windows, one in a private/incognito profile, both on the deployed
URL: create a room in one, join with the code in the other. Both should see each
other's names in the lobby, and a play in one window must change the discard pile
in the other. `npm start` locally reproduces it with no deployment at all
(`http://localhost:3000`, two different browser profiles).
