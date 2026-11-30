import type {
  ActionKind,
  ActiveRule,
  AvatarRef,
  Card,
  CardDef,
  ChaosId,
  ClientGameState,
  ClientGamePlayer,
  Color,
  GameEvent,
  GameOptions,
  GameState,
  LogEntry,
  Pending,
  PendingInput,
  PlayerState,
  RuleDeactivationPolicy,
  RuleId,
  StandardColor,
} from '../shared/types';
import {
  ALL_COLORS,

  INITIAL_CURSES,
  INITIAL_REWARDS,
  RULE_DEFS,
  SHADOW_PACK,
  STANDARD_COLORS,
  buildBaseDeck,
  getCardDef,
  isPlayableOnMainPile,
} from '../shared/catalogue';
import { MAX_PLAYERS, MIN_PLAYERS } from '../shared/config';
import { Rng } from './rng';

// Re-exported so existing callers (`server/rooms.ts`, `server/host.ts`) keep
// importing them from the engine; the number itself lives in shared/config.
export { MAX_PLAYERS, MIN_PLAYERS };

export const DEFAULT_OPTIONS: GameOptions = {
  cursePool: 'classic',
  startingHand: 7,
  targetScore: undefined,
  // Documented ambiguity: if no card is played for this many full rounds and
  // nobody can draw, the match is declared a stalemate instead of looping forever.
  stalemateRounds: 3,
};

export const DEFAULT_POLICY: RuleDeactivationPolicy = {
  removeUndrawnShadow: true,
  convertBlackInHands: true,
  revertCentralBlack: true,
};

export class GameError extends Error {
  code: string;
  constructor(code: string, message?: string) {
    super(message ?? code);
    this.code = code;
  }
}

export type ActionResult = { ok: true } | { ok: false; error: string };

interface SeedPlayer {
  id: string;
  name: string;
  isBot?: boolean;
  avatar?: AvatarRef;
}

/**
 * Rules that prevent a player from finishing while they are active.
 * The catalogue prints no such rule, so the default list is empty — set a rule
 * here (or give it `preventsVictory: true`) to require it be cleared first.
 * This keeps the interaction documented and configurable.
 */
export const DEFAULT_VICTORY_BLOCKERS: RuleId[] = [];

export class GameEngine {
  state: GameState;
  rng: Rng;
  private uid = 0;
  /** rules that prevent a player from finishing while active (configurable) */
  victoryBlockers: RuleId[] = [...DEFAULT_VICTORY_BLOCKERS];

  constructor(state: GameState, seed?: number) {
    this.state = state;
    this.uid = state.uidCounter ?? 0;
    this.rng = new Rng(seed ?? state.rngSeed);
  }

  // -------------------------------------------------------------------------
  // Setup
  // -------------------------------------------------------------------------
  static create(
    code: string,
    players: SeedPlayer[],
    options: Partial<GameOptions> = {},
    seed: number = Math.floor(Math.random() * 2 ** 31),
    policy: Partial<RuleDeactivationPolicy> = {},
  ): GameEngine {
    // The cap is enforced here too, not only at the lobby door: a room created
    // before the table shrank must not deal a five-seat match.
    if (players.length > MAX_PLAYERS) {
      throw new GameError('NO_SEATS', `A table seats at most ${MAX_PLAYERS} players`);
    }
    const opts: GameOptions = { ...DEFAULT_OPTIONS, ...options };
    const rng = new Rng(seed);
    const defs = buildBaseDeck(opts.cursePool);
    let counter = 0;
    const toCard = (d: CardDef): Card => ({ uid: `c${counter++}`, defId: d.id });

    const deck: Card[] = rng.shuffle(defs.map(toCard));

    const state: GameState = {
      code,
      players: players.map((p, i) => ({
        id: p.id,
        name: p.name,
        avatar: p.avatar ?? { kind: 'none' },
        connected: true,
        isBot: !!p.isBot,
        isHost: false,
        ready: true,
        seat: i,
        hand: [],
        finished: false,
      })),
      deck,
      discard: [],
      direction: 1,
      turnIndex: 0,
      turnState: { playerId: players[0]?.id ?? '', playsLeft: 1, drew: false },
      turnCount: 0,
      lastPlayedTurn: 0,
      rules: [],
      pending: null,
      phase: 'playing',
      winners: [],
      log: [],
      events: [],
      seq: 0,
      uidCounter: counter,
      rngSeed: seed,
      blackActive: false,
      lastStandardColor: 'red',
      options: opts,
      policy: { ...DEFAULT_POLICY, ...policy },
      startedAt: Date.now(),
      version: 0,
      activeColor: 'red',
      ruleSeq: 0,
    };

    const engine = new GameEngine(state, seed);

    // Deal hands
    for (const p of state.players) {
      for (let i = 0; i < opts.startingHand; i++) {
        const c = engine.state.deck.pop();
        if (c) p.hand.push(c);
      }
    }

    // The opening card is always a Number card: Action cards would need a
    // draw/target before anyone has a turn (documented in GAME-RULES.md).
    const startIdx = engine.state.deck.findIndex((c) => {
      const d = getCardDef(c.defId);
      return d.category === 'number';
    });
    const start = engine.state.deck.splice(startIdx >= 0 ? startIdx : 0, 1)[0];
    engine.state.discard.push(start);
    const startDef = getCardDef(start.defId);
    if (startDef.color && startDef.color !== 'black') {
      engine.state.activeColor = startDef.color;
      engine.state.lastStandardColor = startDef.color;
    }

    engine.log('Match started — 7 cards each. First to empty their hand wins the round.', 'info');
    engine.emit('game:start', { text: 'Match started!' });
    engine.beginTurn(engine.state.turnIndex);
    return engine;
  }

  // -------------------------------------------------------------------------
  // Small helpers
  // -------------------------------------------------------------------------
  private nextUid(): string {
    this.uid += 1;
    this.state.uidCounter = this.uid;
    return `c${this.uid}`;
  }

  private makeCard(defId: string): Card {
    return { uid: this.nextUid(), defId };
  }

  get players() {
    return this.state.players;
  }

  player(id: string): PlayerState {
    const p = this.state.players.find((x) => x.id === id);
    if (!p) throw new GameError('no-player', 'Unknown player');
    return p;
  }

  activePlayers(): PlayerState[] {
    return this.state.players.filter((p) => !p.finished);
  }

  private emit(type: string, data: Partial<GameEvent> = {}) {
    this.state.seq += 1;
    this.state.events.push({ seq: this.state.seq, type, ...data });
    if (this.state.events.length > 200) this.state.events.splice(0, this.state.events.length - 200);
  }

  private log(text: string, tone: LogEntry['tone'] = 'info') {
    this.state.seq += 1;
    this.state.log.push({ seq: this.state.seq, text, tone: tone as LogEntry['tone'] });
    if (this.state.log.length > 120) this.state.log.splice(0, this.state.log.length - 120);
  }

  private touch() {
    this.syncGoblinTints();
    this.state.version += 1;
  }

  /**
   * Green belongs to the cursed hand, not to the card: a card that changes
   * hands (swap, exchange, steal) or whose curse moves (Curse Reversal) must
   * pick the tint up, or lose it, along the way.
   */
  private syncGoblinTints() {
    for (const p of this.state.players) {
      const cursed = this.hasRule(p.id, 'goblins-touch');
      for (const c of p.hand) {
        if (cursed) this.tintOne(c);
        else delete c.tint;
      }
    }
  }

  /**
   * The card to match: the newest Number or Action card on the pile. Rule and
   * Chaos cards are side cards — playing one must not hide the number or symbol
   * the next player is matching.
   */
  get topCard(): Card | null {
    const d = this.state.discard;
    for (let i = d.length - 1; i >= 0; i--) {
      if (isPlayableOnMainPile(getCardDef(d[i].defId))) return d[i];
    }
    return null;
  }

  get topDef(): CardDef | null {
    const c = this.topCard;
    return c ? getCardDef(c.defId) : null;
  }

  /** The colour a card presents in hand (Goblin's Touch turns it green). */
  effectiveColor(card: Card): Color | undefined {
    if (card.tint) return card.tint;
    return getCardDef(card.defId).color;
  }

  // -------------------------------------------------------------------------
  // Rules queries
  // -------------------------------------------------------------------------
  personalRules(playerId: string): ActiveRule[] {
    return this.state.rules
      .filter((r) => RULE_DEFS[r.ruleId].scope === 'player' && r.targetIds.includes(playerId))
      .sort((a, b) => b.seq - a.seq);
  }

  globalRules(): ActiveRule[] {
    return this.state.rules
      .filter((r) => RULE_DEFS[r.ruleId].scope === 'global')
      .sort((a, b) => b.seq - a.seq);
  }

  hasRule(playerId: string, ruleId: RuleId): boolean {
    return this.state.rules.some((r) => r.ruleId === ruleId && r.targetIds.includes(playerId));
  }

  private ruleList(playerId: string, ruleId: RuleId): ActiveRule[] {
    return this.state.rules.filter((r) => r.ruleId === ruleId && r.targetIds.includes(playerId));
  }

  private newestRule(playerId: string, ruleId: RuleId): ActiveRule | undefined {
    return this.ruleList(playerId, ruleId).sort((a, b) => b.seq - a.seq)[0];
  }

  hasColorFreedom(playerId: string) {
    return this.hasRule(playerId, 'color-freedom');
  }

  doublePlay(playerId: string) {
    return this.hasRule(playerId, 'double-play');
  }

  // -------------------------------------------------------------------------
  // Turn management
  // -------------------------------------------------------------------------
  private playerIndex(id: string) {
    return this.state.players.findIndex((p) => p.id === id);
  }

  private nextIndex(fromIdx: number, steps = 1): number {
    const n = this.state.players.length;
    let idx = fromIdx;
    let remaining = steps;
    let guard = 0;
    while (remaining > 0) {
      idx = (idx + this.state.direction + n) % n;
      if (!this.state.players[idx].finished) remaining -= 1;
      if (++guard > n * 4) break;
    }
    return idx;
  }

  nextPlayerId(fromId: string, steps = 1): string {
    return this.state.players[this.nextIndex(this.playerIndex(fromId), steps)].id;
  }

  canFinish(playerId: string): boolean {
    const blocked = this.personalRules(playerId).some(
      (r) => this.victoryBlockers.includes(r.ruleId) || r.data.preventsVictory === true,
    );
    return !blocked;
  }

  beginTurn(index: number) {
    const s = this.state;
    if (s.phase === 'ended') return;
    const p = s.players[index];
    if (!p || p.finished) {
      this.beginTurn(this.nextIndex(index, 1));
      return;
    }
    s.turnIndex = index;
    s.turnCount += 1;
    if (this.checkStalemate()) return;
    s.turnState = {
      playerId: p.id,
      playsLeft: this.doublePlay(p.id) ? 2 : 1,
      drew: false,
    };
    this.touch();
    this.emit('turn:start', { playerId: p.id });

    // Start-of-turn curse effects
    const toll = this.newestRule(p.id, 'heavy-toll');
    if (toll) {
      const res = this.effectDraw(p.id, 1, toll.creatorId, 'Heavy Toll', toll.uid);
      if (res === 'done') {
        this.emit('curse:tick', {
          playerId: p.id,
          title: 'HEAVY TOLL',
          text: `${p.name} draws 1 card.`,
          style: 'curse',
        });
      }
    }

    const compound = this.newestRule(p.id, 'compound-tax');
    if (compound && !p.finished) {
      const rule = compound;
      rule.data.coins = (rule.data.coins ?? 0) + 1;
      this.emit('curse:tick', {
        playerId: p.id,
        ruleUid: rule.uid,
        title: 'COMPOUND TAX',
        text: `${p.name} gains a coin (${rule.data.coins}/3).`,
        style: 'curse',
        payload: { coins: rule.data.coins },
      });
      if ((rule.data.coins ?? 0) >= 3) {
        rule.data.coins = 0;
        const payments = rule.data.payments ?? 0;
        const amount = 2 + payments;
        rule.data.payments = payments + 1;
        this.emit('curse:tick', {
          playerId: p.id,
          ruleUid: rule.uid,
          title: 'TAX DUE',
          text: `Payment #${payments + 1}: ${p.name} must draw ${amount} cards.`,
          style: 'bad',
        });
        this.effectDraw(p.id, amount, rule.creatorId, 'Compound Tax', rule.uid);
      }
    }

    this.touch();
  }

  /**
   * Nothing has been played for several full rounds (and the draw pile is dry):
   * end the match and rank the remaining players by hand size.
   * This is configurable through options.stalemateRounds.
   */
  private checkStalemate(): boolean {
    const s = this.state;
    if (s.phase !== 'playing') return false;
    if (s.pending) return false;
    const rounds = s.options.stalemateRounds ?? 3;
    const limit = Math.max(4, s.players.length * rounds);
    if (s.turnCount - s.lastPlayedTurn <= limit) return false;
    if (s.deck.length > 0) return false;
    // A playable card still on the table means the game can continue.
    if (this.activePlayers().some((p) => this.hasPlayableMainCard(p.id))) return false;

    const remaining = this.activePlayers().slice().sort((a, b) => {
      if (a.hand.length !== b.hand.length) return a.hand.length - b.hand.length;
      return a.seat - b.seat;
    });
    this.emit('game:stalemate', {
      title: 'STALEMATE',
      text: 'The draw pile is empty and no card can be played. Remaining players are ranked by hand size.',
      style: 'bad',
    });
    this.log('Stalemate — nobody can play and the draw pile is empty.', 'info');
    for (const p of remaining) {
      p.finished = true;
      p.place = s.winners.length + 1;
      s.winners.push({ playerId: p.id, place: p.place });
      this.emit('victory:place', {
        playerId: p.id,
        title: `PLACE #${p.place}`,
        text: `${p.name} placed #${p.place} by hand size.`,
        style: 'info',
        payload: { place: p.place },
      });
    }
    s.phase = 'ended';
    s.pending = null;
    this.emit('game:ended', {
      title: 'MATCH OVER',
      text: s.winners
        .slice()
        .sort((a, b) => a.place - b.place)
        .map((w) => `${w.place}. ${this.player(w.playerId).name}`)
        .join('  •  '),
      style: 'info',
    });
    this.touch();
    return true;
  }

  private endTurn(fromId?: string, extraSkips = 0) {
    const s = this.state;
    if (s.phase === 'ended') return;
    const from = fromId ?? s.turnState.playerId;
    const idx = this.playerIndex(from);
    const base = this.nextIndex(idx, 1 + extraSkips);
    this.beginTurn(base);
  }

  private setTurnTo(playerId: string) {
    const idx = this.playerIndex(playerId);
    if (idx < 0) return;
    this.state.turnIndex = idx;
    this.state.turnState = {
      playerId,
      playsLeft: 0,
      drew: false,
    };
    this.touch();
  }

  // -------------------------------------------------------------------------
  // Legality
  // -------------------------------------------------------------------------
  mainMatch(card: Card, ignoreMatch = false): boolean {
    const s = this.state;
    const def = getCardDef(card.defId);
    if (def.category !== 'number' && def.category !== 'action') return false;
    if (ignoreMatch) return true;
    const top = this.topDef;
    if (!top) return true;
    const color = this.effectiveColor(card);
    if (color === s.activeColor) return true;
    if (def.number !== undefined && top.number !== undefined && def.number === top.number) return true;
    if (def.action && top.action && def.action === top.action) return true;
    return false;
  }

  blockedReason(playerId: string, card: Card): string | null {
    const def = getCardDef(card.defId);
    if (!isPlayableOnMainPile(def)) return null;
    const color = this.effectiveColor(card);
    const freedom = this.hasColorFreedom(playerId);

    // Personal rules take priority over global ones.
    const prison = this.newestRule(playerId, 'color-prison');
    const freezePersonal = this.newestRule(playerId, 'color-freeze');
    const globalFreeze = this.globalRules().find((r) => r.ruleId === 'color-freeze');

    if (!freedom) {
      if (prison && prison.data.color && color === prison.data.color) {
        return `Color Prison: ${prison.data.color} is locked`;
      }
      const freeze = freezePersonal ?? globalFreeze;
      if (freeze && freeze.data.color && color === freeze.data.color) {
        return `Color Freeze: ${freeze.data.color} is frozen`;
      }
    }
    if (this.newestRule(playerId, 'action-lock') && def.category === 'action' && color) {
      return 'Action Lock: you cannot play Action cards';
    }
    if (def.category === 'number' && def.number !== undefined) {
      const lock = this.newestRule(playerId, 'number-lock');
      if (lock && def.number >= 7 && def.number <= 9) {
        return 'Number Lock: 7, 8 and 9 are forbidden';
      }
    }
    return null;
  }

  /**
   * Clears a stale "you may only play the card you drew" lock. This can happen
   * when the drawn card leaves the hand through a steal, swap, trim or chaos
   * effect — without this the turn would be unable to progress.
   */
  private sanitizeTurn() {
    const ts = this.state.turnState;
    if (!ts.drawnCardUid) return;
    const p = this.state.players.find((x) => x.id === ts.playerId);
    if (!p) return;
    if (!p.hand.some((c) => c.uid === ts.drawnCardUid)) {
      delete ts.drawnCardUid;
      ts.drew = false;
      if (ts.playsLeft <= 0) ts.playsLeft = 1;
    }
  }

  canPlayCard(playerId: string, card: Card): boolean {
    const s = this.state;
    if (s.phase !== 'playing' || s.pending) return false;
    if (s.turnState.playerId !== playerId) return false;
    const def = getCardDef(card.defId);
    const ignore = !!s.turnState.ignoreMatchOnce;
    const ts = s.turnState;
    /**
     * Which card the draw left you able to play.
     *
     * Optional, because `drew` is set on paths that never pin a card: a
     * mandatory draw that found nothing, a Lucky Exit, an empty pile. When no
     * card was pinned, `drew` must not lock the whole hand — it used to, and
     * the result was the worst kind of dead end: no card could be played AND
     * pass was refused for not having drawn, so the only way out was to watch
     * the turn hang. `drawnCardUid` still pins the hand when a draw really did
     * decide your move.
     */
    const lockedToDrawn = ts.drew && !!ts.drawnCardUid;
    if (isPlayableOnMainPile(def)) {
      if (ts.playsLeft <= 0) return false;
      if (lockedToDrawn && ts.drawnCardUid !== card.uid) return false;
      if (!this.mainMatch(card, ignore)) return false;
      if (this.blockedReason(playerId, card)) return false;
      return true;
    }
    if (ts.playsLeft <= 0) return false;
    if (lockedToDrawn) return false;
    return true;
  }

  hasPlayableMainCard(playerId: string): boolean {
    const p = this.player(playerId);
    return p.hand.some((c) => {
      const def = getCardDef(c.defId);
      if (!isPlayableOnMainPile(def)) return false;
      return this.mainMatch(c) && !this.blockedReason(playerId, c);
    });
  }

  // -------------------------------------------------------------------------
  // Draw helpers
  // -------------------------------------------------------------------------
  private drawFromDeck(playerId: string, count = 1, drawnBy?: string): Card[] {
    const p = this.player(playerId);
    const out: Card[] = [];
    for (let i = 0; i < count; i++) {
      const c = this.state.deck.pop();
      if (!c) break;
      p.hand.push(c);
      this.tintIfGoblin(c, playerId);
      out.push(c);
      this.onPlayerDrew(playerId, drawnBy);
    }
    return out;
  }

  private onPlayerDrew(playerId: string, drawnBy?: string) {
    // The Leech: creator of the curse gains a generated card whenever the target draws.
    for (const rule of this.ruleList(playerId, 'the-leech')) {
      const creator = this.state.players.find((pl) => pl.id === rule.creatorId);
      if (!creator || creator.finished) continue;
      const card = this.randomCard();
      creator.hand.push(card);
      this.emit('curse:tick', {
        playerId: creator.id,
        ruleUid: rule.uid,
        title: 'THE LEECH',
        text: `${creator.name} receives a random card.`,
        style: 'curse',
      });
    }
    // Wanted: first opponent who makes the target draw gets a bounty card.
    // A Draw Two names its sender; otherwise it is whoever's turn it is.
    const hunterId = drawnBy ?? this.state.turnState.playerId;
    const wanted = this.ruleList(playerId, 'wanted')[0];
    if (wanted && hunterId !== playerId) {
      const hunter = this.state.players.find((p) => p.id === hunterId);
      if (hunter && hunter.id !== playerId && !hunter.finished) {
        hunter.hand.push(this.randomCard());
        this.emit('curse:tick', {
          playerId: hunter.id,
          ruleUid: wanted.uid,
          title: 'WANTED · BOUNTY PAID',
          text: `${hunter.name} receives a bounty card. The curse is spent.`,
          style: 'curse',
        });
        this.removeRule(wanted.uid, 'bounty paid');
      }
    }
  }

  /**
   * Draws `count` cards for an effect. Returns 'failed' when the draw pile cannot
   * satisfy the effect, which triggers Effect Breakdown against the creator.
   */
  private effectDraw(
    playerId: string,
    count: number,
    creatorId: string | undefined,
    label: string,
    sourceRuleUid?: string,
    sourceCardUid?: string,
    drawnBy?: string,
  ): 'done' | 'failed' | 'blocked' {
    if (count <= 0) return 'done';
    let amount = count;
    if (this.hasRule(playerId, 'draw-guard')) amount = Math.max(0, amount - 1);
    if (amount === 0) {
      this.emit('effect:blocked', {
        playerId,
        title: 'DRAW GUARD',
        text: `${this.player(playerId).name} reduces the draw to 0.`,
        style: 'reward',
      });
      return 'blocked';
    }
    if (this.state.deck.length < amount) {
      this.effectBreakdown(creatorId ?? playerId, label, sourceRuleUid, sourceCardUid);
      return 'failed';
    }
    const cards = this.drawFromDeck(playerId, amount, drawnBy);
    this.emit('draw:cards', {
      playerId,
      title: label.toUpperCase(),
      text: `${this.player(playerId).name} draws ${cards.length} card${cards.length === 1 ? '' : 's'}.`,
      style: 'info',
      payload: { from: 'deck', toId: playerId, count: cards.length },
    });
    return 'done';
  }

  // -------------------------------------------------------------------------
  // Effect breakdown
  // -------------------------------------------------------------------------
  effectBreakdown(
    creatorId: string | undefined,
    label: string,
    sourceRuleUid?: string,
    sourceCardUid?: string,
  ) {
    const creator = this.state.players.find((p) => p.id === creatorId);
    // 1. stop the effect / remove its influence
    if (sourceRuleUid) {
      this.removeRule(sourceRuleUid, 'effect breakdown');
    }
    // 2-4. announce the shatter
    this.emit('effect:breakdown', {
      playerId: creator?.id,
      cardUid: sourceCardUid,
      title: 'EFFECT BROKEN',
      text: `${label} could not continue.`,
      style: 'bad',
      payload: { label, creatorId: creator?.id ?? null },
    });
    this.log(`Effect Breakdown — ${label} could not continue.`, 'chaos');

    if (!creator || creator.finished) {
      this.touch();
      return;
    }
    // 5-7. punish the original creator with 1–10 random cards
    const amount = 1 + this.rng.int(10);
    const cards: Card[] = [];
    for (let i = 0; i < amount; i++) cards.push(this.randomCard());
    creator.hand.push(...cards);
    this.emit('effect:punish', {
      playerId: creator.id,
      title: 'BREAKDOWN PUNISHMENT',
      text: `${creator.name} receives ${amount} random card${amount === 1 ? '' : 's'}.`,
      style: 'bad',
      payload: { amount },
    });
    this.log(
      `${creator.name} is punished for the failed effect: ${amount} random cards generated.`,
      'curse',
    );
    this.touch();
  }

  // -------------------------------------------------------------------------
  // Random card generation (independent of the draw pile)
  // -------------------------------------------------------------------------
  randomCard(category?: 'number' | 'action' | 'rule' | 'chaos'): Card {
    let cat = category;
    if (!cat) {
      const roll = this.rng.int(100);
      if (roll < 50) cat = 'number';
      else if (roll < 75) cat = 'action';
      else if (roll < 90) cat = 'rule';
      else cat = 'chaos';
    }
    let pool = buildBaseDeck('extended').filter((d) => d.category === cat);
    if (cat === 'rule') {
      const available = pool.filter((d) => {
        const id = d.ruleId!;
        const def = RULE_DEFS[id];
        if (def.scope === 'global' && this.state.rules.some((r) => r.ruleId === id)) return false;
        return true;
      });
      if (available.length) pool = available;
    }
    if (this.state.blackActive) {
      pool = [...pool, ...SHADOW_PACK.filter((d) => d.category === cat)];
    }
    const def = pool[this.rng.int(pool.length)];
    return this.makeCard(def.id);
  }

  // -------------------------------------------------------------------------
  // Rules
  // -------------------------------------------------------------------------
  private addRule(opts: {
    cardUid: string;
    ruleId: RuleId;
    creatorId: string;
    targetIds: string[];
    data?: ActiveRule['data'];
    avoidShield?: boolean;
    reflected?: boolean;
  }): ActiveRule | null {
    const def = RULE_DEFS[opts.ruleId];
    const creator = this.state.players.find((p) => p.id === opts.creatorId);
    const targets = opts.targetIds.filter((id) => {
      const t = this.state.players.find((p) => p.id === id);
      return t && !t.finished;
    });

    // Shield stops effects aimed at its owner; a table-wide Curse is not aimed.
    if (def.negative && def.scope === 'player' && !opts.avoidShield) {
      const exposed = targets.filter((id) => !this.shieldAbsorbs(id, def.name));
      if (!exposed.length) return null;
      targets.length = 0;
      targets.push(...exposed);
    }

    this.state.ruleSeq += 1;
    const rule: ActiveRule = {
      uid: this.nextUid(),
      cardUid: opts.cardUid,
      defId: `r:${opts.ruleId}`,
      ruleId: opts.ruleId,
      creatorId: opts.creatorId,
      creatorName: creator?.name ?? 'Someone',
      targetIds: [...targets],
      data: { ...(opts.data ?? {}) },
      createdAt: Date.now(),
      seq: this.state.ruleSeq,
    };
    this.state.rules.push(rule);
    // Dark Curse activates the shadow pack
    if (opts.ruleId === 'dark-curse') this.activateDarkCurse(rule);
    if (opts.ruleId === 'goblins-touch') this.applyGoblinsTouch(rule);

    this.emit('rule:activated', {
      ruleUid: rule.uid,
      playerId: opts.creatorId,
      title: 'RULE ACTIVATED',
      text: `${def.name} — ${def.scope === 'global' ? 'affects everyone' : targets.map((t) => this.player(t).name).join(', ')}`,
      style: def.kind === 'curse' ? 'curse' : 'reward',
      payload: { ruleId: opts.ruleId, targetIds: rule.targetIds },
    });
    this.log(`${def.name} activated by ${creator?.name ?? 'someone'}.`, def.kind === 'curse' ? 'curse' : 'reward');

    // Mirror Curse reflects negative effects onto their creator, once.
    if (def.negative && !opts.reflected) {
      for (const id of rule.targetIds) {
        if (opts.ruleId === 'mirror-curse') break;
        const mirror = this.ruleList(id, 'mirror-curse').find((m) => m.uid !== rule.uid);
        if (!mirror) continue;
        if (opts.creatorId === id) continue;
        if (mirror.data.usesLeft === 0) continue;
        mirror.data.usesLeft = 0;
        this.emit('curse:tick', {
          playerId: opts.creatorId,
          ruleUid: mirror.uid,
          title: 'MIRROR CURSE',
          text: `${def.name} is reflected onto ${creator?.name ?? 'its creator'}.`,
          style: 'curse',
        });
        this.addRule({
          cardUid: opts.cardUid,
          ruleId: opts.ruleId,
          creatorId: id,
          targetIds: [opts.creatorId],
          data: { ...rule.data, reflected: true } as ActiveRule['data'],
          avoidShield: true,
          reflected: true,
        });
        break;
      }
    }

    this.touch();
    return rule;
  }

  /** Spend one of the player's Shields on an effect, if they have one. */
  private shieldAbsorbs(playerId: string, label: string): boolean {
    const shield = this.ruleList(playerId, 'shield')[0];
    if (!shield) return false;
    this.removeRule(shield.uid, 'blocked an effect');
    this.emit('effect:blocked', {
      playerId,
      title: 'SHIELD',
      text: `${this.player(playerId).name}'s Shield blocked ${label}.`,
      style: 'reward',
    });
    this.log(`A Shield blocked ${label}.`, 'reward');
    return true;
  }

  removeRule(uid: string, reason = 'removed') {
    const idx = this.state.rules.findIndex((r) => r.uid === uid);
    if (idx < 0) return;
    const [rule] = this.state.rules.splice(idx, 1);
    const def = RULE_DEFS[rule.ruleId];
    // BLACK stays open until the last Dark Curse is gone.
    if (rule.ruleId === 'dark-curse' && !this.state.rules.some((r) => r.ruleId === 'dark-curse')) {
      this.deactivateDarkCurse();
    }
    if (rule.ruleId === 'goblins-touch') {
      // Only this curse's victims lose the green: another Goblin's Touch aimed
      // at someone else must survive it.
      const stillCursed = this.state.rules
        .filter((r) => r.ruleId === 'goblins-touch')
        .flatMap((r) => r.targetIds);
      const release = rule.targetIds.filter((id) => !stillCursed.includes(id));
      this.clearGoblinsTouchFor(release);
      if (release.length) {
        this.emit('curse:goblin-end', {
          title: "GOBLIN'S TOUCH ENDED",
          text: 'Their cards return to their printed colours.',
          style: 'info',
        });
        this.log("Goblin's Touch ended — printed colours restored.", 'curse');
      }
    }
    this.emit('rule:destroyed', {
      ruleUid: rule.uid,
      title: 'RULE DESTROYED',
      text: `${def.name} — ${reason}`,
      style: def.kind === 'curse' ? 'curse' : 'reward',
      payload: { ruleId: rule.ruleId, reason },
    });
    this.log(`${def.name} removed (${reason}).`, def.kind === 'curse' ? 'curse' : 'reward');
    this.touch();
  }

  private activateDarkCurse(rule: ActiveRule) {
    if (this.state.blackActive) return;
    this.state.blackActive = true;
    const cards = SHADOW_PACK.map((d) => this.makeCard(d.id));
    this.state.deck.push(...this.rng.shuffle(cards));
    // also shuffle a little so they are not all at the bottom
    this.state.deck = this.rng.shuffle(this.state.deck);
    this.emit('chaos:dark', {
      ruleUid: rule.uid,
      title: 'DARK CURSE',
      text: 'BLACK is now a colour. The Shadow Pack has entered the draw pile.',
      style: 'curse',
    });
    this.log('Dark Curse — Shadow Pack shuffled into the draw pile.', 'curse');
  }

  private deactivateDarkCurse() {
    if (!this.state.blackActive) return;
    const policy = this.state.policy;
    if (policy.removeUndrawnShadow) {
      this.state.deck = this.state.deck.filter(
        (c) => !getCardDef(c.defId).shadow,
      );
    }
    if (policy.convertBlackInHands) {
      for (const p of this.state.players) {
        p.hand = p.hand.map((c) => {
          const def = getCardDef(c.defId);
          if (def.color !== 'black') return c;
          const replacement = this.replacementForBlack(def);
          return this.makeCard(replacement);
        });
      }
    }
    if (policy.revertCentralBlack && this.state.activeColor === 'black') {
      this.state.activeColor = this.state.lastStandardColor;
    }
    this.state.blackActive = false;
    this.emit('chaos:undark', {
      title: 'SHADOW PACK REMOVED',
      text: 'Dark Curse lifted. Black cards fade back into the four colours.',
      style: 'info',
    });
    this.log('Dark Curse lifted — Shadow Pack removed.', 'curse');
  }

  private replacementForBlack(def: CardDef): string {
    const color = STANDARD_COLORS[this.rng.int(STANDARD_COLORS.length)];
    if (def.category === 'number') {
      const number = def.number ?? 0;
      const candidates = buildBaseDeck('extended').filter(
        (d) => d.category === 'number' && d.color === color && d.number === number,
      );
      if (candidates.length) return candidates[0].id;
      return buildBaseDeck('extended').find((d) => d.category === 'number' && d.color === color)!.id;
    }
    const action = def.action!;
    const candidates = buildBaseDeck('extended').filter(
      (d) => d.category === 'action' && d.color === color && d.action === action,
    );
    if (candidates.length) return candidates[0].id;
    return buildBaseDeck('extended').find((d) => d.category === 'action' && d.action === action)!.id;
  }

  /**
   * Goblin's Touch is aimed, not global.
   *
   * It used to green every hand at the table, which made "who do you curse?"
   * meaningless — the card did the same thing whoever you were thinking of.
   * Now it lands on one player (or on yourself), and the tint is stored with
   * that player's cards so it can be lifted again when the curse leaves.
   */
  private applyGoblinsTouch(rule: ActiveRule) {
    for (const id of rule.targetIds) {
      const p = this.state.players.find((x) => x.id === id);
      if (!p) continue;
      for (const c of p.hand) this.tintOne(c);
    }
    const names = rule.targetIds
      .map((id) => this.state.players.find((x) => x.id === id)?.name ?? 'someone')
      .join(', ');
    this.emit('curse:goblin', {
      ruleUid: rule.uid,
      playerId: rule.targetIds[0],
      title: "GOBLIN'S TOUCH",
      text: `Every coloured card ${names} holds is now GREEN.`,
      style: 'curse',
    });
    this.log(`Goblin's Touch — ${names}'s coloured cards are now GREEN.`, 'curse');
  }

  /** Green a single card, if it is the kind Goblin's Touch touches. */
  private tintOne(c: Card) {
    const def = getCardDef(c.defId);
    if (
      (def.category === 'number' || def.category === 'action') &&
      def.color &&
      def.color !== 'black'
    ) {
      c.tint = 'green';
    }
  }

  /** Lift the green from the named players only, leaving any other curse alone. */
  private clearGoblinsTouchFor(targetIds: string[]) {
    for (const id of targetIds) {
      const p = this.state.players.find((x) => x.id === id);
      if (!p) continue;
      for (const c of p.hand) {
        if (c.tint === 'green') delete c.tint;
      }
    }
  }

  /** Called when a card arrives in a hand while Goblin's Touch is active. */
  private tintIfGoblin(card: Card, playerId?: string) {
    const cursed = this.state.rules.some(
      (r) =>
        r.ruleId === 'goblins-touch' &&
        (playerId === undefined || r.targetIds.includes(playerId)),
    );
    if (!cursed) return;
    this.tintOne(card);
  }

  // -------------------------------------------------------------------------
  // Playing cards
  // -------------------------------------------------------------------------
  playCard(
    playerId: string,
    cardUid: string,
    opts: { color?: Color; targetId?: string; cards?: string[] } = {},
  ): ActionResult {
    const s = this.state;
    if (s.phase !== 'playing') return { ok: false, error: 'Match has ended' };
    if (s.pending) return { ok: false, error: 'Resolve the current prompt first' };
    if (s.turnState.playerId !== playerId) return { ok: false, error: 'Not your turn' };
    this.sanitizeTurn();
    const p = this.player(playerId);
    const idx = p.hand.findIndex((c) => c.uid === cardUid);
    if (idx < 0) return { ok: false, error: 'Card not in hand' };
    const card = p.hand[idx];
    const def = getCardDef(card.defId);
    if (!this.canPlayCard(playerId, card)) {
      return { ok: false, error: this.blockedReason(playerId, card) ?? 'That card cannot be played now' };
    }

    p.hand.splice(idx, 1);
    s.lastPlayedTurn = s.turnCount;
    const played: Card = { uid: card.uid, defId: card.defId }; // tint stripped: pile shows printed colour
    s.discard.push(played);
    s.turnState.playsLeft -= 1;
    delete s.turnState.ignoreMatchOnce;

    if (isPlayableOnMainPile(def)) {
      this.setActiveColor(def);
      s.turnState.actionPlayed = def.category === 'action';
      this.emit('card:played', {
        playerId,
        cardUid: played.uid,
        defId: def.id,
        payload: { from: 'hand', fromId: playerId, to: 'discard' },
        title: def.category === 'action' ? 'ACTION ACTIVATED' : undefined,
        text:
          def.category === 'action'
            ? `${def.name} — ${ACTION_TEXT[def.action!]}`
            : undefined,
        style: 'info',
      });
      this.log(`${p.name} played ${def.name}${def.color ? ` (${def.color})` : ''}.`);

      const outcome = this.resolveActionCard(playerId, def.action, card.uid, opts);
      if (outcome === 'await-choice') return { ok: true };
    } else if (def.category === 'rule') {
      const ruleId = def.ruleId!;
        const resolved = this.resolveRuleActivation(playerId, ruleId, played.uid, opts);
      if (resolved === 'await-choice') return { ok: true };
    } else {
      const chaosId = def.chaosId!;
      const resolved = this.resolveChaos(playerId, chaosId, played.uid, opts);
      if (resolved === 'await-choice') return { ok: true };
    }

    return this.finishPlay(playerId);
  }

  private setActiveColor(def: CardDef) {
    if (!def.color) return;
    this.state.activeColor = def.color;
    if (def.color !== 'black') this.state.lastStandardColor = def.color;
  }

  /** Action Tax: after an Action card, every other player draws one. */
  private applyActionTax(playerId: string) {
    const tax = this.globalRules().find((r) => r.ruleId === 'action-tax');
    if (!tax) return;
    for (const o of this.activePlayers()) {
      if (o.id === playerId) continue;
      // a failed draw has already shattered the tax: stop collecting
      if (this.effectDraw(o.id, 1, tax.creatorId, 'Action Tax', tax.uid) === 'failed') break;
    }
  }

  /**
   * Draw Two hands the turn straight to the victim and never reaches
   * `finishPlay`, so the win and the tax are settled here.
   */
  private settleDrawTwo(playerId: string) {
    const p = this.player(playerId);
    if (!p.finished && p.hand.length === 0) this.checkVictory(playerId);
    if (this.state.phase !== 'ended') this.applyActionTax(playerId);
  }

  /** The Draw Two cards this player is actually allowed to stack. */
  private stackableDrawTwos(playerId: string): string[] {
    return this.player(playerId)
      .hand.filter(
        (c) => getCardDef(c.defId).action === 'draw2' && !this.blockedReason(playerId, c),
      )
      .map((c) => c.uid);
  }

  private openDrawTwo(victim: string, fromId: string, amount: number) {
    const options = this.stackableDrawTwos(victim);
    this.setPending({
      type: 'draw2-response',
      playerId: victim,
      amount,
      fromId,
      canRespond: options.length > 0,
      options,
    });
    this.setTurnTo(victim);
  }

  /** Handles effects that fire after a main-pile card was successfully played. */
  private resolveActionCard(
    playerId: string,
    action: ActionKind | undefined,
    cardUid: string,
    opts: { color?: Color; targetId?: string; cards?: string[] },
  ): 'resolved' | 'await-choice' {
    if (!action) return 'resolved';
    const s = this.state;

    if (action === 'skip') {
      this.emit('action:skip', {
        playerId,
        title: 'SKIP',
        text: `${this.player(this.nextPlayerId(playerId)).name} loses their turn.`,
        style: 'info',
      });
      s.turnState.extraSkips = 1;
      return 'resolved';
    }

    if (action === 'reverse') {
      s.direction = s.direction === 1 ? -1 : 1;
      this.emit('action:reverse', {
        playerId,
        title: 'REVERSE',
        text: `Playing direction is now ${s.direction === 1 ? 'clockwise' : 'counter-clockwise'}.`,
        style: 'info',
      });
      this.log(`Direction reversed (${s.direction === 1 ? 'clockwise' : 'counter-clockwise'}).`);
      const tax = this.newestRule(playerId, 'reverse-tax');
      if (tax) {
        this.effectDraw(playerId, 1, tax.creatorId, 'Reverse Tax', tax.uid);
      }
      return 'resolved';
    }

    if (action === 'draw2') {
      const victim = this.nextPlayerId(playerId);
      this.settleDrawTwo(playerId);
      if (this.state.phase === 'ended') return 'await-choice';
      this.openDrawTwo(victim, playerId, 2);
      this.emit('action:draw2', {
        playerId: victim,
        title: 'DRAW TWO',
        text: `${this.player(victim).name} must respond with a Draw Two or draw 2.`,
        style: 'info',
      });
      return 'await-choice';
    }

    // swap / steal need a target.
    const others = this.activePlayers().filter((o) => o.id !== playerId);
    if (!others.length) return 'resolved';
    if (this.isWinningCard(playerId)) {
      /**
       * The player has just gone out with an exchange card.
       *
       * This used to resolve silently — an exchange was skipped because it was
       * "optional", which read as a bug and also meant the exchange simply
       * never happened. It now happens: the win is settled first, so the empty
       * hand cannot be swapped away, and then the rest of the table exchanges
       * among themselves. That is the only reading where the card does what it
       * says without stealing the win from the player who just earned it.
       */
      this.deferExchange(playerId, action, cardUid);
      return 'resolved';
    }
    const candidates = others.filter((o) => !this.hasRule(o.id, 'anti-theft') && o.hand.length > 0);
    if (!candidates.length) {
      this.emit('effect:blocked', {
        playerId,
        title: 'NO VALID TARGET',
        text: `${action === 'swap' ? 'Swap Hands' : 'Steal One'} found no unprotected target.`,
        style: 'info',
      });
      return 'resolved';
    }
    /**
     * Was a target actually named?
     *
     * This used to test `opts.targetId && …`, so a player with exactly one
     * valid opponent who clicked Swap Hands without also naming them fell
     * through to a "choose a target" prompt for a choice with a single answer —
     * the card looked like it had fizzled. The single valid target is the
     * choice; take it.
     */
    const chosenTarget =
      opts.targetId && candidates.some((c) => c.id === opts.targetId)
        ? opts.targetId
        : candidates.length === 1
          ? candidates[0].id
          : undefined;
    if (chosenTarget) {
      if (action === 'steal') {
        // A target alone is not enough any more: the card to take is chosen.
        return this.askForStealCard(playerId, chosenTarget, cardUid);
      }
      this.applySwapOrSteal(playerId, action, chosenTarget, cardUid);
      return 'resolved';
    }
    this.setPending({
      type: 'choose-target',
      playerId,
      effect: action,
      sourceCardUid: cardUid,
      candidates: candidates.map((c) => c.id),
      reason: action === 'swap' ? 'Choose who to swap hands with' : 'Choose who to steal from',
    });
    return 'await-choice';
  }

  /**
   * Is the card just played this player's last? (i.e. they have gone out)
   *
   * True whether or not the win is granted yet: a blocked victory puts a card
   * back in the hand, and this is only about "the hand is empty right now".
   */
  private isWinningCard(playerId: string): boolean {
    const p = this.player(playerId);
    return p.hand.length === 0 && !p.finished;
  }

  /**
   * An exchange played as the final card.
   *
   * The player is out; their empty hand must not travel, so they are left alone
   * and the *other* live players exchange — the same swap the card promises,
   * with the winner already holding first place.
   */
  private deferExchange(playerId: string, action: ActionKind, cardUid?: string) {
    /**
     * A swap needs two people to trade with; a steal needs one to take from.
     *
     * This used to require two for both, so a three-player table where the last
     * card was a Steal One got "nobody left to steal from" while an opponent was
     * sitting there with a full hand.
     */
    const others = this.activePlayers().filter((o) => o.id !== playerId && !o.finished);
    const need = action === 'swap' ? 2 : 1;
    if (others.length < need) {
      this.emit('effect:blocked', {
        playerId,
        title: 'NO EXCHANGE',
        text: `Nobody left to ${action === 'swap' ? 'swap with' : 'steal from'} — the win stands.`,
        style: 'info',
      });
      return;
    }
    if (action === 'swap') {
      // Rotate the hands of everyone still playing, one seat along. The winner's
      // empty hand stays with the winner.
      const dir = this.state.direction;
      const ordered = [...others].sort((a, b) => (dir === 1 ? a.seat - b.seat : b.seat - a.seat));
      const hands = ordered.map((o) => o.hand);
      ordered.forEach((o, i) => {
        o.hand = hands[(i - 1 + hands.length) % hands.length];
      });
      for (const o of ordered) for (const c of o.hand) this.tintIfGoblin(c, o.id);
      this.emit('action:swap', {
        playerId,
        title: 'SWAP HANDS',
        text: `${this.player(playerId).name} went out — the rest of the table swapped hands.`,
        style: 'info',
        cardUid,
      });
      this.log(`${this.player(playerId).name} finished with Swap Hands; the remaining players swapped.`, 'info');
    } else {
      // Steal: the winner must not take the card — that would un-win them. The
      // card moves between the players still in the match instead, richest to
      // poorest, so the effect is visible without touching the placed player.
      const byHand = [...others].sort((a, b) => b.hand.length - a.hand.length);
      const from = byHand[0];
      const to = byHand[byHand.length - 1];
      if (!from.hand.length || from.id === to.id) return;
      const i = this.rng.int(from.hand.length);
      const [stolen] = from.hand.splice(i, 1);
      to.hand.push(stolen);
      this.tintIfGoblin(stolen, to.id);
      this.emit('action:steal', {
        playerId,
        title: 'STEAL ONE',
        text: `${this.player(playerId).name} went out — ${to.name} took a card from ${from.name}.`,
        style: 'info',
        cardUid,
        payload: { fromId: from.id, toId: to.id },
      });
      this.log(`${this.player(playerId).name} finished with Steal One; ${to.name} took a card from ${from.name}.`, 'info');
    }
  }

  /** Open the "pick a card out of their hand" prompt for a Steal One. */
  private askForStealCard(
    playerId: string,
    targetId: string,
    cardUid?: string,
  ): 'await-choice' | 'resolved' {
    const t = this.player(targetId);
    if (!t.hand.length) return 'resolved';
    this.setPending({
      type: 'choose-hand-card',
      playerId,
      effect: 'steal',
      sourceCardUid: cardUid,
      targetId,
      count: t.hand.length,
      reason: `Pick a card from ${t.name}'s hand — you cannot see which is which`,
    });
    return 'await-choice';
  }

  /**
   * Take the card at `index` out of the victim's hand.
   *
   * The index is all the client sends: it never sees the other hand, so the
   * choice is genuinely blind. Out of range is clamped rather than thrown — a
   * stale prompt must still complete the steal.
   */
  stealCardAt(playerId: string, targetId: string, index: number, cardUid?: string): ActionResult {
    const p = this.player(playerId);
    const t = this.player(targetId);
    if (!t.hand.length) return { ok: false, error: 'That hand is empty' };
    if (this.hasRule(targetId, 'anti-theft')) {
      this.emit('effect:blocked', {
        playerId: targetId,
        title: 'ANTI-THEFT',
        text: `${t.name} is protected.`,
        style: 'reward',
      });
      return { ok: true };
    }
    const i = Math.max(0, Math.min(t.hand.length - 1, Math.floor(index)));
    const [stolen] = t.hand.splice(i, 1);
    p.hand.push(stolen);
    this.tintIfGoblin(stolen, p.id);
    this.emit('action:steal', {
      playerId,
      title: 'STEAL ONE',
      text: `${p.name} picked a card out of ${t.name}'s hand.`,
      style: 'info',
      cardUid,
      payload: { from: 'hand', fromId: t.id, toId: p.id, index: i, faceDown: true },
    });
    this.log(`${p.name} stole the card ${p.name} chose from ${t.name}.`);
    this.touch();
    return { ok: true };
  }

  private applySwapOrSteal(playerId: string, action: ActionKind, targetId: string, cardUid?: string) {
    const p = this.player(playerId);
    const t = this.player(targetId);
    if (this.hasRule(targetId, 'anti-theft')) {
      this.emit('effect:blocked', {
        playerId: targetId,
        title: 'ANTI-THEFT',
        text: `${t.name} is protected.`,
        style: 'reward',
      });
      return;
    }
    if (action === 'swap') {
      const tmp = p.hand;
      p.hand = t.hand;
      t.hand = tmp;
      this.emit('action:swap', {
        playerId,
        title: 'SWAP HANDS',
        text: `${p.name} swapped hands with ${t.name}.`,
        style: 'info',
        cardUid,
        payload: { fromId: p.id, toId: t.id, hands: true },
      });
      this.log(`${p.name} swapped hands with ${t.name}.`);
    } else {
      if (!t.hand.length) return;
      const i = this.rng.int(t.hand.length);
      const [stolen] = t.hand.splice(i, 1);
      p.hand.push(stolen);
      this.emit('action:steal', {
        playerId,
        title: 'STEAL ONE',
        text: `${p.name} stole a random card from ${t.name}.`,
        style: 'info',
        cardUid,
      });
      this.log(`${p.name} stole one random card from ${t.name}.`);
    }
    // newly acquired cards obey Goblin's Touch
    for (const c of p.hand) this.tintIfGoblin(c, p.id);
    this.touch();
  }

  private resolveRuleActivation(
    playerId: string,
    ruleId: RuleId,
    cardUid: string,
    opts: { color?: Color; targetId?: string },
  ): 'resolved' | 'await-choice' {
    const def = RULE_DEFS[ruleId];
    const p = this.player(playerId);
    if (def.scope === 'global') {
      const data: ActiveRule['data'] = {};
      if (def.needs === 'color') {
        const color = opts.color && STANDARD_COLORS.includes(opts.color as StandardColor)
          ? (opts.color as StandardColor)
          : this.rng.pick(STANDARD_COLORS);
        data.color = color;
      }
      this.addRule({
        cardUid,
        ruleId,
        creatorId: playerId,
        targetIds: this.state.players.map((x) => x.id),
        data,
      });
      return 'resolved';
    }

    const others = this.activePlayers();
    if (!def.needs.startsWith('target')) {
      this.addRule({ cardUid, ruleId, creatorId: playerId, targetIds: [playerId] });
      return 'resolved';
    }

    let targetId = opts.targetId;
    if (targetId && !others.some((o) => o.id === targetId)) targetId = undefined;
    if (!targetId) {
      // Default target when not supplied: a random opponent (keeps bots & tests moving)
      const pool = others.filter((o) => o.id !== playerId);
      targetId = (pool.length ? this.rng.pick(pool) : p).id;
    }

    const data: ActiveRule['data'] = {};
    if (def.needs === 'target+color') {
      data.color =
        opts.color && STANDARD_COLORS.includes(opts.color as StandardColor)
          ? (opts.color as StandardColor)
          : this.rng.pick(STANDARD_COLORS);
    }
    this.addRule({
      cardUid,
      ruleId,
      creatorId: playerId,
      targetIds: [targetId],
      data,
    });
    return 'resolved';
  }

  // -------------------------------------------------------------------------
  // Chaos
  // -------------------------------------------------------------------------
  private resolveChaos(
    playerId: string,
    chaosId: ChaosId,
    cardUid: string,
    opts: { targetId?: string; cards?: string[]; rewardUid?: string; curseUid?: string },
  ): 'resolved' | 'await-choice' {
    const s = this.state;
    const p = this.player(playerId);
    switch (chaosId) {
      case 'rule-apocalypse': {
        const rules = [...s.rules];
        for (const r of rules) this.removeRule(r.uid, 'Rule Apocalypse');
        this.emit('chaos:apocalypse', {
          title: 'RULE APOCALYPSE',
          text: 'Every active Curse and Reward shatters.',
          style: 'chaos',
        });
        return 'resolved';
      }
      case 'total-exchange': {
        /**
         * Players still live. A player who has already gone out is not part of
         * the rotation: including them put the played card into their empty
         * hand, which is exactly the "a placed player got a hand back" bug —
         * they finished with Total Exchange and then held seven cards.
         */
        const active = this.activePlayers().filter(
          (o) => !o.finished && !this.hasRule(o.id, 'anti-theft'),
        );
        if (active.length < 2) {
          this.emit('effect:blocked', {
            title: 'NO EXCHANGE',
            text: 'Anti-Theft or an empty table stopped the exchange.',
            style: 'info',
          });
          return 'resolved';
        }
        const dir = s.direction;
        const ordered = [...active].sort((a, b) =>
          dir === 1 ? a.seat - b.seat : b.seat - a.seat,
        );
        // Somebody may already hold their last card when the exchange fires.
        // Handing that empty hand (or the last card) around the table must not
        // decide a placing by accident: settle whoever the rotation would have
        // finished *before* it rotates, so the win stays with the player who
        // earned it.
        for (const o of ordered) {
          if (o.hand.length === 0) this.checkVictory(o.id);
        }
        if (s.phase === 'ended') return 'resolved';
        /**
         * The played card is still sitting on the discard pile here, and the
         * rotation would hand it straight back to whoever last held it — the
         * player who just went out got their own card back as a new hand of
         * seven. Only the hands of players still in the match travel.
         */
        const live = ordered.filter((o) => !o.finished);
        if (live.length < 2) return 'resolved';
        const hands = live.map((o) => o.hand);
        live.forEach((o, i) => {
          o.hand = hands[(i - 1 + hands.length) % hands.length];
        });
        this.emit('chaos:exchange', {
          title: 'TOTAL EXCHANGE',
          text: 'Every active player passed their hand to the next player.',
          style: 'chaos',
          // Each hand moved one seat along the direction of play.
          payload: {
            from: 'hands',
            moves: live.map((o, i) => ({
              fromId: o.id,
              toId: live[(i + 1) % live.length].id,
              count: o.hand.length,
            })),
          },
        });
        this.log('Total Exchange — hands rotated around the table.', 'chaos');
        // hands changed owners: each card obeys the new holder's curses
        for (const o of live) for (const c of o.hand) this.tintIfGoblin(c, o.id);
        return 'resolved';
      }
      case 'mass-draw': {
        const opponents = this.activePlayers().filter((o) => o.id !== playerId);
        this.emit('chaos:massdraw', {
          title: 'MASS DRAW',
          text: `${opponents.length} opponents draw 2 cards.`,
          style: 'chaos',
        });
        for (const o of opponents) {
          if (o.finished || this.shieldAbsorbs(o.id, 'Mass Draw')) continue;
          this.effectDraw(o.id, 2, playerId, 'Mass Draw', undefined, cardUid);
        }
        return 'resolved';
      }
      case 'random-fate': {
        const opponents = this.activePlayers().filter((o) => o.id !== playerId);
        if (!opponents.length) return 'resolved';
        if (opts.targetId && opponents.some((o) => o.id === opts.targetId)) {
          this.applyRandomFate(opts.targetId);
          return 'resolved';
        }
        this.setPending({
          type: 'choose-target',
          playerId,
          effect: 'random-fate',
          sourceCardUid: cardUid,
          candidates: opponents.map((o) => o.id),
          reason: 'Choose an opponent to receive 1–5 random cards',
        });
        return 'await-choice';
      }
      case 'curse-storm': {
        const opponents = this.activePlayers().filter((o) => o.id !== playerId);
        for (const o of opponents) {
          const ruleId = this.randomCurseId();
          if (!ruleId) continue;
          const needsColor = RULE_DEFS[ruleId].needs.includes('color');
          this.addRule({
            cardUid,
            ruleId,
            creatorId: playerId,
            targetIds: [o.id],
            data: needsColor ? { color: this.rng.pick(STANDARD_COLORS) } : {},
          });
        }
        this.emit('chaos:storm', {
          title: 'CURSE STORM',
          text: 'Every opponent received a random Curse.',
          style: 'chaos',
        });
        this.log('Curse Storm — random curses rained on every opponent.', 'chaos');
        return 'resolved';
      }
      case 'clean-slate': {
        const curses = s.rules.filter(
          (r) => r.targetIds.includes(playerId) && RULE_DEFS[r.ruleId].kind === 'curse',
        );
        for (const r of curses) this.removeRule(r.uid, 'Clean Slate');
        this.emit('chaos:slate', {
          title: 'CLEAN SLATE',
          text: `${p.name} removed all Curses affecting them.`,
          style: 'chaos',
        });
        this.log(`Clean Slate — ${curses.length} curse(s) removed.`, 'chaos');
        return 'resolved';
      }
      case 'hand-trim': {
        if (opts.cards && opts.cards.length) {
          const toDiscard = p.hand.filter((c) => opts.cards!.includes(c.uid)).slice(0, 3);
          if (toDiscard.length) {
            p.hand = p.hand.filter((c) => !opts.cards!.includes(c.uid));
            s.discard.unshift(...toDiscard.map((c) => ({ uid: c.uid, defId: c.defId })));
            this.emit('chaos:trim', {
              playerId,
              title: 'HAND TRIM',
              text: `${toDiscard.length} card(s) discarded without effect.`,
              style: 'chaos',
            });
            this.log(`${p.name} trimmed ${toDiscard.length} card(s).`, 'chaos');
          }
          return 'resolved';
        }
        if (!p.hand.length) return 'resolved';
        this.setPending({
          type: 'choose-cards',
          playerId,
          sourceCardUid: cardUid,
          min: 0,
          max: Math.min(3, p.hand.length),
          reason: 'Discard up to 3 cards (they will not activate)',
        });
        return 'await-choice';
      }
      case 'boon-theft': {
        const rewards = s.rules.filter(
          (r) => RULE_DEFS[r.ruleId].kind === 'reward' && !r.targetIds.includes(playerId),
        );
        if (!rewards.length) {
          this.emit('effect:blocked', {
            title: 'NO REWARD',
            text: 'There is no Reward to steal.',
            style: 'info',
          });
          return 'resolved';
        }
        if (opts.rewardUid && rewards.some((r) => r.uid === opts.rewardUid)) {
          const r = rewards.find((x) => x.uid === opts.rewardUid)!;
          r.targetIds = [playerId];
          r.creatorId = playerId;
          r.creatorName = p.name;
          r.seq = (this.state.ruleSeq += 1);
          this.emit('chaos:boon', {
            playerId,
            title: 'BOON THEFT',
            text: `${p.name} stole ${RULE_DEFS[r.ruleId].name}.`,
            style: 'chaos',
          });
          this.log(`${p.name} stole the Reward ${RULE_DEFS[r.ruleId].name}.`, 'chaos');
          return 'resolved';
        }
        this.setPending({
          type: 'choose-reward',
          playerId,
          effect: 'boon-theft',
          sourceCardUid: cardUid,
          options: rewards.map((r) => r.uid),
          reason: 'Choose a Reward to steal',
        });
        return 'await-choice';
      }
      case 'curse-reversal': {
        const curses = s.rules.filter(
          (r) =>
            r.targetIds.includes(playerId) &&
            RULE_DEFS[r.ruleId].kind === 'curse' &&
            r.creatorId !== playerId,
        );
        if (!curses.length) {
          this.emit('effect:blocked', {
            title: 'NO CURSE',
            text: 'There is no Curse to send back.',
            style: 'info',
          });
          return 'resolved';
        }
        if (opts.curseUid && curses.some((r) => r.uid === opts.curseUid)) {
          this.reverseCurse(playerId, curses.find((x) => x.uid === opts.curseUid)!);
          return 'resolved';
        }
        this.setPending({
          type: 'choose-curse',
          playerId,
          effect: 'curse-reversal',
          sourceCardUid: cardUid,
          options: curses.map((r) => r.uid),
          reason: 'Choose a Curse to send back to its creator',
        });
        return 'await-choice';
      }
      case 'reality-break': {
        s.turnState.playsLeft += 1;
        s.turnState.ignoreMatchOnce = true;
        this.emit('chaos:reality', {
          playerId,
          title: 'REALITY BREAK',
          text: `${p.name} may play one more card, ignoring colour and number.`,
          style: 'chaos',
        });
        this.log('Reality Break — one more card may be played, ignoring matching.', 'chaos');
        return 'resolved';
      }
      default:
        return 'resolved';
    }
  }

  private applyRandomFate(targetId: string) {
    if (this.shieldAbsorbs(targetId, 'Random Fate')) return;
    const target = this.player(targetId);
    const amount = 1 + this.rng.int(5);
    target.hand.push(...Array.from({ length: amount }, () => this.randomCard()));
    this.emit('chaos:fate', {
      playerId: targetId,
      title: 'RANDOM FATE',
      text: `${target.name} receives ${amount} random cards.`,
      style: 'chaos',
      payload: { amount },
    });
    this.log(`Random Fate — ${amount} cards to ${target.name}.`, 'chaos');
  }

  private reverseCurse(playerId: string, r: ActiveRule) {
    const p = this.player(playerId);
    const creator = r.creatorId;
    const def = RULE_DEFS[r.ruleId];
    if (def.scope === 'player' && this.shieldAbsorbs(creator, 'Curse Reversal')) {
      // it leaves you either way; their Shield stops it landing on them
      this.removeRule(r.uid, 'blocked by Shield');
      return;
    }
    r.targetIds = [creator];
    r.creatorId = playerId;
    r.creatorName = p.name;
    r.seq = (this.state.ruleSeq += 1);
    this.emit('chaos:reversal', {
      playerId,
      title: 'CURSE REVERSAL',
      text: `${def.name} is sent back to ${this.player(creator).name}.`,
      style: 'chaos',
    });
    this.log(`${p.name} reflected ${def.name} back to its creator.`, 'chaos');
  }

  private randomCurseId(): RuleId | null {
    const pool: RuleId[] = [
      ...INITIAL_CURSES,
      'action-tax',
      'reverse-tax',
      'compound-tax',
      'mirror-curse',
      'the-leech',
      'wanted',
    ];
    const available = pool.filter((id) => {
      const def = RULE_DEFS[id];
      if (def.scope === 'global' && this.state.rules.some((r) => r.ruleId === id)) return false;
      return true;
    });
    if (!available.length) return null;
    return available[this.rng.int(available.length)];
  }

  // -------------------------------------------------------------------------
  // Pending resolution
  // -------------------------------------------------------------------------
  private setPending(p: PendingInput) {
    this.state.pending = { ...p, id: `p${this.state.seq}`, age: 0 } as Pending;
    this.touch();
  }

  private clearPending() {
    this.state.pending = null;
  }

  /** Called after any play that needs no further input. */
  private finishPlay(playerId: string): ActionResult {
    const s = this.state;
    const p = this.player(playerId);

    // The played card has already left the hand, so this is the first instant
    // the player can be out of cards. It has to be checked *before* the rule
    // effects below, or an exchange handed them another hand and a win they had
    // already earned vanished.
    if (!p.finished && p.hand.length === 0) this.checkVictory(playerId);
    if (s.phase === 'ended') return { ok: true };

    if (s.turnState.actionPlayed) {
      s.turnState.actionPlayed = false;
      this.applyActionTax(playerId);
    }

    // (Victory was settled at the top of this method, before any rule effect
    // could hand the player a new hand.)
    const skips = s.turnState.extraSkips ?? 0;
    if (p.finished) {
      // next player after the finished player
      if (s.pending) return { ok: true };
      this.endTurn(playerId, skips);
      return { ok: true };
    }
    if (s.pending) return { ok: true };
    if (s.turnState.playsLeft > 0) {
      this.touch();
      return { ok: true };
    }
    this.endTurn(playerId, skips);
    return { ok: true };
  }

  checkVictory(playerId: string) {
    const s = this.state;
    const p = this.player(playerId);
    if (p.finished || p.hand.length > 0) return;
    if (!this.canFinish(playerId)) {
      const card = this.state.deck.pop() ?? this.randomCard();
      p.hand.push(card);
      this.emit('victory:blocked', {
        playerId,
        title: 'VICTORY BLOCKED',
        text: `${p.name} cannot finish while a restricting Rule is active and receives a card.`,
        style: 'bad',
      });
      this.log(`${p.name}'s victory is blocked by a Rule — they receive a card.`, 'curse');
      return;
    }
    p.finished = true;
    const place = s.winners.length + 1;
    p.place = place;
    s.winners.push({ playerId, place });
    this.emit('victory:place', {
      playerId,
      title: `PLACE #${place}`,
      text: `${p.name} finished in place ${place}!`,
      style: 'info',
      payload: { place },
    });
    this.log(`${p.name} finished in place #${place}.`, 'info');

    const remaining = this.activePlayers();
    if (remaining.length <= 1) {
      if (remaining.length === 1) {
        const last = remaining[0];
        last.finished = true;
        last.place = s.winners.length + 1;
        s.winners.push({ playerId: last.id, place: last.place });
        this.emit('victory:place', {
          playerId: last.id,
          title: `PLACE #${last.place}`,
          text: `${last.name} is the last Rulebreaker standing.`,
          style: 'info',
          payload: { place: last.place },
        });
      }
      s.phase = 'ended';
      s.pending = null;
      this.emit('game:ended', {
        title: 'MATCH OVER',
        text: s.winners
          .slice()
          .sort((a, b) => a.place - b.place)
          .map((w) => `${w.place}. ${this.player(w.playerId).name}`)
          .join('  •  '),
        style: 'info',
      });
      this.log('Match over — final rankings recorded.', 'info');
    }
    this.touch();
  }

  // -------------------------------------------------------------------------
  // Player actions: draw, pass, pending choices
  // -------------------------------------------------------------------------
  draw(playerId: string): ActionResult {
    const s = this.state;
    if (s.phase !== 'playing') return { ok: false, error: 'Match has ended' };
    if (s.pending) return { ok: false, error: 'Resolve the current prompt first' };
    if (s.turnState.playerId !== playerId) return { ok: false, error: 'Not your turn' };
    this.sanitizeTurn();
    if (s.turnState.drew) return { ok: false, error: 'You already drew this turn' };
    const p = this.player(playerId);

    if (s.deck.length === 0) {
      return this.emptyDeckPass(playerId);
    }

    if (this.hasPlayableMainCard(playerId)) {
      // Voluntary single draw
      const [card] = this.drawFromDeck(playerId, 1);
      if (!card) return this.emptyDeckPass(playerId);
      s.turnState.drew = true;
      this.emit('draw:voluntary', {
        playerId,
        title: 'CARD DRAWN',
        text: `${p.name} drew a card.`,
        style: 'info',
        // `from` is what the table animates: the deck sits in the middle, the
        // hand is wherever that player sits. Without it the card simply
        // appeared in the hand with no origin.
        payload: { from: 'deck', toId: playerId, count: 1 },
      });
      const playable = this.mainMatch(card) && !this.blockedReason(playerId, card);
      if (playable) {
        s.turnState.drawnCardUid = card.uid;
        s.turnState.playsLeft = Math.max(1, s.turnState.playsLeft);
        this.touch();
      } else {
        this.log(`${p.name} drew a card and could not play it.`);
        this.endTurn(playerId);
      }
      return { ok: true };
    }

    // No playable card: Lucky Exit lets the owner draw one and leave.
    if (this.hasRule(playerId, 'lucky-exit')) {
      const lucky = this.ruleList(playerId, 'lucky-exit')[0];
      this.removeRule(lucky.uid, 'used');
      this.drawFromDeck(playerId, 1);
      this.emit('reward:lucky', {
        playerId,
        title: 'LUCKY EXIT',
        text: `${p.name} drew one card and ends their turn.`,
        style: 'reward',
      });
      this.log(`${p.name} used Lucky Exit.`, 'reward');
      this.endTurn(playerId);
      return { ok: true };
    }

    /*
     * The last resort: no playable card, so draw one.
     *
     * This used to dig through the pile until a playable card appeared, which
     * meant a single click could pull eleven cards — the pile visibly emptying
     * and one player's hand visibly ballooning, with no explanation on screen
     * beyond "MANDATORY DRAW". That is a glitch however you label it: a player
     * clicked once and half the deck moved.
     *
     * One card, one click. If it cannot be played, the turn ends — which is the
     * same outcome the dig was reaching for, without the hand and the pile
     * lurching. The mandatory draw still exists; it is just one card.
     */
    let found: Card | null = null;
    let draws = 0;
    while (this.state.deck.length > 0 && draws === 0) {
      const c = this.state.deck.pop()!;
      p.hand.push(c);
      this.tintIfGoblin(c, playerId);
      draws += 1;
      this.onPlayerDrew(playerId);
      if (this.mainMatch(c) && !this.blockedReason(playerId, c)) {
        found = c;
        break;
      }
    }
    this.emit('draw:forced', {
      playerId,
      title: 'MANDATORY DRAW',
      text: `${p.name} drew ${draws} card${draws === 1 ? '' : 's'}${found ? ' and found a playable card' : ''}.`,
      style: 'info',
    });
    this.log(`${p.name} drew ${draws} card(s) looking for a playable one.`);
    s.turnState.drew = true;
    if (found) {
      s.turnState.drawnCardUid = found.uid;
      s.turnState.playsLeft = Math.max(1, s.turnState.playsLeft);
      this.touch();
    } else {
      if (this.state.deck.length === 0) {
        this.log('Draw pile is empty — turn passes.');
      }
      this.endTurn(playerId);
    }
    return { ok: true };
  }

  private emptyDeckPass(playerId: string): ActionResult {
    const p = this.player(playerId);
    if (this.hasPlayableMainCard(playerId)) {
      this.emit('draw:empty', {
        playerId,
        title: 'DRAW PILE EMPTY',
        text: 'No cards left to draw — play a card or pass.',
        style: 'bad',
      });
      this.touch();
      return { ok: true };
    }
    this.emit('draw:empty', {
      playerId,
      title: 'PASS',
      text: `${p.name} cannot play and the draw pile is empty. Turn passes.`,
      style: 'bad',
    });
    this.log(`${p.name} passed — draw pile empty.`);
    this.endTurn(playerId);
    return { ok: true };
  }

  pass(playerId: string): ActionResult {
    const s = this.state;
    if (s.phase !== 'playing') return { ok: false, error: 'Match has ended' };
    if (s.pending) return { ok: false, error: 'Resolve the current prompt first' };
    if (s.turnState.playerId !== playerId) return { ok: false, error: 'Not your turn' };
    this.sanitizeTurn();
    /**
     * A turn always has a way out.
     *
     * "You must draw before passing" is right when there is something to do:
     * you have a card to play, or a draw pile to dig with. It is a dead end
     * when there is not — nothing in hand can be played, the pile is empty, and
     * refusing the pass leaves the player with no legal move at all. That is
     * the state players report as "i cant play and the game discontinue": the
     * screen offers End turn, nothing sends, and the match never moves again.
     *
     * So the refusal is now conditional on having an alternative. With no
     * playable card and no draw left, ending the turn is always allowed.
     */
    if (!s.turnState.drew) {
      const p = this.player(playerId);
      const anyPlayable = p.hand.some((c) => this.canPlayCard(playerId, c));
      if (anyPlayable && s.deck.length > 0) {
        return { ok: false, error: 'You must draw before passing' };
      }
    }
    this.emit('turn:pass', { playerId, text: `${this.player(playerId).name} ended their turn.`, style: 'info' });
    this.endTurn(playerId);
    return { ok: true };
  }

  respondDrawTwo(playerId: string, opts: { stackCardUid?: string }): ActionResult {
    const s = this.state;
    const pending = s.pending;
    if (!pending || pending.type !== 'draw2-response') return { ok: false, error: 'Nothing to respond to' };
    if (pending.playerId !== playerId) return { ok: false, error: 'Not your decision' };
    const p = this.player(playerId);

    if (opts.stackCardUid) {
      const idx = p.hand.findIndex((c) => c.uid === opts.stackCardUid);
      if (idx < 0) return { ok: false, error: 'Card not in hand' };
      const card = p.hand[idx];
      const def = getCardDef(card.defId);
      if (def.action !== 'draw2') return { ok: false, error: 'Only a Draw Two can stack' };
      const blocked = this.blockedReason(playerId, card);
      if (blocked) return { ok: false, error: blocked };
      p.hand.splice(idx, 1);
      s.discard.push({ uid: card.uid, defId: card.defId });
      this.setActiveColor(def);
      s.lastPlayedTurn = s.turnCount;
      const amount = pending.amount + 2;
      const victim = this.nextPlayerId(playerId);
      this.clearPending();
      this.emit('action:draw2-stack', {
        playerId,
        title: 'DRAW TWO STACKED',
        text: `${p.name} stacks another Draw Two — penalty is now ${amount}.`,
        style: 'info',
      });
      this.log(`${p.name} stacked a Draw Two (penalty ${amount}).`);
      this.settleDrawTwo(playerId);
      if (this.state.phase !== 'ended') this.openDrawTwo(victim, playerId, amount);
      this.touch();
      return { ok: true };
    }

    // Accept the penalty
    const amount = pending.amount;
    const from = pending.fromId;
    this.clearPending();
    const res = this.effectDraw(
      playerId,
      amount,
      from,
      `Draw Two penalty (${amount})`,
      undefined,
      undefined,
      from,
    );
    if (res === 'done') {
      this.emit('action:draw2-hit', {
        playerId,
        title: 'PENALTY',
        text: `${p.name} draws ${amount} cards and loses their turn.`,
        style: 'bad',
      });
      this.log(`${p.name} took the Draw Two penalty (${amount} cards) and lost the turn.`);
    }
    if (s.phase === 'ended') return { ok: true };
    this.endTurn(playerId);
    return { ok: true };
  }

  chooseTarget(playerId: string, targetId: string): ActionResult {
    const s = this.state;
    const pending = s.pending;
    if (!pending || pending.type !== 'choose-target') return { ok: false, error: 'Nothing to choose' };
    if (pending.playerId !== playerId) return { ok: false, error: 'Not your decision' };
    if (!pending.candidates.includes(targetId)) return { ok: false, error: 'Invalid target' };
    this.clearPending();

    if (pending.effect === 'steal') {
      // Choosing the victim is only half the decision now; the other half is
      // which of their cards you take. Stay in the same "choosing" phase — the
      // play is not finished until the card has moved.
      const outcome = this.askForStealCard(playerId, targetId, pending.sourceCardUid);
      if (outcome === 'await-choice') return { ok: true };
      return this.finishPlay(playerId);
    }
    if (pending.effect === 'swap') {
      this.applySwapOrSteal(playerId, pending.effect, targetId, pending.sourceCardUid);
      return this.finishPlay(playerId);
    }
    if (pending.effect === 'random-fate') {
      this.applyRandomFate(targetId);
      return this.finishPlay(playerId);
    }
    if (pending.effect === 'oracle') {
      this.emit('reward:oracle', {
        playerId,
        title: 'ORACLE',
        text: `${this.player(playerId).name} peers at ${this.player(targetId).name}'s hand.`,
        style: 'reward',
        payload: { targetId },
      });
      return { ok: true };
    }
    this.touch();
    return { ok: true };
  }

  /**
   * Pick up the card at `index` in the victim's hand — the Steal One decision.
   *
   * The client is handed `count` and nothing else about the hand, so the index
   * is a guess. The owner's screen shows the card leaving.
   */
  chooseHandCard(playerId: string, index: number): ActionResult {
    const pending = this.state.pending;
    if (!pending || pending.type !== 'choose-hand-card') return { ok: false, error: 'Nothing to choose' };
    if (pending.playerId !== playerId) return { ok: false, error: 'Not your decision' };
    const targetId = pending.targetId;
    this.clearPending();
    const res = this.stealCardAt(playerId, targetId, index, pending.sourceCardUid);
    if (!res.ok) return res;
    return this.finishPlay(playerId);
  }

  chooseColor(playerId: string, color: Color): ActionResult {
    const pending = this.state.pending;
    if (!pending || pending.type !== 'choose-color') return { ok: false, error: 'Nothing to choose' };
    if (pending.playerId !== playerId) return { ok: false, error: 'Not your decision' };
    this.clearPending();
    this.emit('info', { text: `Colour chosen: ${color}`, style: 'info' });
    return { ok: true };
  }

  chooseCards(playerId: string, cardUids: string[]): ActionResult {
    const s = this.state;
    const pending = s.pending;
    if (!pending || pending.type !== 'choose-cards') return { ok: false, error: 'Nothing to choose' };
    if (pending.playerId !== playerId) return { ok: false, error: 'Not your decision' };
    const p = this.player(playerId);
    const chosen = p.hand.filter((c) => cardUids.includes(c.uid)).slice(0, pending.max);
    if (!chosen.length && (pending.min > 0 || cardUids.length > 0)) {
      return { ok: false, error: 'Select a card from your hand' };
    }
    this.clearPending();
    p.hand = p.hand.filter((c) => !chosen.some((x) => x.uid === c.uid));
    s.discard.unshift(...chosen.map((c) => ({ uid: c.uid, defId: c.defId })));
    this.emit('chaos:trim', {
      playerId,
      title: 'HAND TRIM',
      text: `${chosen.length} card(s) discarded without effect.`,
      style: 'chaos',
    });
    this.log(`${p.name} trimmed ${chosen.length} card(s).`, 'chaos');
    return this.finishPlay(playerId);
  }

  chooseReward(playerId: string, ruleUid: string): ActionResult {
    const s = this.state;
    const pending = s.pending;
    if (!pending || pending.type !== 'choose-reward') return { ok: false, error: 'Nothing to choose' };
    if (pending.playerId !== playerId) return { ok: false, error: 'Not your decision' };
    if (!pending.options.includes(ruleUid)) return { ok: false, error: 'Invalid choice' };
    this.clearPending();
    const r = s.rules.find((x) => x.uid === ruleUid);
    if (!r) return { ok: false, error: 'Reward vanished' };
    const p = this.player(playerId);
    r.targetIds = [playerId];
    r.creatorId = playerId;
    r.creatorName = p.name;
    r.seq = (s.ruleSeq += 1);
    this.emit('chaos:boon', {
      playerId,
      title: 'BOON THEFT',
      text: `${p.name} stole ${RULE_DEFS[r.ruleId].name}.`,
      style: 'chaos',
    });
    this.log(`${p.name} stole the Reward ${RULE_DEFS[r.ruleId].name}.`, 'chaos');
    return this.finishPlay(playerId);
  }

  chooseCurse(playerId: string, ruleUid: string): ActionResult {
    const s = this.state;
    const pending = s.pending;
    if (!pending || pending.type !== 'choose-curse') return { ok: false, error: 'Nothing to choose' };
    if (pending.playerId !== playerId) return { ok: false, error: 'Not your decision' };
    if (!pending.options.includes(ruleUid)) return { ok: false, error: 'Invalid choice' };
    this.clearPending();
    const r = s.rules.find((x) => x.uid === ruleUid);
    if (!r) return { ok: false, error: 'Curse vanished' };
    this.reverseCurse(playerId, r);
    return this.finishPlay(playerId);
  }

  /** Oracle reward: peek at a hand without changing state. */
  /**
   * Record what a player is doing with their hand — lifting a card as they read
   * it, or holding one up before committing — so the rest of the table can see
   * them choosing.
   *
   * This is presentation, not a move:
   *   - it never touches the rules, the turn, or the deck;
   *   - it carries a *position* and a *posture*, never a card, so nothing about
   *     the hand is leaked to the other players;
   *   - an out-of-range index or an unknown player is dropped rather than
   *     thrown, because a gesture is not worth failing an action over.
   *
   * It does not bump `version` — the version is what the draw/deal animations
   * and the bots watch, and a finger moving is neither.
   */
  setGesture(
    playerId: string,
    gesture: { at: number; kind: 'hover' | 'holding' } | null,
  ): boolean {
    const p = this.state.players.find((x) => x.id === playerId);
    if (!p) return false;
    const gestures = (this.state.gestures ??= {});
    if (!gesture) {
      if (!gestures[playerId]) return false;
      delete gestures[playerId];
      return true;
    }
    const at = Math.max(0, Math.min(p.hand.length - 1, Math.floor(Number(gesture.at))));
    if (!Number.isFinite(at) || at < 0) return false;
    const kind = gesture.kind === 'holding' ? 'holding' : 'hover';
    const prev = gestures[playerId];
    if (prev && prev.at === at && prev.of === p.hand.length && prev.kind === kind) return false;
    gestures[playerId] = { at, of: p.hand.length, kind };
    return true;
  }

  peek(playerId: string, targetId: string): Card[] | null {
    if (!this.hasRule(playerId, 'oracle')) return null;
    const oracle = this.ruleList(playerId, 'oracle')[0];
    const target = this.state.players.find((p) => p.id === targetId);
    if (!target) return null;
    this.removeRule(oracle.uid, 'used');
    this.emit('reward:oracle', {
      playerId,
      title: 'ORACLE',
      text: `${this.player(playerId).name} used Oracle.`,
      style: 'reward',
      payload: { targetId },
    });
    return target.hand.map((c) => ({ ...c }));
  }

  // -------------------------------------------------------------------------
  // Bot helper — simple but sensible automated turn
  // -------------------------------------------------------------------------
  botTurn(playerId: string) {
    const s = this.state;
    if (s.phase !== 'playing') return;
    this.sanitizeTurn();
    if (s.pending) {
      const pending = s.pending;
      if (pending.playerId !== playerId) return;
      if (pending.type === 'draw2-response') {
        const stack = this.stackableDrawTwos(playerId)[0];
        if (stack && this.rng.next() < 0.7) this.respondDrawTwo(playerId, { stackCardUid: stack });
        else this.respondDrawTwo(playerId, {});
        return;
      }
      if (pending.type === 'choose-target') {
        this.chooseTarget(playerId, pending.candidates[this.rng.int(pending.candidates.length)]);
        return;
      }
      if (pending.type === 'choose-hand-card') {
        this.chooseHandCard(playerId, this.rng.int(Math.max(1, pending.count)));
        return;
      }
      if (pending.type === 'choose-cards') {
        const p = this.player(playerId);
        const picks = p.hand.slice(0, pending.max).map((c) => c.uid);
        if (picks.length) this.chooseCards(playerId, picks);
        return;
      }
      if (pending.type === 'choose-reward') {
        this.chooseReward(playerId, pending.options[0]);
        return;
      }
      if (pending.type === 'choose-curse') {
        this.chooseCurse(playerId, pending.options[0]);
        return;
      }
      return;
    }
    if (s.turnState.playerId !== playerId) return;

    const p = this.player(playerId);
    const playable = p.hand.filter((c) => this.canPlayCard(playerId, c));
    // Prefer main-pile cards, then rules, then chaos
    const main = playable.filter((c) => isPlayableOnMainPile(getCardDef(c.defId)));
    const choice =
      main.sort((a, b) => this.botScore(b) - this.botScore(a))[0] ?? playable[0];
    if (choice) {
      const def = getCardDef(choice.defId);
      const opts: { color?: Color; targetId?: string } = {};
      if (def.category === 'rule' || def.category === 'chaos') {
        const ruleDef = def.ruleId ? RULE_DEFS[def.ruleId] : null;
        if (ruleDef?.needs === 'target' || ruleDef?.needs === 'target+color') {
          const others = this.activePlayers().filter((o) => o.id !== playerId);
          if (others.length) opts.targetId = others[this.rng.int(others.length)].id;
        }
        if (ruleDef?.needs === 'color' || ruleDef?.needs === 'target+color') {
          opts.color = this.rng.pick(STANDARD_COLORS);
        }
        if (def.chaosId === 'random-fate') {
          const others = this.activePlayers().filter((o) => o.id !== playerId);
          if (others.length) opts.targetId = others[0].id;
        }
      }
      if (def.category === 'action' && (def.action === 'swap' || def.action === 'steal')) {
        const others = this.activePlayers().filter(
          (o) => o.id !== playerId && !this.hasRule(o.id, 'anti-theft'),
        );
        if (others.length) opts.targetId = others[this.rng.int(others.length)].id;
      }
      this.playCard(playerId, choice.uid, opts);
      return;
    }
    if (s.turnState.drew) {
      // nothing left to do this turn — never leave the bot stuck
      this.pass(playerId);
      return;
    }
    this.draw(playerId);
  }

  private botScore(card: Card): number {
    const def = getCardDef(card.defId);
    if (def.category === 'action') return 10;
    return 5 - Math.abs((def.number ?? 0) - 5) * 0.1;
  }
}

export const ACTION_TEXT: Record<ActionKind, string> = {
  skip: 'the next player loses their turn',
  reverse: 'playing direction reversed',
  draw2: 'the next player draws two or stacks',
  swap: 'hands are exchanged',
  steal: 'a random card is taken',
};

// ---------------------------------------------------------------------------
// Client snapshot
// ---------------------------------------------------------------------------
/** What a viewer may know about the prompt: never what another hand holds. */
function pendingFor(pending: Pending | null, viewerId: string): Pending | null {
  if (!pending || pending.playerId === viewerId) return pending;
  if (pending.type === 'draw2-response') return { ...pending, canRespond: false, options: [] };
  return { ...pending };
}

export function toClientState(engine: GameEngine, viewerId: string): ClientGameState {
  const s = engine.state;
  const viewer = s.players.find((p) => p.id === viewerId);
  const isTurn = s.turnState.playerId === viewerId;

  const players: ClientGamePlayer[] = s.players.map((p) => {
    const openBook = engine.hasRule(p.id, 'open-book');
    const revealed = openBook ? p.hand : undefined;
    const hand = p.id === viewerId ? p.hand.map((c) => ({ ...c })) : undefined;
    return {
      id: p.id,
      name: p.name,
      avatar: p.avatar,
      connected: p.connected,
      isBot: p.isBot,
      isHost: p.isHost,
      ready: p.ready,
      seat: p.seat,
      handCount: p.hand.length,
      hand,
      revealed: revealed?.map((c) => ({ ...c })),
      finished: p.finished,
      place: p.place,
      isTurn: s.turnState.playerId === p.id,
      // Position only: what they are pointing at, never what it is.
      gesture: engine.state.gestures?.[p.id],
      affectedBy: s.rules
        .filter((r) => r.targetIds.includes(p.id))
        .map((r) => r.ruleId),
    };
  });

  const canPlay: Record<string, boolean> = {};
  if (viewer) {
    for (const c of viewer.hand) canPlay[c.uid] = engine.canPlayCard(viewerId, c);
  }

  const activeColor: Color = s.activeColor;

  return {
    code: s.code,
    players,
    deckCount: s.deck.length,
    discard: s.discard.slice(-6).map((c) => ({ ...c })),
    topCard: engine.topCard ? { ...engine.topCard } : null,
    activeColor,
    direction: s.direction,
    turnPlayerId: s.turnState.playerId,
    turnState: { ...s.turnState },
    rules: s.rules.map((r) => ({ ...r, def: RULE_DEFS[r.ruleId] })),
    pending: pendingFor(s.pending, viewerId),
    phase: s.phase,
    winners: [...s.winners].sort((a, b) => a.place - b.place),
    blackActive: s.blackActive,
    log: s.log.slice(-40),
    youId: viewerId,
    youHand: viewer ? viewer.hand.map((c) => ({ ...c })) : [],
    canPlay,
    isYourTurn: isTurn,
    version: s.version,
    effects: s.rules.map((r) => ({
      kind: RULE_DEFS[r.ruleId].kind,
      targetIds: r.targetIds,
      label: RULE_DEFS[r.ruleId].name,
      ruleUid: r.uid,
    })),
  };
}

export { ALL_COLORS, INITIAL_REWARDS };
