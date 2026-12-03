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
const arUrl = (name: string) =>
  new URL(`../assets/card-art-ar/${name}.webp`, import.meta.url).href;

/** The Arabic faces: only the cards that carry words have one. */
const CARD_ART_AR: Record<string, Art> = {};
let artLang: 'en' | 'ar' = 'en';
export function setArtLang(lang: 'en' | 'ar') {
  artLang = lang;
}
function reg(key: string, name: string) {
  CARD_ART[key] = url(name);
  if (!name.startsWith('num-')) CARD_ART_AR[key] = arUrl(name);
}

/** Keys are `defId` values from shared/catalogue. */
export const CARD_ART: Record<string, Art> = {};

// `black` is the Shadow Pack: the same Number and Action cards on black faces.
for (const color of ['red', 'blue', 'green', 'yellow', 'black'] as const) {
  for (let n = 0; n <= 9; n++) reg(`n:${color}:${n}`, `num-${color}-${n}`);
  for (const a of ['skip', 'reverse', 'draw2', 'swap', 'steal'] as const) {
    reg(`a:${color}:${a}`, `act-${color}-${a}`);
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
  reg(`r:${id}`, `rule-${id}`);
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
  reg(`c:${id}`, `chaos-${id}`);
}

/** Ids carry a copy suffix (`n:red:7:1`), so match on the stable prefix. */
export function artFor(defId: string): Art | undefined {
  const table = artLang === 'ar' ? CARD_ART_AR : null;
  const parts = defId.split(':');
  for (let take = parts.length; take >= 2; take--) {
    const key = parts.slice(0, take).join(':');
    if (table?.[key]) return table[key];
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
const largeArUrl = (name: string) =>
  new URL(`../assets/card-art-large-ar/${name}.webp`, import.meta.url).href;

export function largeArtFor(defId: string): Art | undefined {
  const [family, id] = defId.split(':');
  const prefix = family === 'r' ? 'rule' : family === 'c' ? 'chaos' : null;
  if (!prefix || !artFor(defId)) return artFor(defId);
  return artLang === 'ar' ? largeArUrl(`${prefix}-${id}`) : largeUrl(`${prefix}-${id}`);
}

/** The printed back: one image, same as every face. */
export const CARD_BACK_ART = url('back');
