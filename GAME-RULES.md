# RULEBREAKERS — rule decisions, ambiguities & configuration

The specification is detailed but leaves a handful of situations open. This file
records every decision so behaviour is intentional and adjustable rather than accidental.
Anything marked **configurable** can be changed without touching the engine's logic.

## Deck & catalogue

| Decision | Rationale | Configurable |
| --- | --- | --- |
| Number cards: one 0–9 per colour (40) plus 10 duplicates (red 3/5/7, blue 2/6/9, green 1/4, yellow 0/8) | The spec fixes 50 numbers over four colours but not which duplicates. | `shared/catalogue.ts → buildNumberCards()` |
| Action cards: 5 copies of each action spread across colours (never two colours with a 5th copy in the same colour) | Spec asks for 5 of each but only 25 total. | `buildActionCards()` |
| Classic match deck uses the 8 listed cursed rules + 7 rewards | "8 selected Curses and 7 Rewards" — the printed default. | `INITIAL_CURSES` / `INITIAL_REWARDS` |
| Action Tax, Reverse Tax, Compound Tax, Mirror Curse, The Leech, Wanted ship in the **extended** pool | The spec says the larger Curse catalogue stays available for variation; the host can pick the extended pool in the lobby. | lobby "Rule pool", `buildBaseDeck()` |
| Shadow Pack numbers are 0, 5, 7, 11, 13 (not a recolour of 0–9) | "Distinctive Black cards … not simply recoloured copies". 11 and 13 exist only in the Shadow Pack. | `SHADOW_PACK` |
| The opening card is always a Number card | An opening Action card would demand a draw/target before anyone has a turn. | `GameEngine.create()` |
| Random card generation uses the full catalogue (extended rules included) at 50/25/15/10 | Punishment and generator cards should be able to surface any content. | `randomCard()` |

## Turn flow

- **Drawing.** Drawing is optional while a playable card exists. A voluntary draw of a
  playable card lets you play *only that card*; otherwise your turn ends immediately.
  With no playable card you **draw exactly one card** and may play it if it fits; if it
  does not, the turn ends. It used to dig until a playable card appeared, which let one
  click move eleven cards from the pile to a hand — indistinguishable from a glitch, and
  it was one. Nothing recycles.
- **Empty draw pile.** No recycling. With no playable card you pass automatically. If a
  player *cannot even act* (no card, no pile) the turn passes.
- **Passing.** "End turn" is available after drawing without playing, and only then.
- **Action Tax** fires after *any* Action card is played, including a stacked Draw Two,
  and skips the player who played it.
- **Reverse Tax** fires when the cursed player plays Reverse (including the opening card
  if a Reverse ever hits the pile).
- **Skip** is applied when the turn ends, so the skipped player never receives a turn —
  its start-of-turn curses do not trigger.
- **Swap/Steal with no valid target** (everyone protected by Anti-Theft or empty hands)
  resolves harmlessly and is reported in the log rather than failing.
- **Final-card Swap/Steal** never prompts: if the play empties your hand, the optional
  exchange is skipped so the victory stands.

## Rules, curses, rewards

- **Priority.** When two rules conflict for one player, a personal rule beats a global
  rule, and the newest rule of the same scope beats an older one. Older rules stay in
  the Effect Zone (history) and return to force if the newer one is removed.
- **Colour Freeze** can be personal *or* global in the catalogue; whichever applies to the
  player is used with the priority rule above.
- **Color Freedom** bypasses Color Prison and Color Freeze (personal and global).
- **Shield** absorbs one negative Rule or Chaos effect aimed at its owner and is then
  consumed. A global curse (e.g. Color Freeze, Dark Curse) is global — it is not blocked
  by Shield. Goblin's Touch is **not** global: it is aimed at one player (or at
  yourself), so a Shield absorbs it like any other targeted curse.
- **Mirror Curse** reflects the *next* negative effect from another player back onto its
  creator exactly once (`data.usesLeft` set to 0). Reflected copies cannot re-reflect,
  so no loops are possible. Mirror Curse itself is never reflected.
- **Compound Tax.** One coin at the start of each of the victim's turns. At 3 coins the
  player pays 2 cards, the coins reset, and each later payment grows by one (2, 3, 4 …).
  The debt survives rule removal; the counter is on the rule, so removing it clears it.
- **The Leech** generates a random card for the curse creator on every individual card the
  victim draws.
- **Wanted** pays its bounty to the first opponent who causes the victim to draw, then is
  consumed (that is its "one use").
- **Heavy Toll / Compound Tax** resolve at the start of the turn, before the player acts.
- **Goblin's Touch** is aimed at one player, and that player may be you. Every coloured
  Number/Action card in the target's hand turns green, and so does every coloured card
  they draw while the curse is active. Nobody else's hand is touched. Rule/Chaos cards
  are untouched, and the tile on the central pile always shows the printed colour.
  Removing the curse restores the printed colour of the cards it touched, without
  disturbing another Goblin's Touch aimed elsewhere.
- **Draw Guard** reduces any incoming draw penalty (Draw Two penalty, Mass Draw, taxes, tolls)
  by one, never below zero.
- **Lucky Exit** is consumed on use: draw exactly one card, end the turn.
- **Oracle** consumes itself when used and returns a private copy of one opponent's hand.
- **Double Play** grants two main-pile plays per turn; Rule and Chaos cards still use one
  play slot each (only one non-main card per turn, as specified).
- **Rewards always attach to the player who plays them** (no target prompt): Shield,
  Double Play, Color Freedom, Draw Guard, Oracle, Anti-Theft and Lucky Exit protect their owner.
  Boon Theft is the only way to move a Reward to someone else.
- **Victory-blocking rules.** The catalogue contains no rule that blocks a victory, so
  `DEFAULT_VICTORY_BLOCKERS` is empty. The mechanic is implemented and **configurable**:
  add a rule id to the engine's `victoryBlockers`, or mark an `ActiveRule` with
  `data.preventsVictory = true`. A blocked player receives a card instead of finishing.

## Dark Curse / Black

- Black cards match other Black cards and match numbers or symbols across colours.
- Deactivation policy (`RuleDeactivationPolicy`, configurable):
  - `removeUndrawnShadow` — undrawn Shadow cards are removed from the draw pile (default on).
  - `convertBlackInHands` — Black cards in hands become a random standard colour keeping
    their number or symbol (11 and 13 fall back to a colour's number card) (default on).
  - `revertCentralBlack` — a Black top card returns the table to the last legal standard
    colour (default on).
- Activating Dark Curse twice does nothing extra while the first is active.

## Effect Breakdown

Triggers only when a **player-created** effect cannot complete (e.g. a forced draw with an
empty pile). It does not trigger for blocked effects, normal removals, or completed effects.
The failed rule is removed, the creator receives **1–10 random cards** (50/25/15/10
distribution, drawn independently of the pile), who does not choose them, and they never
auto-activate.

## Victory & rankings

- Finish order is recorded as players empty their hands; the match ends when one player
  remains and that player is ranked last.
- Victory is evaluated after the played card's effect resolves.
- **Stalemate rule (added, configurable).** With no discard recycle, an empty pile plus
  blocking curses can make a match unplayable ("draw pile empty / pass" forever). When
  nothing has been played for `options.stalemateRounds` full rounds *and* the pile is empty
  *and* no active player holds a playable card, the match ends and the remaining players are
  ranked by hand size (fewest first). Default `stalemateRounds = 3`; set higher or lower in
  `GameOptions`, or set it very high to effectively disable it.

## Multiplayer

- **Four seats, maximum.** The table was designed around 8, but eight hands around one
  pile means a player waits seven turns between moves and the ring has to be squeezed so
  thin the names collide. `shared/config.ts → MAX_PLAYERS = 4` is the single number the
  engine, the host and the UI read; rooms reject a fifth player and a fifth bot, and
  `GameEngine.create()` refuses to deal a larger match.
- The match screen lays seats out by table size, not by one arc formula: one opponent
  sits across the table, two face you from the top corners, three form a shallow horseshoe
  (left, centre, right) so none of them hides behind the deck. The lobby shows the same
  four chairs before the match starts.
- Server-authoritative; hands are stripped per player. Actions are validated server-side.
- Duplicate actions are rejected because state changes between requests (a card played
  twice fails the second time with "Card not in hand").
- Lobby disconnects keep a seat for 45 s (refresh-safe); in-match disconnects are taken over
  by a bot after 2 minutes so the table never stalls. Host leaves → host transfers.
- After the match ends, the host can start a **rematch** that returns the same room and seats
  to the lobby (bots are kept, everyone is ready again). Non-hosts see a disabled button.

## Interface decisions

- **A card is one printed image.** The art in `cards/` is composited by
  `scripts/build-card-art.mjs` into a single finished face per card — body, glyph, name, number,
  rule text and the CURSE / REWARD / CHAOS label all baked in. Nothing is drawn over a card in the
  browser any more, so a card reads the same at 16px as at full size and no label can slide off its
  painted rail. Rule text is measured against the panel it sits on and shrinks until it fits; a rule
  that cannot fit fails the build instead of spilling over the edge.
- No "last card" button, as requested.
- **Opponents' hands are drawn in full.** Every card in their hand is on screen, held in
  the same small arch as your own fan — no "+N" counter standing in for the rest. The
  overlap tightens as the hand grows and the whole fan scales down once it would outgrow
  the seat, so cards get smaller rather than disappear.
- **You can watch someone choose.** A player's hand reports a *gesture*: which position
  they are pointing at and whether they are hovering (reading) or holding (committed).
  Pointing never moves a card: a lift across the table reads as a play. Only a
  held card rises.
  The wire carries `{ at, of, kind }` and nothing else — no defId, no colour, no number —
  so other clients lift a plain card back and learn nothing about its face. Bots sweep
  their hand during the think pause and then hold their pick, so they are watchable too.
- Gestures never bump the game version and never decide a move; they are throttled in the
  client store so a pointer crossing a fan is one event, not dozens.
- **Bots move at a readable pace.** A bot beat is 1.6–2.5s per step, and 2.2–3.0s after
  anything that changed the table (a rule, curse, reward or chaos card). The old ~1s beat
  turned a multi-step bot turn — card, rule, curse tick, forced draw — into one motion you
  could not follow.
- **A finish wins first, and exchanges happen among everyone else.** Playing Swap Hands,
  Steal One or Total Exchange as your last card still ends the round in your favour: the
  win is settled the instant your hand is empty, *before* any rule effect runs. Only then
  does the exchange resolve — Swap has the remaining players trade hands, Steal moves a card
  from the largest remaining hand to the smallest. A player who has already gone out is never
  part of a rotation, because handing them a hand would take the win back.
- **Steal One is a choice, not a dice roll.** After naming a victim you are shown their hand
  face down and pick a card by position. You are guessing — the wire carries the number of
  cards and an index, never a face — and the owner sees the hover and the card leaving.
  The card moves between seats on everyone's screen.
- **Every card movement is directional.** A draw leaves the deck and lands in a hand; a played
  card leaves its owner's hand and lands on the pile; steals, swaps and Total Exchange send
  cards between the seats they actually moved between. Nothing is redrawn silently on top of
  a pile.
- **The deal deals.** A new match starts with empty hands that fill one card at a time, so what
  you watch is the hand being built, not a flourish over a hand that was already there.
- Notifications live in the top-left stack and never overlap the hand or the deck controls.
- Reduced motion is honoured both from the OS preference default and the settings toggle.
