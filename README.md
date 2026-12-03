# RULEBREAKERS

A complete, playable, server-authoritative multiplayer card game for the browser.
2–4 players, UNO-style core, persistent curses, rewards, chaos cards and a fifth
colour that does not exist until someone dares to summon it.

![logo](public/logo.png)

---

## Quick start

```bash
npm install
npm run dev        # → http://localhost:5173  (Vite + Socket.IO on one port)
```

Open the URL in two different browsers (or two devices on the same network) to play
against a real opponent. The host can also add bots, so a single browser is enough
to try the whole game.

```bash
npm run build      # type-check + production bundle
npm start          # serve dist/ + Socket.IO on :3000
npm test           # engine, protocol, UI, audio and end-to-end tests
```

---

## Deploying to GitHub Pages

`.github/workflows/deploy-pages.yml` builds and publishes `dist/` on every push to
`main`. In the repository settings set **Pages → Source → GitHub Actions** — the legacy
"deploy from a branch" mode serves the raw repository, so the browser receives
`/src/main.tsx` as uncompiled TypeScript and the page stays blank.

`vite.config.ts` uses a relative `base` by default so the build runs from any subpath;
the workflow overrides it with `BASE_PATH=/<repo>/` for the project site.

### Cloudflare Pages

Two values must be set in the Pages project (dashboard → Settings → Build), and
they are **not** configurable from `wrangler.toml`:

| Setting | Value |
| --- | --- |
| Framework preset | None |
| Build command | `npm run build:pages` |
| Build output directory | `dist` |
| Node version | 22 (variable `NODE_VERSION` = `22`) |

`pages_build_output_dir` in `wrangler.toml` can pre-fill the output directory,
but **the build command cannot come from any file** — Pages reads it only from
the dashboard. Left blank, the build produces nothing and the deploy fails with
*"Output directory dist not found"*.

`wrangler.toml` deliberately contains **no `[build]` section**. Cloudflare Pages
rejects the entire file if one is present:

```
ERROR Configuration file for Pages projects does not support "build"
```

so the file only names the project, pins `compatibility_date`, sets
`pages_build_output_dir` and declares `[vars]`.

`build:pages` runs `vite build` with `VITE_LOCAL_MODE=1` (static hosting has no
game server, so the engine runs in the browser) followed by
`scripts/check-dist.mjs`, which fails the deploy if the output is not a real
build — the white-screen condition.

### Three modes, one game

A static host cannot run a Node process, so Pages has no Socket.IO server.
Instead of disabling the game, the client picks a transport at startup
(`src/lib/socket.ts`):

| Mode | When | What you get |
| --- | --- | --- |
| **server** | `VITE_SERVER_URL` (or `__RB_SERVER_URL`) is set | Real multiplayer across devices, 2–4 humans, bots allowed, server-authoritative |
| **p2p** | No server URL, and a static host (Pages hostname, or `VITE_LOCAL_MODE=1`) | Peer-to-peer between devices over WebRTC: the player who creates the room hosts the match in their own browser, friends join from anywhere with the five-letter code — no server of ours involved |
| **local** | Chosen in the app, or `window.__RB_TRANSPORT__ = 'local'` | The **same** engine running in the browser: matches against bots, plus real play between tabs/windows on the same device over a `BroadcastChannel` |

All three modes drive the identical code in `server/host.ts` — every room and game
intent lives there, and `server/app.ts` / `src/lib/localHost.ts` /
`src/lib/webrtcHost.ts` are only transports. The rules, deck, curses and Shadow
Pack are not reimplemented or simplified for static builds; only the delivery
changes.

In p2p mode the creating browser is the authority: it runs `GameHost`, owns the
room (`rulebreakers-ABCDE` as its signalling id) and every other player joins
with the code or a shareable invite link (`?room=ABCDE`, with *Copy Code*,
*Copy invite link* and Web Share on the lobby). Hands are per-player — a guest
receives only their own cards. When a guest's data channel drops, the guest
reconnects automatically with the same identity and the same seat; after a 45 s
lobby / 2 min in-game grace the seat is taken over by a bot, exactly as in
server mode.

P2P has real limits (design intent, not bugs):

- **The host is the room.** If the host's tab is closed or the device goes
  offline, the room ends for everyone — guests see a clear "host left / host
  unreachable" state, never a silent hang. P2P does not survive a permanently
  shut-down host.
- **Connectivity depends on the networks involved.** STUN (public servers,
  built in) is enough on most home/office networks; strict NATs, corporate
  firewalls and some mobile carriers need a TURN relay. No TURN credentials are
  bundled — supply your own at runtime via `window.__RB_ICE_SERVERS__` (see
  `public/config.js`), ideally short-lived ones minted by your own credential
  endpoint.
- **Signalling uses the public PeerJS cloud** to introduce the two browsers.
  It carries only the handshake, not game data. Self-host a PeerJS server and
  set `window.__RB_PEER_OPTIONS__` if you want to avoid it.
- There is no server to enforce fairness beyond the host's browser; a
  determined host can cheat. Fine for friends, wrong for stakes.

In local mode, tabs find each other over a `BroadcastChannel`: the tab that
creates a room becomes the authority and hosts for the others, so a room code
works in another window on the same device. Each tab keeps its own seat and
receives only its own hand.

If the tab that created a room is closed or reloaded, the other tabs do not lose
the game: each keeps a mirror of the authoritative tables while it is alive, and
the first tab to notice the authority is gone adopts them and carries on.

A configured server that is down is **never** silently downgraded to p2p — the
app reports a server problem instead. The identity screen states which mode is
active rather than failing with a connection error, and includes a one-click
connection check (WebRTC support, signalling, host/srflx/TURN candidates). To
use a real server from Pages, deploy the Node server (`npm start`) somewhere and
set `window.__RB_SERVER_URL` in the deployed `config.js` — no rebuild needed.

## What is implemented

### Identity & lobby
- Nickname, 12 original cartoon avatars, custom avatar upload (validated, resized to 192 px).
- 5-character room codes, create/join, host indicator, readiness gating, leave.
- Host options: starting hand size and rule pool (classic / extended).
- Bots for solo testing, seat state kept across refreshes (rejoin by session),
  host transfer when the host leaves, disconnected players auto-taken over by a bot.

### Table
- Hand-drawn SVG tabletop: thick rim, stitched felt, perspective, gold studs, engraved title.
- **Area A** — draw pile (with count) and discard pile with flying/flipping card animations.
- **Area B** — the Effect Zone, separate from the main pile, listing every active
  Curse/Reward with its targets, colour locks and Compound Tax debt.
- Opponents seated around a horseshoe with avatar, name, hand count, curse badges and
  turn glow; your own hand at the bottom with fan rotation, lift and hover states.

### Rules engine (server-authoritative)
- 100-card base deck: 50 numbers, 25 actions, 15 rules, 10 chaos — data-driven catalogue.
- Matching by colour, number or action symbol; action cards, Draw Two stacking,
  Swap Hands, Steal One, Skip, Reverse.
- Optional vs mandatory drawing, no discard recycle, empty-pile passing.
- 14 curses + 7 rewards, personal-vs-global priority, newest-wins-with-history.
- Goblin's Touch tints every coloured card GREEN while preserving printed colour.
- Dark Curse injects the Shadow Pack (black 0–9 and Actions) and a real fifth colour.
- 10 chaos cards, mirror reflection with a single reflect, Leech, Wanted bounties,
  Compound Tax escalating payments.
- Effect Breakdown with the 1–10 card creator punishment.
- Placement ranking (1st … last), victory checks after effect resolution, host rematch.

### Presentation
- Original vector card art for every category, gummy gradients, glossy sheen, thick outlines.
- The supplied logo, animated with a playful sway, tilt and occasional shake
  (respects `prefers-reduced-motion` and the in-game reduced-motion setting).
- Slide-in event notifications, shatter FX for Effect Breakdown, dimensional wash for
  Dark Curse, green wave for Goblin's Touch.
- Synthesised WebAudio cartoon SFX (no background music), with an on/off toggle and volume.
- Illustrated cards: the artwork lives in `cards/` — one sheet per family (`shared/*-face.png`, the two
  text-rail overlays, `action-nameplate.png`, `card-back.png`) plus a glyph for every number, action,
  curse, reward and chaos card. `node scripts/build-card-art.mjs` bakes those into one finished face per
  card in `src/assets/card-art/*.webp` — glyph, name and rule text already typeset. Re-run it after
  changing anything in `cards/`; the app only ever imports the baked output.
- Smooth gradient backgrounds with faint radiating lines — no scenery.
- Player portraits are the player's own uploaded picture (no built-in avatar gallery).
- Full How to Play (11 illustrated sections) and Settings.

---

## Architecture

```
shared/          types + card catalogue (single source of truth for client & server)
server/
  engine.ts      the game engine: all rules, validation and effect resolution
  rooms.ts       room lifecycle, readiness, host transfer
  app.ts         Socket.IO protocol, private per-player snapshots, bot driver
  dev.ts/prod.ts entry points
src/             React + TypeScript client
  components/    card art, glyphs, table SVG, avatars, UI primitives
  screens/       menu, play, identity, lobby, game, results, how-to, settings
  lib/           store (transport wiring), socket (mode pick), webrtcHost (p2p), localHost, audio, settings
tests/           engine unit tests, protocol integration tests, UI and e2e flows,
                 p2p-transport.test.ts (end-to-end over an in-memory PeerJS fake)
```

The client never decides what is legal. Every action is validated in `GameEngine`,
and each player receives a snapshot where only their own hand is populated
(`hand` is stripped for everyone else; `revealed` is only filled by Open Book).

## Game-rule decisions & ambiguities

See **[GAME-RULES.md](GAME-RULES.md)** for every place the specification was
ambiguous and how it is resolved, plus which values are configurable.
