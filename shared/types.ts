// RULEBREAKERS — shared type definitions.
// The game engine is server-authoritative and shares these types with the client.

export type Color = 'red' | 'blue' | 'green' | 'yellow' | 'black';
export type StandardColor = 'red' | 'blue' | 'green' | 'yellow';
export type Category = 'number' | 'action' | 'rule' | 'chaos';
export type ActionKind = 'skip' | 'reverse' | 'draw2' | 'swap' | 'steal';

export type RuleId =
  | 'color-prison'
  | 'action-lock'
  | 'heavy-toll'
  | 'open-book'
  | 'number-lock'
  | 'color-freeze'
  | 'action-tax'
  | 'reverse-tax'
  | 'dark-curse'
  | 'compound-tax'
  | 'mirror-curse'
  | 'the-leech'
  | 'wanted'
  | 'goblins-touch'
  // rewards
  | 'shield'
  | 'double-play'
  | 'color-freedom'
  | 'draw-guard'
  | 'oracle'
  | 'anti-theft'
  | 'lucky-exit';

export type ChaosId =
  | 'rule-apocalypse'
  | 'total-exchange'
  | 'mass-draw'
  | 'random-fate'
  | 'curse-storm'
  | 'clean-slate'
  | 'hand-trim'
  | 'boon-theft'
  | 'curse-reversal'
  | 'reality-break';

export interface CardDef {
  /** Stable printed-card identifier, e.g. `n:red:7:0` */
  id: string;
  category: Category;
  color?: Color;
  number?: number;
  action?: ActionKind;
  ruleId?: RuleId;
  chaosId?: ChaosId;
  name: string;
  text: string;
  /** Shadow Pack membership (black cards introduced by Dark Curse) */
  shadow?: boolean;
}

export interface Card {
  /** unique runtime instance id */
  uid: string;
  defId: string;
  /** Goblin's Touch transformation; original printed colour stays on the def */
  tint?: Color;
}

export type RuleKind = 'curse' | 'reward';

export interface RuleDef {
  id: RuleId;
  name: string;
  kind: RuleKind;
  /** player = targets (a) player(s); global = affects everyone */
  scope: 'player' | 'global';
  /** What the player must choose when activating */
  needs: 'target' | 'color' | 'target+color' | 'none';
  icon: string;
  text: string;
  negative: boolean;
}

export interface ChaosDef {
  id: ChaosId;
  name: string;
  icon: string;
  text: string;
  needs: 'target' | 'cards' | 'reward' | 'curse' | 'none';
}

export interface ActiveRule {
  uid: string;
  cardUid: string;
  defId: string;
  ruleId: RuleId;
  creatorId: string;
  creatorName: string;
  targetIds: string[];
  data: {
    color?: Color;
    coins?: number;
    payments?: number;
    usesLeft?: number;
    preventsVictory?: boolean;
  };
  createdAt: number;
  seq: number;
}

export interface PlayerPublic {
  id: string;
  name: string;
  avatar: AvatarRef;
  connected: boolean;
  isBot: boolean;
  isHost: boolean;
  ready: boolean;
  seat: number;
}

/**
 * Player avatars are user-supplied pictures only — there are no built-in
 * cartoon portraits. `upload` holds a downscaled data URL; `none` means the
 * player has not picked a picture yet (seen as a neutral silhouette).
 */
export type AvatarRef = { kind: 'upload'; data: string } | { kind: 'none' };

export interface PlayerState extends PlayerPublic {
  hand: Card[];
  finished: boolean;
  place?: number;
}

export interface PendingBase {
  id: string;
  playerId: string;
  age: number;
}

export type Pending =
  | (PendingBase & {
      type: 'draw2-response';
      amount: number;
      fromId: string;
      canRespond: boolean;
      /** uids of the Draw Two cards this player may stack */
      options?: string[];
    })
  | (PendingBase & {
      type: 'choose-target';
      effect: string;
      sourceCardUid?: string;
      sourceRuleUid?: string;
      candidates: string[];
      reason: string;
      allowSelf?: boolean;
    })
  | (PendingBase & {
      type: 'choose-color';
      effect: string;
      sourceCardUid?: string;
      sourceRuleUid?: string;
      targetIds?: string[];
      reason: string;
      thenTarget?: boolean;
    })
  | (PendingBase & {
      type: 'choose-cards';
      sourceCardUid: string;
      min: number;
      max: number;
      reason: string;
    })
  | (PendingBase & {
      /**
       * Pick one card, face down, out of another player's hand.
       *
       * Steal One used to take a random card, which made a deliberate choice
       * feel like a coin toss. The chooser sees the other hand lying face down
       * and picks a back — they are guessing, which is the card's whole point,
       * and the owner sees their card being chosen.
       */
      type: 'choose-hand-card';
      effect: string;
      sourceCardUid?: string;
      targetId: string;
      count: number;
      reason: string;
    })
  | (PendingBase & {
      type: 'choose-reward' | 'choose-curse';
      effect: string;
      sourceCardUid: string;
      options: string[];
      reason: string;
    });

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
export type PendingInput = DistributiveOmit<Pending, 'id' | 'age'>;

export interface TurnState {
  playerId: string;
  playsLeft: number;
  drew: boolean;
  /** only this card may be played after drawing */
  drawnCardUid?: string;
  /** extra turns skipped by Skip cards waiting to resolve at end of turn */
  extraSkips?: number;
  /** Reality Break: the next main-pile card ignores matching */
  ignoreMatchOnce?: boolean;
  /** an Action card was played and Action Tax has not been collected yet */
  actionPlayed?: boolean;
  /** chosen colour for a swap/steal continuation etc. */
  note?: string;
}

export interface GameOptions {
  cursePool: 'classic' | 'extended';
  startingHand: number;
  targetScore?: number;
  /** rounds without any card being played before a stalemate is declared */
  stalemateRounds: number;
}

export interface RuleDeactivationPolicy {
  removeUndrawnShadow: boolean;
  convertBlackInHands: boolean;
  revertCentralBlack: boolean;
}

export interface GameEvent {
  seq: number;
  type: string;
  title?: string;
  text?: string;
  playerId?: string;
  defId?: string;
  cardUid?: string;
  ruleUid?: string;
  style?: 'rule' | 'chaos' | 'curse' | 'reward' | 'info' | 'bad';
  payload?: Record<string, unknown>;
}

export interface LogEntry {
  seq: number;
  text: string;
  tone?: 'rule' | 'chaos' | 'reward' | 'curse' | 'info';
}

export interface GameState {
  code: string;
  players: PlayerState[];
  deck: Card[];
  discard: Card[];
  direction: 1 | -1;
  turnIndex: number;
  turnState: TurnState;
  turnCount: number;
  /** turnCount of the last successfully played card (stalemate detection) */
  lastPlayedTurn: number;
  rules: ActiveRule[];
  pending: Pending | null;
  phase: 'playing' | 'ended';
  winners: { playerId: string; place: number }[];
  log: LogEntry[];
  events: GameEvent[];
  seq: number;
  uidCounter: number;
  rngSeed: number;
  blackActive: boolean;
  activeColor: Color;
  ruleSeq: number;
  lastStandardColor: StandardColor;
  options: GameOptions;
  policy: RuleDeactivationPolicy;
  /**
   * What each player is doing with their hand, by player id: a position and a
   * posture, never a card. Presentation only — it never affects a rule.
   */
  gestures?: Record<string, HandGesture>;
  /** stack of cards that were turned into GREEN by Goblin's Touch */
  startedAt: number;
  version: number;
}

// ---------------------------------------------------------------------------
// Wire protocol
// ---------------------------------------------------------------------------

/**
 * Which card a player is pointing at, and how — never *what* the card is.
 *
 * You should be able to watch someone choose: their hand comes up, one card
 * lifts as they hover it, and when they commit the card is held up. None of
 * that needs the card's identity, so the wire carries a positional hint only:
 * `at` is an index into that player's own hand, counted from the left. Every
 * other client places it on its own fan of backs and learns nothing about the
 * face.
 */
export interface HandGesture {
  /** Index into the player's hand, left to right. */
  at: number;
  /** How many cards they hold, so a viewer can bound the index. */
  of: number;
  /** hovering = reading a card; holding = picked it up, not yet committed. */
  kind: 'hover' | 'holding';
}

export type ClientGamePlayer = PlayerPublic & {
  handCount: number;
  hand?: Card[];
  /** publicly visible cards (Open Book / Oracle) */
  revealed?: Card[];
  finished: boolean;
  place?: number;
  affectedBy: string[];
  isTurn: boolean;
  /** Pointing at a card in their hand. Public, and deliberately faceless. */
  gesture?: HandGesture;
};

export interface ClientGameState {
  code: string;
  players: ClientGamePlayer[];
  deckCount: number;
  discard: Card[];
  topCard: Card | null;
  activeColor: Color;
  direction: 1 | -1;
  turnPlayerId: string;
  turnState: TurnState;
  rules: (ActiveRule & { def: RuleDef })[];
  pending: Pending | null;
  phase: 'playing' | 'ended';
  winners: { playerId: string; place: number }[];
  blackActive: boolean;
  log: LogEntry[];
  youId: string;
  youHand: Card[];
  canPlay: Record<string, boolean>;
  isYourTurn: boolean;
  version: number;
  effects: { kind: string; targetIds: string[]; label: string; ruleUid: string }[];
}

export interface RoomLobbyState {
  code: string;
  hostId: string;
  players: PlayerPublic[];
  phase: 'lobby' | 'playing' | 'ended';
  options: GameOptions;
  maxPlayers: number;
  createdAt: number;
}
