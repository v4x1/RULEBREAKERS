# RULEBREAKERS

A complete, playable, server-authoritative multiplayer card game for the browser.
2–8 players, UNO-style core, persistent curses, rewards, chaos cards and a fifth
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

`wrangler.toml` configures the build, so no dashboard settings are required:

```toml
[build]
command = "npm run build:pages"

[build.environment]
VITE_LOCAL_MODE = "1"
NODE_VERSION = "22"
```

Cloudflare reads this file during a Pages build. With no `[build]` command it
prints *"No build command specified. Skipping build step."* and then fails with
*"Output directory dist not found"* — the build never ran. A comment is not
configuration.

Node 22 matters: several dependencies in the lockfile declare `>=22`, and
Cloudflare's default image is older, so `npm ci` can fail before the build
starts.

Publishing the repository root instead of `dist` serves the raw source tree, so
the browser requests `/src/main.tsx` and cannot run it — a blank page. The
`index.html` boot guard names that failure when it happens, and
`scripts/check-dist.mjs` (run by `build:pages`) fails the deploy instead of
shipping it. `public/_redirects` gives the SPA fallback and
`public/_headers` caches hashed assets immutably, so a Cloudflare deploy needs no
extra configuration. Set `VITE_LOCAL_MODE=1` for browser-hosted play, or
`VITE_SERVER_URL` to use a real game server.

### Two modes, one game

A static host cannot run a Node process, so there is no Socket.IO server on Pages.
Instead of disabling the game, the client picks a transport at startup
(`src/lib/socket.ts`):

| Mode | When | What you get |
| --- | --- | --- |
| **server** | `VITE_SERVER_URL` (or `__RB_SERVER_URL`) is set | Real multiplayer across devices, 2–8 humans, bots allowed |
| **local** | No server URL, and `VITE_LOCAL_MODE=1` or the Pages hostname | The **same** engine running in the browser: matches against bots, plus real play between tabs/windows on the same device |

Both modes drive the identical code in `server/host.ts` — every room and game
intent lives there, and `server/app.ts` / `src/lib/localHost.ts` are only
transports. The rules, deck, curses and Shadow Pack are not reimplemented or
simplified for the static build; only the delivery changes.

In local mode, tabs find each other over a `BroadcastChannel`: the tab that
creates a room becomes the authority and hosts for the others, so a room code
works in another window on the same device. Each tab keeps its own seat and
receives only its own hand. This is same-device play — it is not a substitute
for a deployed server.

If the tab that created a room is closed or reloaded, the other tabs do not lose
the game: each keeps a mirror of the authoritative tables while it is alive, and
the first tab to notice the authority is gone adopts them and carries on.

The identity screen states which mode is active rather than failing with a
connection error. To use a real server from Pages, deploy the Node server
(`npm start`) somewhere and build with `VITE_SERVER_URL=https://your-server`.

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
- Dark Curse injects the 10-card Shadow Pack and a real fifth colour.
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
- Illustrated cards: generated card plates and emblems live in `public/card-art/`; `scripts/build-card-art.mjs` crops/recolours the raw renders in `card-art-src/`.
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
  lib/           store (socket wiring), audio, settings
tests/           engine unit tests, protocol integration tests, UI and e2e flows
```

The client never decides what is legal. Every action is validated in `GameEngine`,
and each player receives a snapshot where only their own hand is populated
(`hand` is stripped for everyone else; `revealed` is only filled by Open Book).

## Game-rule decisions & ambiguities

See **[GAME-RULES.md](GAME-RULES.md)** for every place the specification was
ambiguous and how it is resolved, plus which values are configurable.
