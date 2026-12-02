/**
 * Card art registry.
 *
 * Every card is a single finished image: body, glyph, name and rule text
 * already composited by `scripts/build-card-art.mjs` from the sheets in
 * `cards/`. That is deliberate — the previous pipeline cropped the sheets into
 * hundreds of pieces and had the browser stack them with absolutely positioned
 * text, which is why numbers drifted across their plates and long rule text
 * was cut off or ran off the bottom of the card. One image per card means what
 * you see in `cards/` is what sits on the table, at every card size.
 *
 * Looked up by definition id at build time, so a missing image is a build
 * error rather than a blank rectangle in somebody's hand.
 */
type Art = string;

const url = (name: string) =>
  new URL(`../assets/card-art/${name}.webp`, import.meta.url).href;

/** Keys are `defId` values from shared/catalogue. */
export const CARD_ART: Record<string, Art> = {};

// `black` is the Shadow Pack: the same Number and Action cards on black faces.
for (const color of ['red', 'blue', 'green', 'yellow', 'black'] as const) {
  for (let n = 0; n <= 9; n++) CARD_ART[`n:${color}:${n}`] = url(`num-${color}-${n}`);
  for (const a of ['skip', 'reverse', 'draw2', 'swap', 'steal'] as const) {
    CARD_ART[`a:${color}:${a}`] = url(`act-${color}-${a}`);
  }
}

for (const id of [
  'color-prison',
  'action-lock',
  'heavy-toll',
  'open-book',
  'number-lock',
  'color-freeze',
  'dark-curse',
  'goblins-touch',
  'action-tax',
  'reverse-tax',
  'compound-tax',
  'mirror-curse',
  'the-leech',
  'wanted',
  'shield',
  'double-play',
  'color-freedom',
  'draw-guard',
  'lucky-exit',
  'anti-theft',
  'oracle',
] as const) {
  CARD_ART[`r:${id}`] = url(`rule-${id}`);
}

for (const id of [
  'rule-apocalypse',
  'total-exchange',
  'mass-draw',
  'random-fate',
  'curse-storm',
  'clean-slate',
  'hand-trim',
  'boon-theft',
  'curse-reversal',
  'reality-break',
] as const) {
  CARD_ART[`c:${id}`] = url(`chaos-${id}`);
}

/** Ids carry a copy suffix (`n:red:7:1`), so match on the stable prefix. */
export function artFor(defId: string): Art | undefined {
  const direct = CARD_ART[defId];
  if (direct) return direct;
  const parts = defId.split(':');
  for (let take = parts.length - 1; take >= 2; take--) {
    const key = parts.slice(0, take).join(':');
    if (CARD_ART[key]) return CARD_ART[key];
  }
  return undefined;
}

/**
 * The cards that carry a rule (curses, rewards, chaos) at twice the size, for
 * holding up full screen. Only fetched when one is actually opened.
 */
const largeUrl = (name: string) =>
  new URL(`../assets/card-art-large/${name}.webp`, import.meta.url).href;

export function largeArtFor(defId: string): Art | undefined {
  const [family, id] = defId.split(':');
  const prefix = family === 'r' ? 'rule' : family === 'c' ? 'chaos' : null;
  return prefix && artFor(defId) ? largeUrl(`${prefix}-${id}`) : artFor(defId);
}

/** The printed back: one image, same as every face. */
export const CARD_BACK_ART = url('back');
