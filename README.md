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

The site is a static SPA, so it can be hosted on Pages — but **Page hosting cannot run
the Socket.IO server**. A Pages deployment gives you the menu, identity screen, How to
Play, Settings and the card art; creating or joining a room needs a reachable game
server.

`.github/workflows/deploy-pages.yml` builds and publishes `dist/` on every push to
`main`. In the repository settings set **Pages → Source → GitHub Actions** (the legacy
"deploy from a branch" mode serves the raw TypeScript and renders a white screen).

`vite.config.ts` uses a relative `base` by default so the build runs from any subpath;
the workflow overrides it with `BASE_PATH=/<repo>/` for the project site. If you host
the client separately from the game server, point it at the server with `VITE_SERVER_URL`
at build time (or `globalThis.__RB_SERVER_URL` at runtime).

To play the real multiplayer game online, deploy the Node server (Railway, Render, Fly,
a VPS…) and build the client with `VITE_SERVER_URL=https://your-server`.

---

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
