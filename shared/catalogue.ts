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

export const RULE_DEFS: Record<RuleId, RuleDef> = {
  'color-prison': {
    id: 'color-prison',
    name: 'Color Prison',
    kind: 'curse',
    scope: 'player',
    needs: 'target+color',
    icon: 'prison',
    negative: true,
    text: 'The target cannot play cards of the chosen colour.',
  },
  'action-lock': {
    id: 'action-lock',
    name: 'Action Lock',
    kind: 'curse',
    scope: 'player',
    needs: 'target',
    icon: 'lock',
    negative: true,
    text: 'The target cannot play coloured Action cards.',
  },
  'heavy-toll': {
    id: 'heavy-toll',
    name: 'Heavy Toll',
    kind: 'curse',
    scope: 'player',
    needs: 'target',
    icon: 'weight',
    negative: true,
    text: 'The target draws one card at the start of every one of their turns.',
  },
  'open-book': {
    id: 'open-book',
    name: 'Open Book',
    kind: 'curse',
    scope: 'player',
    needs: 'target',
    icon: 'eye',
    negative: true,
    text: "The target's hand is visible to everyone.",
  },
  'number-lock': {
    id: 'number-lock',
    name: 'Number Lock',
    kind: 'curse',
    scope: 'player',
    needs: 'target',
    icon: 'numbers',
    negative: true,
    text: 'The target cannot play number cards 7, 8 or 9.',
  },
  'color-freeze': {
    id: 'color-freeze',
    name: 'Color Freeze',
    kind: 'curse',
    scope: 'global',
    needs: 'color',
    icon: 'snow',
    negative: true,
    text: 'Nobody can play the frozen colour.',
  },
  'action-tax': {
    id: 'action-tax',
    name: 'Action Tax',
    kind: 'curse',
    scope: 'global',
    needs: 'none',
    icon: 'tax',
    negative: true,
    text: 'Whenever a player plays an Action card, every other player draws one card.',
  },
  'reverse-tax': {
    id: 'reverse-tax',
    name: 'Reverse Tax',
    kind: 'curse',
    scope: 'player',
    needs: 'target',
    icon: 'reverse',
    negative: true,
    text: 'Whenever the target plays Reverse, they draw one card.',
  },
  'dark-curse': {
    id: 'dark-curse',
    name: 'Dark Curse',
    kind: 'curse',
    scope: 'global',
    needs: 'none',
    icon: 'moon',
    negative: true,
    text: 'BLACK becomes a fifth colour. The 10-card Shadow Pack enters the draw system.',
  },
  'compound-tax': {
    id: 'compound-tax',
    name: 'Compound Tax',
    kind: 'curse',
    scope: 'player',
    needs: 'target',
    icon: 'coins',
    negative: true,
    text: 'The target gains a coin each turn. Every 3 coins triggers a card payment of 2, then 3, then 4 cards…',
  },
  'mirror-curse': {
    id: 'mirror-curse',
    name: 'Mirror Curse',
    kind: 'curse',
    scope: 'player',
    needs: 'target',
    icon: 'mirror',
    negative: true,
    text: 'Negative effects applied to the target are reflected back onto their creator (once).',
  },
  'the-leech': {
    id: 'the-leech',
    name: 'The Leech',
    kind: 'curse',
    scope: 'player',
    needs: 'target',
    icon: 'leech',
    negative: true,
    text: 'Whenever the target draws a card, the curse creator receives a random card.',
  },
  wanted: {
    id: 'wanted',
    name: 'Wanted',
    kind: 'curse',
    scope: 'player',
    needs: 'target',
    icon: 'wanted',
    negative: true,
    text: 'The first opponent who makes the target draw receives a random card.',
  },
  'goblins-touch': {
    id: 'goblins-touch',
    name: "Goblin's Touch",
    kind: 'curse',
    scope: 'player',
    needs: 'target',
    icon: 'goblin',
    negative: true,
    text: "Chosen player's coloured Number and Action cards become GREEN — and every coloured card they draw while cursed. You may curse yourself.",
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
    text: 'Blocks the next negative Rule or Chaos effect targeting its owner.',
  },
  'double-play': {
    id: 'double-play',
    name: 'Double Play',
    kind: 'reward',
    scope: 'player',
    needs: 'none',
    icon: 'double',
    negative: false,
    text: 'Its owner may play two eligible main-pile cards per turn.',
  },
  'color-freedom': {
    id: 'color-freedom',
    name: 'Color Freedom',
    kind: 'reward',
    scope: 'player',
    needs: 'none',
    icon: 'rainbow',
    negative: false,
    text: 'Ignores colour-based curses affecting the owner.',
  },
  'draw-guard': {
    id: 'draw-guard',
    name: 'Draw Guard',
    kind: 'reward',
    scope: 'player',
    needs: 'none',
    icon: 'guard',
    negative: false,
    text: 'Reduces incoming draw penalties by one card, to a minimum of zero.',
  },
  oracle: {
    id: 'oracle',
    name: 'Oracle',
    kind: 'reward',
    scope: 'player',
    needs: 'none',
    icon: 'oracle',
    negative: false,
    text: 'Its owner may view another player\u2019s hand. Consumed once used.',
  },
  'anti-theft': {
    id: 'anti-theft',
    name: 'Anti-Theft',
    kind: 'reward',
    scope: 'player',
    needs: 'none',
    icon: 'anti',
    negative: false,
    text: 'Other players cannot steal cards from or swap hands with the owner.',
  },
  'lucky-exit': {
    id: 'lucky-exit',
    name: 'Lucky Exit',
    kind: 'reward',
    scope: 'player',
    needs: 'none',
    icon: 'lucky',
    negative: false,
    text: 'The owner may draw one card and end their turn instead of drawing until they find a playable card. Consumed once used.',
  },
};

export const CHAOS_DEFS: Record<ChaosId, ChaosDef> = {
  'rule-apocalypse': {
    id: 'rule-apocalypse',
    name: 'Rule Apocalypse',
    icon: 'apocalypse',
    needs: 'none',
    text: 'Destroy every active Curse and Reward Rule.',
  },
  'total-exchange': {
    id: 'total-exchange',
    name: 'Total Exchange',
    icon: 'exchange',
    needs: 'none',
    text: 'Every active player passes their entire hand to the next player in the current direction.',
  },
  'mass-draw': {
    id: 'mass-draw',
    name: 'Mass Draw',
    icon: 'massdraw',
    needs: 'none',
    text: 'Every opponent draws two cards.',
  },
  'random-fate': {
    id: 'random-fate',
    name: 'Random Fate',
    icon: 'fate',
    needs: 'target',
    text: 'Choose an opponent: they receive between 1 and 5 randomly generated cards.',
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
    text: 'Remove all active Curses affecting you.',
  },
  'hand-trim': {
    id: 'hand-trim',
    name: 'Hand Trim',
    icon: 'trim',
    needs: 'cards',
    text: 'Discard up to three cards from your hand without activating their effects.',
  },
  'boon-theft': {
    id: 'boon-theft',
    name: 'Boon Theft',
    icon: 'boon',
    needs: 'reward',
    text: 'Take an active Reward from another player and transfer its benefit to yourself.',
  },
  'curse-reversal': {
    id: 'curse-reversal',
    name: 'Curse Reversal',
    icon: 'reversal',
    needs: 'curse',
    text: 'Transfer one Curse affecting you back to its original creator.',
  },
  'reality-break': {
    id: 'reality-break',
    name: 'Reality Break',
    icon: 'reality',
    needs: 'none',
    text: 'Play one additional Number or Action card, ignoring its normal matching requirement.',
  },
};

// ---------------------------------------------------------------------------
// Deck construction
// ---------------------------------------------------------------------------

function numberDef(color: StandardColor, n: number, copy: number): CardDef {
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

/** 10-card Shadow Pack, introduced only by Dark Curse. Not simple recolours. */
export const SHADOW_PACK: CardDef[] = [
  {
    id: 's:void-7',
    category: 'number',
    color: 'black',
    number: 7,
    shadow: true,
    name: 'Void 7',
    text: 'A number from beyond the veil.',
  },
  {
    id: 's:void-11',
    category: 'number',
    color: 'black',
    number: 11,
    shadow: true,
    name: 'Void 11',
    text: 'Matches other Black cards and the number 11.',
  },
  {
    id: 's:eclipse-zero',
    category: 'number',
    color: 'black',
    number: 0,
    shadow: true,
    name: 'Eclipse Zero',
    text: 'The absence of colour.',
  },
  {
    id: 's:void-13',
    category: 'number',
    color: 'black',
    number: 13,
    shadow: true,
    name: 'Void 13',
    text: 'Unlucky for everyone but you.',
  },
  {
    id: 's:shadow-skip',
    category: 'action',
    color: 'black',
    action: 'skip',
    shadow: true,
    name: 'Shadow Skip',
    text: 'Skip the next player. Black Skip matches any Skip.',
  },
  {
    id: 's:shadow-reverse',
    category: 'action',
    color: 'black',
    action: 'reverse',
    shadow: true,
    name: 'Shadow Reverse',
    text: 'Reverse the flow of the void.',
  },
  {
    id: 's:shadow-draw2',
    category: 'action',
    color: 'black',
    action: 'draw2',
    shadow: true,
    name: 'Shadow Draw Two',
    text: 'Next player draws 2 or stacks a Draw Two.',
  },
  {
    id: 's:shadow-steal',
    category: 'action',
    color: 'black',
    action: 'steal',
    shadow: true,
    name: 'Shadow Steal',
    text: 'Steal a random card from an opponent.',
  },
  {
    id: 's:shadow-swap',
    category: 'action',
    color: 'black',
    action: 'swap',
    shadow: true,
    name: 'Shadow Swap',
    text: 'Swap hands with an opponent.',
  },
  {
    id: 's:void-5',
    category: 'number',
    color: 'black',
    number: 5,
    shadow: true,
    name: 'Void 5',
    text: 'Five fingers of the dark.',
  },
];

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
