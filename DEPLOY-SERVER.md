# Real multiplayer across devices

The Pages site is **static** — no Node process, no Socket.IO server. Since the
P2P transport landed, a static deploy plays across devices without a server:
the player who creates the room hosts the match inside their own browser over
WebRTC, and everyone else joins with the five-letter code (or an invite link).
Read **Option A: P2P (no server)** first — it is the default on Pages.

For reliability, fairness enforcement and surviving a host that closes their
tab, deploy the Node server — **Option B: a game server**. There are two pieces:

1. **A game server** — `server/prod.ts`, a small Node process that owns rooms and
   runs the authoritative engine (`npm start`).
2. **A static build pointed at it** — the client reads the server URL from
   `public/config.js` (`window.__RB_SERVER_URL`).

## Option A: P2P (no server)

Nothing to deploy. On GitHub Pages / Cloudflare Pages the app defaults to p2p
mode; the identity screen shows "Online (P2P)".

1. One player creates a room and stays on the lobby screen.
2. Friends open the site, tap **Join with code**, type the code — or the host
   taps **Copy invite link** / **Share** on the lobby and sends the link
   (`https://your-site/?room=ABCDE`); opening it pre-fills the code.
3. Everyone readying up lets the host start the match.

What you should know before relying on it:

- **The host's browser is the server.** Closing the host's tab ends the room
  for everyone. Guests get a clear "host left" state — not a hang.
- **P2P rides on the two networks**, not on our servers. Most home/office
  networks connect directly (public STUN is built in). Strict NATs, some
  corporate firewalls and some mobile carriers only connect via a TURN relay —
  no free relay is bundled (and none should be; TURN costs money and leaks
  control). Supply your own, short-lived, via `window.__RB_ICE_SERVERS__`:

  ```js
  window.__RB_ICE_SERVERS__ = [
    { urls: ['stun:stun.l.google.com:19302'] },
    {
      urls: ['turn:turn.example.com:3478?transport=udp', 'turns:turn.example.com:5349'],
      username: 'short-lived-username',
      credential: 'short-lived-credential',
    },
  ];
  ```

  Mint these from your own credential endpoint (coturn, Twilio, Cloudflare
  Calls TURN, metered.ca — any provider). Never commit long-lived TURN
  credentials; the app only reads them from runtime config.
- **The signalling is the public PeerJS cloud**, used for introducing the two
  browsers — it relays the handshake, never the game. Self-host a PeerJS
  server and set `window.__RB_PEER_OPTIONS__` if that matters to you.
- The host's browser enforces the rules. Friends cheating requires a modified
  client on the host's machine; fine for a living room, wrong for prizes.
- The identity screen has a **Connection check** button that reports WebRTC
  support, signalling reachability and whether srflx/TURN candidates can be
  gathered on the current network — run it first when two devices cannot see
  each other.
- A **configured server is never silently ignored**: if `__RB_SERVER_URL` is
  set and the server is down, the app says so instead of falling back to p2p.

### Verifying P2P yourself (two real devices)

The fake-network test suite (`npm test`, `tests/p2p-transport.test.ts`)
proves the protocol end-to-end — rooms, joins, private hands, reconnects, seat
restoration — but it runs against an in-memory PeerJS fake. It proves nothing
about real NAT traversal or browser quirks. Before relying on P2P, do this:

1. Put both devices on the **same Wi-Fi** (not the same browser profile).
   Device A: create a room. Device B: join with the code from the lobby.
2. Confirm both see each other in the lobby, start the match, and a play in A
   changes the discard pile in B.
3. Switch device B to **mobile data** (airplane mode for Wi-Fi) and repeat —
   this is the case that needs STUN/TURN to cooperate.
4. Close A's tab mid-match; B must show the "host left" state within seconds,
   not hang.
5. Reload B mid-match; B must come back to the same seat with the same cards.

If step 3 fails while step 2 works, the networks cannot reach each other
directly — you need a TURN relay (`__RB_ICE_SERVERS__` above) or Option B.

## Option B: a game server

### B1. Deploy the server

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

### B2. Point the static site at it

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
| No server configured (P2P) | identity screen shows "Online (P2P)"; a failed join blames the network or the code, never a missing server |
| P2P signalling/NAT failure | "Cannot reach the host over the network" — never reported as a wrong room code |
| Server configured but unreachable | **"Cannot reach the game server… that is a server problem, not a wrong room code."** — never blamed on the code |
| Server reachable, code wrong | "No room with that code." |
| Server reachable, room gone | "That room is no longer available. Ask the host for a new code." |

The last two are the only cases where the code itself is the problem.

## Verifying Option B yourself

Two browser windows, one in a private/incognito profile, both on the deployed
URL: create a room in one, join with the code in the other. Both should see each
other's names in the lobby, and a play in one window must change the discard pile
in the other. `npm start` locally reproduces it with no deployment at all
(`http://localhost:3000`, two different browser profiles) — and
`curl -s http://localhost:3000/api/health` should answer
`{"ok":true,"rooms":0,"mode":"server"}`. For P2P verification, see the
two-device checklist under Option A.
