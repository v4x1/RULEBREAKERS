import type {
  ActionKind,
  CardDef,
  ChaosDef,
  ChaosId,
  Color,
  RuleDef,
  RuleId,
  StandardColor,
} from './types';

export const STANDARD_COLORS: StandardColor[] = ['red', 'blue', 'green', 'yellow'];
export const ALL_COLORS: Color[] = ['red', 'blue', 'green', 'yellow', 'black'];

export const ACTION_LABEL: Record<ActionKind, string> = {
  skip: 'Skip',
  reverse: 'Reverse',
  draw2: 'Draw Two',
  swap: 'Swap Hands',
  steal: 'Steal One',
};

export const ACTION_GLYPH: Record<ActionKind, string> = {
  skip: 'skip',
  reverse: 'reverse',
  draw2: 'draw2',
  swap: 'swap',
  steal: 'steal',
};

/**
 * Card wording. `text` on every Curse, Reward and Chaos below is printed on the
 * card face as well as shown in the game: after editing it, run
 * `npm run build:art` to re-print the cards.
 */
export const RULE_DEFS: Record<RuleId, RuleDef> = {
  'color-prison': {
    id: 'color-prison',
    name: 'Color Prison',
    kind: 'curse',
    scope: 'player',
    needs: 'target+color',
    icon: 'prison',
    negative: true,
    text: 'Choose a color. The target cannot play cards of that color.',
  },
  'action-lock': {
    id: 'action-lock',
    name: 'Action Lock',
    kind: 'curse',
    scope: 'player',
    needs: 'target',
    icon: 'lock',
    negative: true,
    text: 'The target cannot play Action cards.',
  },
  'heavy-toll': {
    id: 'heavy-toll',
    name: 'Heavy Toll',
    kind: 'curse',
    scope: 'player',
    needs: 'target',
    icon: 'weight',
    negative: true,
    text: 'The target draws 1 card at the beginning of every turn.',
  },
  'open-book': {
    id: 'open-book',
    name: 'Open Book',
    kind: 'curse',
    scope: 'player',
    needs: 'target',
    icon: 'eye',
    negative: true,
    text: "Reveal the target's entire hand to everyone.",
  },
  'number-lock': {
    id: 'number-lock',
    name: 'Number Lock',
    kind: 'curse',
    scope: 'player',
    needs: 'target',
    icon: 'numbers',
    negative: true,
    text: 'The target cannot play numbers 7, 8, or 9.',
  },
  'color-freeze': {
    id: 'color-freeze',
    name: 'Color Freeze',
    kind: 'curse',
    scope: 'global',
    needs: 'color',
    icon: 'snow',
    negative: true,
    text: 'Choose a color. Nobody can play that color.',
  },
  'action-tax': {
    id: 'action-tax',
    name: 'Action Tax',
    kind: 'curse',
    scope: 'global',
    needs: 'none',
    icon: 'tax',
    negative: true,
    text: 'Everyone except you draws 1 card after playing an Action card.',
  },
  'reverse-tax': {
    id: 'reverse-tax',
    name: 'Reverse Tax',
    kind: 'curse',
    scope: 'player',
    needs: 'target',
    icon: 'reverse',
    negative: true,
    text: 'The target draws 1 card whenever they play Reverse.',
  },
  'dark-curse': {
    id: 'dark-curse',
    name: 'Dark Curse',
    kind: 'curse',
    scope: 'global',
    needs: 'none',
    icon: 'moon',
    negative: true,
    text: 'Unlock the fifth color: BLACK. Shadow cards enter the game.',
  },
  'compound-tax': {
    id: 'compound-tax',
    name: 'Compound Tax',
    kind: 'curse',
    scope: 'player',
    needs: 'target',
    icon: 'coins',
    negative: true,
    text: 'Gain 1 debt coin each turn. Every 3 coins trigger an increasing card payment.',
  },
  'mirror-curse': {
    id: 'mirror-curse',
    name: 'Mirror Curse',
    kind: 'curse',
    scope: 'player',
    needs: 'target',
    icon: 'mirror',
    negative: true,
    text: 'Reflect negative effects back onto their creator. Reflections cannot chain.',
  },
  'the-leech': {
    id: 'the-leech',
    name: 'The Leech',
    kind: 'curse',
    scope: 'player',
    needs: 'target',
    icon: 'leech',
    negative: true,
    text: 'Whenever the target draws a card, you receive 1 random card.',
  },
  wanted: {
    id: 'wanted',
    name: 'Wanted',
    kind: 'curse',
    scope: 'player',
    needs: 'target',
    icon: 'wanted',
    negative: true,
    text: 'The first opponent who makes the target draw receives 1 random card.',
  },
  'goblins-touch': {
    id: 'goblins-touch',
    name: "Goblin's Touch",
    kind: 'curse',
    scope: 'player',
    needs: 'target',
    icon: 'goblin',
    negative: true,
    text: "Turn every player's colored hand cards GREEN until this curse ends.",
  },
  // ------------------------------------------------------------------ rewards
  shield: {
    id: 'shield',
    name: 'Shield',
    kind: 'reward',
    scope: 'player',
    needs: 'none',
    icon: 'shield',
    negative: false,
    text: 'Block the next negative Rule or Chaos effect targeting you.',
  },
  'double-play': {
    id: 'double-play',
    name: 'Double Play',
    kind: 'reward',
    scope: 'player',
    needs: 'none',
    icon: 'double',
    negative: false,
    text: 'Play 2 eligible main-pile cards during your turn.',
  },
  'color-freedom': {
    id: 'color-freedom',
    name: 'Color Freedom',
    kind: 'reward',
    scope: 'player',
    needs: 'none',
    icon: 'rainbow',
    negative: false,
    text: 'Ignore color-based restrictions from Curses.',
  },
  'draw-guard': {
    id: 'draw-guard',
    name: 'Draw Guard',
    kind: 'reward',
    scope: 'player',
    needs: 'none',
    icon: 'guard',
    negative: false,
    text: 'Reduce incoming draw penalties by 1 card, down to zero.',
  },
  oracle: {
    id: 'oracle',
    name: 'Oracle',
    kind: 'reward',
    scope: 'player',
    needs: 'none',
    icon: 'oracle',
    negative: false,
    text: "Reveal an opponent's entire hand to yourself.",
  },
  'anti-theft': {
    id: 'anti-theft',
    name: 'Anti-Theft',
    kind: 'reward',
    scope: 'player',
    needs: 'none',
    icon: 'anti',
    negative: false,
    text: 'Protect your hand from Steal One and Swap Hands.',
  },
  'lucky-exit': {
    id: 'lucky-exit',
    name: 'Lucky Exit',
    kind: 'reward',
    scope: 'player',
    needs: 'none',
    icon: 'lucky',
    negative: false,
    text: 'When stuck, draw 1 card and end your turn instead of drawing until playable.',
  },
};

export const CHAOS_DEFS: Record<ChaosId, ChaosDef> = {
  'rule-apocalypse': {
    id: 'rule-apocalypse',
    name: 'Rule Apocalypse',
    icon: 'apocalypse',
    needs: 'none',
    text: 'Destroy every active Curse and Reward.',
  },
  'total-exchange': {
    id: 'total-exchange',
    name: 'Total Exchange',
    icon: 'exchange',
    needs: 'none',
    text: 'Everyone passes their entire hand in the current playing direction.',
  },
  'mass-draw': {
    id: 'mass-draw',
    name: 'Mass Draw',
    icon: 'massdraw',
    needs: 'none',
    text: 'Every opponent draws 2 cards.',
  },
  'random-fate': {
    id: 'random-fate',
    name: 'Random Fate',
    icon: 'fate',
    needs: 'target',
    text: 'Choose an opponent. Give them 1–5 random cards.',
  },
  'curse-storm': {
    id: 'curse-storm',
    name: 'Curse Storm',
    icon: 'storm',
    needs: 'none',
    text: 'Every opponent receives a randomly selected Curse.',
  },
  'clean-slate': {
    id: 'clean-slate',
    name: 'Clean Slate',
    icon: 'slate',
    needs: 'none',
    text: 'Remove every active Curse affecting you.',
  },
  'hand-trim': {
    id: 'hand-trim',
    name: 'Hand Trim',
    icon: 'trim',
    needs: 'cards',
    text: 'Choose up to 3 cards from your hand and discard them.',
  },
  'boon-theft': {
    id: 'boon-theft',
    name: 'Boon Theft',
    icon: 'boon',
    needs: 'reward',
    text: "Steal an opponent's active Reward and claim its benefit.",
  },
  'curse-reversal': {
    id: 'curse-reversal',
    name: 'Curse Reversal',
    icon: 'reversal',
    needs: 'curse',
    text: 'Send one of your active Curses back to its original creator.',
  },
  'reality-break': {
    id: 'reality-break',
    name: 'Reality Break',
    icon: 'reality',
    needs: 'none',
    text: 'Play one extra Number or Action card, ignoring matching rules.',
  },
};

// ---------------------------------------------------------------------------
// Deck construction
// ---------------------------------------------------------------------------

function numberDef(color: Color, n: number, copy: number): CardDef {
  return {
    id: `n:${color}:${n}:${copy}`,
    category: 'number',
    color,
    number: n,
    name: String(n),
    text: '',
  };
}

function actionDef(color: Color, action: ActionKind, copy: number): CardDef {
  return {
    id: `a:${color}:${action}:${copy}`,
    category: 'action',
    color,
    action,
    name: ACTION_LABEL[action],
    text: RULE_ACTION_TEXT[action],
  };
}

const RULE_ACTION_TEXT: Record<ActionKind, string> = {
  skip: 'Next player loses their turn.',
  reverse: 'Playing direction reverses.',
  draw2: 'Next player draws 2, or stacks another Draw Two.',
  swap: 'Swap your entire hand with a chosen opponent.',
  steal: 'Take a random card from a chosen opponent.',
};

/** 50 number cards: one 0–9 per colour, 10 extra duplicates spread over colours. */
function buildNumberCards(): CardDef[] {
  const extras: Record<StandardColor, number[]> = {
    red: [3, 5, 7],
    blue: [2, 6, 9],
    green: [1, 4],
    yellow: [0, 8],
  };
  const defs: CardDef[] = [];
  for (const color of STANDARD_COLORS) {
    for (let n = 0; n <= 9; n++) defs.push(numberDef(color, n, 0));
    extras[color].forEach((n, i) => defs.push(numberDef(color, n, i + 1)));
  }
  return defs; // 40 + 10 = 50
}

/** 25 action cards: 5 copies of each action, spread across the four colours. */
function buildActionCards(): CardDef[] {
  const spread: Record<ActionKind, StandardColor[]> = {
    skip: ['red', 'blue', 'green', 'yellow', 'green'],
    reverse: ['red', 'blue', 'green', 'yellow', 'blue'],
    draw2: ['red', 'blue', 'green', 'yellow', 'red'],
    swap: ['red', 'blue', 'green', 'yellow', 'yellow'],
    steal: ['red', 'blue', 'green', 'yellow', 'red'],
  };
  const defs: CardDef[] = [];
  (Object.keys(spread) as ActionKind[]).forEach((action) => {
    const colors = spread[action];
    const counts = new Map<Color, number>();
    colors.forEach((c) => {
      const copy = counts.get(c) ?? 0;
      counts.set(c, copy + 1);
      defs.push(actionDef(c, action, copy));
    });
  });
  return defs; // 25
}

export const INITIAL_CURSES: RuleId[] = [
  'color-prison',
  'action-lock',
  'heavy-toll',
  'open-book',
  'number-lock',
  'color-freeze',
  'dark-curse',
  'goblins-touch',
];

export const INITIAL_REWARDS: RuleId[] = [
  'shield',
  'double-play',
  'color-freedom',
  'draw-guard',
  'lucky-exit',
  'anti-theft',
  'oracle',
];

export function ruleDef(id: RuleId): RuleDef {
  return RULE_DEFS[id];
}

function ruleCard(id: RuleId): CardDef {
  const d = RULE_DEFS[id];
  return {
    id: `r:${id}`,
    category: 'rule',
    ruleId: id,
    name: d.name,
    text: d.text,
  };
}

function chaosCard(id: ChaosId): CardDef {
  const d = CHAOS_DEFS[id];
  return {
    id: `c:${id}`,
    category: 'chaos',
    chaosId: id,
    name: d.name,
    text: d.text,
  };
}

export function buildBaseDeck(cursePool: 'classic' | 'extended' = 'classic'): CardDef[] {
  const numbers = buildNumberCards();
  const actions = buildActionCards();
  const extras: RuleId[] = [
    'action-tax',
    'reverse-tax',
    'compound-tax',
    'mirror-curse',
    'the-leech',
    'wanted',
  ];
  // 15 rule cards = 8 curses + 7 rewards. The classic pool is the printed default.
  const allRules = [...INITIAL_CURSES, ...extras, ...INITIAL_REWARDS];
  const rules =
    cursePool === 'extended'
      ? allRules.map(ruleCard)
      : [...INITIAL_CURSES, ...INITIAL_REWARDS].map(ruleCard);
  const chaos = (Object.keys(CHAOS_DEFS) as ChaosId[]).map(chaosCard);
  return [...numbers, ...actions, ...rules, ...chaos];
}

/**
 * The Shadow Pack: the BLACK version of every Number (0–9) and every Action.
 *
 * Same cards, same effects, black faces, no extra powers. It is in no starting
 * deck — only Dark Curse brings it into play.
 */
export const SHADOW_PACK: CardDef[] = [
  ...Array.from({ length: 10 }, (_, n) => numberDef('black', n, 0)),
  ...(Object.keys(ACTION_LABEL) as ActionKind[]).map((action) => actionDef('black', action, 0)),
].map((d) => ({ ...d, shadow: true }));

// Extended catalogue kept available for custom rulesets.
export const EXTENDED_CURSES: RuleId[] = [
  'action-tax',
  'reverse-tax',
  'compound-tax',
  'mirror-curse',
  'the-leech',
  'wanted',
];

const ALL_DEFS: Record<string, CardDef> = {};
for (const d of buildBaseDeck('extended')) ALL_DEFS[d.id] = d;
for (const d of SHADOW_PACK) ALL_DEFS[d.id] = d;

export function getCardDef(defId: string): CardDef {
  const d = ALL_DEFS[defId];
  if (!d) throw new Error(`Unknown card definition: ${defId}`);
  return d;
}

export function tryGetCardDef(defId: string): CardDef | undefined {
  return ALL_DEFS[defId];
}

export const CATEGORY_LABEL: Record<string, string> = {
  number: 'Number',
  action: 'Action',
  rule: 'Rule',
  chaos: 'Chaos',
};

export function isPlayableOnMainPile(def: CardDef): boolean {
  return def.category === 'number' || def.category === 'action';
}
