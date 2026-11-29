/**
 * Card art registry.
 *
 * Every card in the game has an illustrated face. They are looked up by
 * definition id at build time, which means a missing image is a missing import
 * — a build error, not a silently blank card at the table.
 *
 * Number and action cards are per colour (red 7, blue skip, …). Rule and chaos
 * cards are unique per effect.
 */
import type { ActionKind, Color, ChaosId, RuleId } from '../../shared/types';

type Art = string;

const url = (name: string) =>
  new URL(`../assets/card-art/${name}.webp`, import.meta.url).href;

const number = (c: Color, n: number): Art => url(`num-${c}-${n}`);
const action = (c: Color, a: ActionKind): Art => url(`act-${c}-${a}`);
const rule = (id: RuleId): Art => url(`rule-${id}`);
const chaos = (id: ChaosId): Art => url(`chaos-${id}`);

/** Keys are `defId` values from shared/catalogue. */
export const CARD_ART: Record<string, Art> = {};

for (const color of ['red', 'blue', 'green', 'yellow'] as const) {
  for (let n = 0; n <= 9; n++) CARD_ART[`n:${color}:${n}`] = number(color, n);
  for (const a of ['skip', 'reverse', 'draw2', 'swap', 'steal'] as const) {
    CARD_ART[`a:${color}:${a}`] = action(color, a);
  }
}

for (const id of [
  'color-prison',
  'action-lock',
  'heavy-toll',
  'open-book',
  'number-lock',
  'color-freeze',
  'action-tax',
  'reverse-tax',
  'dark-curse',
  'compound-tax',
  'mirror-curse',
  'the-leech',
  'wanted',
  'goblins-touch',
  'shield',
  'double-play',
  'color-freedom',
  'draw-guard',
  'oracle',
  'anti-theft',
  'lucky-exit',
] as const) {
  CARD_ART[`r:${id}`] = rule(id);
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
  CARD_ART[`c:${id}`] = chaos(id);
}

/**
 * The Shadow Pack is not in the colour plates: those cards are drained of
 * colour versions of the same faces, so players read the number or symbol
 * exactly as before and see instantly that the card came from beyond.
 */
CARD_ART['s:void-11'] = url('shadow-num-11');
for (const n of [0, 5, 7, 13]) CARD_ART[`s:void-${n}`] = url(`shadow-num-${n}`);
CARD_ART['s:eclipse-zero'] = url('shadow-num-0');
for (const a of ['skip', 'reverse', 'draw2', 'swap', 'steal'] as const) {
  CARD_ART[`s:shadow-${a}`] = url(`shadow-act-${a}`);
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
