import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import type { Card, ClientGameState, Color } from '../../shared/types';
import { RULE_DEFS, STANDARD_COLORS, getCardDef } from '../../shared/catalogue';
import { useStore } from '../lib/store';
import { audio } from '../lib/audio';
import { CardView, CardBack } from '../components/Card';
import { DealAnimation, useDealProgress, type DealTarget } from '../components/DealAnimation';
import { CardFlights, type CardFlight } from '../components/CardFlight';
import { StealPicker } from '../components/StealPicker';
import { Glyph } from '../components/Glyph';
import { AvatarView } from '../components/Avatar';
import { Btn, Modal } from '../components/ui';
import { ResultScreen } from './ResultScreen';

const COLOR_HEX: Record<string, string> = {
  red: '#ff4f6d',
  blue: '#43b6ff',
  green: '#55d97b',
  yellow: '#ffd23f',
  black: '#8b5cf6',
};

/**
 * Seat a face-down card in an opponent's fan.
 *
 * Same shape as your own hand — a small curve, the middle of the fan raised,
 * the ends dropping away — but scaled down, because a seat panel is a corner of
 * the table rather than the table. The cards are full backs, not slivers: the
 * overlap tightens as the hand grows so a big hand still fits, and a *held*
 * card lifts out of the fan on its own, which is how you see somebody commit.
 * Pointing at a card moves nothing: hover is silent on this table.
 *
 * The box these have to fit is deliberately generous. A panel narrower than its
 * own fan is worse than a wide panel: the fan shrinks, the seat still reserves
 * a full panel's height, and the table ends up with a big hole between the
 * seats and a row of tiny cards in it.
 */
/** The back's own size at `size="fan"`, from cards.css. */
const FAN_W = 88;
const FAN_H = 129;
/**
 * How much room a seat has for a hand, in px, before the fan scales down.
 *
 * Height is generous on purpose: a scaled-down *whole* card is what the player
 * asked for, so a full-size fan is worth a slightly taller seat. Overlap is
 * what actually keeps a big hand inside the width; scale is the last resort.
 */
const SEAT_FAN_BOX = { w: 206, h: 170 };

/**
 * The stage is wide and short, so the table is stretched horizontally: the
 * side seats sit further out and the centre bubbles grow with the stage
 * instead of staying one fixed size in the middle of a big screen.
 */
const SEAT_EDGE_X = 13;
const SEAT_TOP_Y = 30;

/**
 * How much of each card stays visible, and how big the whole fan ends up.
 *
 * Every card is drawn, so the fan has to fit the hand rather than the hand fit
 * the fan: the slice each card leaves showing shrinks as the hand grows, and if
 * the fan is still too wide (or too tall) for a seat panel the whole thing is
 * scaled down. Cards stay whole at every size — they get smaller, never clipped
 * and never hidden behind a "+N" badge.
 */
function fanGeometry(count: number) {
  const n = Math.max(1, count);
  const slices = n <= 1 ? 0 : (SEAT_FAN_BOX.w - FAN_W) / (n - 1);
  // A floor of ~a third of a card. With only a few cards the width cap wins
  // and nothing is cut; with a huge hand this floor is what makes it scale.
  const slice = Math.max(12, Math.min(50, slices));
  const width = FAN_W + slice * (n - 1);
  const scale = Math.min(1, SEAT_FAN_BOX.w / width, SEAT_FAN_BOX.h / FAN_H);
  return { slice, scale, width, height: FAN_H * scale };
}

function fanStyle(index: number, count: number, held: boolean) {
  const { slice } = fanGeometry(count);
  const mid = (count - 1) / 2;
  const off = mid === 0 ? 0 : (index - mid) / mid; // -1 … 1
  // A shallower curve than your own hand: these panels are small, and the fan
  // must still read as a fan rather than a zig-zag.
  const rot = off * 6;
  const lift = -(1 - off * off) * 7;
  return {
    ['--r' as string]: `${rot}deg`,
    ['--l' as string]: `${lift}px`,
    // Only a *held* card rises or comes forward. Pointing at a card changes
    // nothing at all — not even its place in the stack.
    ['--hold' as string]: held ? '1' : '0',
    // `slice` is how much of each card stays visible, so overlap by the rest.
    marginLeft: index === 0 ? 0 : slice - FAN_W,
    zIndex: held ? 20 : index,
  };
}

export function GameScreen() {
  const { game, act, gesture, leaveRoom, settings, pushToast, fx, lastEvents } = useStore();
  const [selected, setSelected] = useState<Card | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const [peek, setPeek] = useState<{ name: string; cards: Card[] } | null>(null);
  const [shake, setShake] = useState(false);
  const lastTopUid = useRef<string | null>(null);
  const [incoming, setIncoming] = useState<{ card: Card; id: number } | null>(null);
  const [trimMode, setTrimMode] = useState<string[]>([]);
  /**
   * A new match is dealt before play starts. Keyed by room code so a rematch in
   * the same room deals again, and remembered so it never replays mid-match.
   */
  const [dealtFor, setDealtFor] = useState<string | null>(null);
  /**
   * Card movements in flight, keyed by a local id.
   *
   * These are drawn from the game EVENTS, not from the state diff: the state
   * only ever says where things ended up, which is why the table looked like
   * cards teleporting. An event says who moved what to whom.
   */
  const [flights, setFlights] = useState<CardFlight[]>([]);
  const flightSeq = useRef(0);
  const addFlights = useCallback((...next: Omit<CardFlight, 'id'>[]) => {
    if (!next.length) return;
    setFlights((cur) => {
      const withIds = next.map((f) => ({ ...f, id: ++flightSeq.current }));
      // A long match can fire faster than the ghosts retire; keep the newest.
      return [...cur, ...withIds].slice(-12);
    });
  }, []);
  const dropFlight = useCallback((id: number) => {
    setFlights((cur) => cur.filter((f) => f.id !== id));
  }, []);
  /**
   * A break card (curse, reward, chaos) picked out of the pillar but not yet
   * played. It is brought to the middle of the screen to be read and confirmed:
   * those cards change the whole table, so a stray click must not fire one.
   */
  const [breakCard, setBreakCard] = useState<Card | null>(null);

  const me = game?.players.find((p) => p.id === game.youId);

  const dealing = !!game && game.phase !== 'ended' && dealtFor !== game.code;
  /**
   * While the deal runs, the table shows hands being built rather than full
   * hands with cards flying over them. `null` means "not dealing" — draw
   * everything the state says.
   */
  const dealProgress = useDealProgress(dealing);

  /**
   * Opponents ring the table: your left-hand neighbour, then clockwise across
   * the top, to your right. You sit at the bottom, outside the deck.
   *
   * A column down one side read as a list of players next to a card pile; the
   * game is a table, so the seats have to surround the thing being played on.
   *
   * The table seats at most four, so each size gets its own hand-placed
   * arrangement rather than one arc formula squeezed into however many seats
   * turn up. Two opponents face each other across the top; three form a
   * shallow horseshoe so nobody is hidden behind the deck.
   */
  const seats = useMemo(() => {
    if (!game) return [];
    const meIdx = game.players.findIndex((p) => p.id === game.youId);
    // Not seated (-1) must not slice the list into an overlapping pair.
    const ordered =
      meIdx < 0
        ? game.players
        : [...game.players.slice(meIdx + 1), ...game.players.slice(0, meIdx)];
    const others = ordered.filter((p) => p.id !== game.youId);
    const n = others.length;
    // Centres, as a percentage of the stage, read left to right from your seat:
    // the first name on the left is the next player in turn order. The top row
    // is deliberately not on the top edge — a seat panel is taller than it looks
    // (avatar, hand, badges), and a seat pinned at 13% had its avatar clipped
    // off the screen on a short window.
    /*
     * Three opponents must read as *around* a table: one on your left, one in
     * front of you, one on your right. They used to be placed at 14% and 86%
     * but stacked vertically at 36% and 16%, which on a wide stage put all
     * three in the same band across the top — the screen said "three panels in
     * a row", not "three people at a table".
     *
     * Now the two side seats sit low and hard against their edges, level with
     * each other, and the opposite seat sits high on the centre line. The
     * centre of the table, where the piles are, stays clear between them.
     */
    const layout: Record<number, Array<[number, number]>> = {
      1: [[50, 20]],
      2: [
        [SEAT_EDGE_X, SEAT_TOP_Y],
        [100 - SEAT_EDGE_X, SEAT_TOP_Y],
      ],
      3: [
        [SEAT_EDGE_X, 38],
        [50, 16],
        [100 - SEAT_EDGE_X, 38],
      ],
    };
    const spots = layout[n];
    return others.map((player, i) => {
      if (spots) return { player, x: spots[i][0], y: spots[i][1], seatIndex: i };
      // Defensive only: a match larger than the table (an old saved room, a
      // hand-built test fixture). Fan them across the same top arc.
      const t = i / Math.max(1, n - 1);
      const angle = Math.PI * (1 - 0.06 - 0.88 * t);
      return { player, x: 50 + Math.cos(angle) * 38, y: 42 - Math.sin(angle) * 30, seatIndex: i };
    });
  }, [game?.players, game?.youId]);

  /**
   * Where each seat sits, as a fraction of the stage, used only to aim the
   * dealt cards. Mirrors the ring: opponents around the top arc, you at the
   * bottom.
   */
  const dealTargets = useMemo<DealTarget[]>(() => {
    if (!game) return [];
    const others = seats.map((s) => ({ x: s.x / 100, y: s.y / 100, count: s.player.handCount }));
    const out: DealTarget[] = others.map((o) => ({ ...o, me: false }));
    out.push({ x: 0.5, y: 0.92, count: game.youHand.length, me: true });
    return out;
  }, [game, seats]);

  // animate cards arriving on the discard pile
  useEffect(() => {
    if (!game?.topCard) return;
    if (lastTopUid.current && lastTopUid.current !== game.topCard.uid) {
      setIncoming({ card: game.topCard, id: Date.now() });
      audio.play(getCardDef(game.topCard.defId).category === 'action' ? 'card' : 'card');
      const t = window.setTimeout(() => setIncoming(null), 700);
      return () => window.clearTimeout(t);
    }
    lastTopUid.current = game.topCard.uid;
  }, [game?.topCard]);

  useEffect(() => {
    if (game) lastTopUid.current = game.topCard?.uid ?? null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game?.code]);

  /**
   * Turn each movement event into a card that visibly travels.
   *
   * Read off `payload` (written by the engine): a draw comes out of the deck,
   * a played card leaves its owner's hand for the pile, a steal crosses the
   * table between two seats, a swap turns two hands into two arrows, and a
   * Total Exchange sends one arrow per seat. Nothing here guesses — if the
   * engine did not say where a card moved, it is not animated.
   */
  const seatPositions = useMemo(() => {
    const map = new Map<string, { x: number; y: number }>();
    for (const s of seats) map.set(s.player.id, { x: s.x, y: s.y });
    if (game) map.set(game.youId, { x: 50, y: 96 });
    return map;
  }, [seats, game?.youId]);

  const seatAt = useCallback(
    (playerId: string) => seatPositions.get(playerId) ?? null,
    [seatPositions],
  );

  const seenFlights = useRef<Set<number>>(new Set());
  useEffect(() => {
    if (!settings.animations || !lastEvents.length) return;
    for (const ev of lastEvents) {
      if (seenFlights.current.has(ev.seq)) continue;
      seenFlights.current.add(ev.seq);
      const p = (ev.payload ?? {}) as {
        from?: string;
        fromId?: string;
        toId?: string;
        count?: number;
        moves?: { fromId: string; toId: string; count: number }[];
        index?: number;
      };
      if (ev.type === 'draw:voluntary' || ev.type === 'draw:cards') {
        if (p.toId) addFlights({ from: 'deck', to: 'hand', toId: p.toId, count: p.count ?? 1 });
      } else if (ev.type === 'card:played') {
        if (ev.playerId) addFlights({ from: 'hand', fromId: ev.playerId, to: 'discard', ms: 340 });
      } else if (ev.type === 'action:steal') {
        if (p.fromId && p.toId) {
          // Face down: what you took is a secret until it is in your hand.
          addFlights({ from: 'hand', fromId: p.fromId, to: 'hand', toId: p.toId, ms: 520 });
        }
      } else if (ev.type === 'action:swap') {
        if (p.fromId && p.toId) {
          addFlights(
            { from: 'hand', fromId: p.fromId, to: 'hand', toId: p.toId, count: 3, ms: 620 },
            { from: 'hand', fromId: p.toId, to: 'hand', toId: p.fromId, count: 3, ms: 620 },
          );
        }
      } else if (ev.type === 'chaos:exchange' && p.moves?.length) {
        addFlights(
          ...p.moves.map((m) => ({
            from: 'hand' as const,
            fromId: m.fromId,
            to: 'hand' as const,
            toId: m.toId,
            count: 2,
            ms: 640,
          })),
        );
      }
    }
  }, [lastEvents, settings.animations, addFlights]);

  // special visuals driven by server FX signals
  const [fxVisible, setFxVisible] = useState<{ kind: string; seq: number } | null>(null);
  useEffect(() => {
    if (!fx) return;
    setFxVisible(fx);
    const t = window.setTimeout(() => setFxVisible(null), 2200);
    return () => window.clearTimeout(t);
  }, [fx]);

  const pending = game?.pending;
  const myPending = pending && pending.playerId === game?.youId ? pending : null;

  const canPlay = game?.canPlay ?? {};
  const isMyTurn = !!game?.isYourTurn;

  /** Side cards already played this match, shown as a stack in the pillar. */
  const effectPiles = useMemo(() => {
    const seen = new Map<string, { uid: string; name: string; icon: string; kind: 'curse' | 'reward' | 'chaos' }>();
    if (!game) return [];
    for (const rule of game.rules) {
      const def = RULE_DEFS[rule.ruleId];
      if (seen.has(def.name)) continue;
      seen.set(def.name, {
        uid: rule.uid,
        name: def.name,
        icon: def.icon,
        kind: def.kind,
      });
    }
    for (const ev of game.log) {
      const c = (ev as { chaos?: { name: string; icon?: string } }).chaos;
      if (!c || seen.has(c.name)) continue;
      seen.set(c.name, { uid: c.name, name: c.name, icon: c.icon ?? 'chaos', kind: 'chaos' });
    }
    return [...seen.values()].slice(-4);
  }, [game]);

  /**
   * Send a break card to the middle of the screen, not straight to the table.
   *
   * Curses, rewards and chaos change the whole table and cannot be taken back,
   * so picking one up is a preview: it is shown large in the centre with what
   * it will do, and nothing is sent until the player confirms. A card that
   * still needs a target or a colour goes on to the target chooser from there.
   */
  const openBreak = useCallback(
    (card: Card) => {
      audio.play('card');
      setBreakCard(card);
      // Held up to be read: the rest of the table sees this card lift out of
      // the fan and stay up while it is being decided on.
      gesture({ cardUid: card.uid, kind: 'holding' });
    },
    [gesture],
  );

  /**
   * One hand, not two piles.
   *
   * Breaks used to live in their own rail beside the fan, which read as a
   * second inventory you had to remember to check. They are cards you are
   * holding, so they are dealt into the same hand — in the order you were dealt
   * them, with a small CURSE / REWARD / CHAOS tag so the kind is still obvious
   * at a glance. Nothing about how they play has changed: they are still picked
   * up into the middle of the screen before they are confirmed, which is what
   * keeps them out of the number-and-action game.
   *
   * A hook, so it lives with the other hooks — above the `if (!game)` return.
   */
  const isBreakCard = useCallback((c: Card) => {
    const cat = getCardDef(c.defId).category;
    return cat === 'rule' || cat === 'chaos';
  }, []);
  const hand = useMemo(() => game?.youHand ?? [], [game?.youHand]);

  /**
   * How many cards each seat shows at this instant.
   *
   * While the deal runs this is the number that has actually landed there — the
   * hands start empty and fill, so the animation is doing something visible
   * rather than replaying over cards that are already on the table. Afterwards
   * it is simply what the player holds.
   *
   * The one exception is an animation that will never report anything (the
   * reduced-motion setting draws no cards): hiding every hand behind a deal
   * that is not happening would leave the player staring at an empty table.
   */
  const dealDrivesHands = dealing && !!settings.animations && !!dealProgress.progress;

  const shownHandCount = useCallback(
    (player: { id: string; handCount: number }, seatIndex: number) => {
      if (!dealDrivesHands) return player.handCount;
      if (player.id === game?.youId) return player.handCount; // handled by `hand`
      // Seat order matches `dealTargets`: others first, then you last.
      return Math.min(player.handCount, dealProgress.progress?.[seatIndex] ?? 0);
    },
    [dealDrivesHands, dealProgress.progress, game?.youId],
  );

  /** Your own fan, revealed one card at a time during the deal. */
  const shownHand = useMemo(() => {
    if (!dealDrivesHands || !dealProgress.progress) return hand;
    const mine = dealProgress.progress[dealProgress.progress.length - 1] ?? 0;
    return hand.slice(0, Math.min(hand.length, mine));
  }, [dealDrivesHands, dealProgress.progress, hand]);

  /**
   * A card that has been committed to a prompt (target, colour, or the held-up
   * break) is "held", and the table is told so: on everyone else's screen that
   * card rises out of your fan. Declaring it here rather than at each prompt
   * keeps the three paths — play, hold-up, target — in one place.
   */
  const holdCard = useCallback(
    (card: Card | null) => {
      if (card) gesture({ cardUid: card.uid, kind: 'holding' });
      else gesture({ kind: 'clear' });
    },
    [gesture],
  );

  const handlePlay = useCallback(
    async (card: Card) => {
      if (!game || !canPlay[card.uid]) return;
      const def = getCardDef(card.defId);
      const needsTarget =
        (def.category === 'rule' &&
          (RULE_DEFS[def.ruleId!].needs === 'target' ||
            RULE_DEFS[def.ruleId!].needs === 'target+color')) ||
        (def.category === 'chaos' && def.chaosId === 'random-fate') ||
        (def.category === 'action' && (def.action === 'swap' || def.action === 'steal'));

      const needsColor =
        def.category === 'rule' &&
        (RULE_DEFS[def.ruleId!].needs === 'color' ||
          RULE_DEFS[def.ruleId!].needs === 'target+color');

      if (needsTarget || needsColor) {
        setSelected(card);
        holdCard(card);
        return;
      }
      setSelected(null);
      audio.play(
        def.category === 'rule'
          ? 'curse'
          : def.category === 'chaos'
            ? 'chaos'
            : def.action === 'swap' || def.action === 'steal'
              ? 'swap'
              : 'card',
      );
      const res = await act({ type: 'play', cardUid: card.uid });
      if (!res.ok && res.error) {
        setShake(true);
        window.setTimeout(() => setShake(false), 400);
        audio.play('declined');
        pushToast({ title: 'CANNOT PLAY', text: res.error, style: 'bad' });
      }
    },
    [game, canPlay, act, pushToast, holdCard],
  );

  async function playWithTarget(card: Card, targetId: string, color?: Color) {
    setSelected(null);
    setBreakCard(null);
    holdCard(null);
    const def = getCardDef(card.defId);
    audio.play(def.category === 'rule' ? 'curse' : 'chaos');
    const res = await act({ type: 'play', cardUid: card.uid, targetId, color });
    if (!res.ok && res.error) pushToast({ title: 'CANNOT PLAY', text: res.error, style: 'bad' });
  }

  async function chooseColorFor(card: Card, color: Color, targetId?: string) {
    const res = await act({ type: 'play', cardUid: card.uid, color, targetId });
    if (!res.ok && res.error) pushToast({ title: 'CANNOT PLAY', text: res.error, style: 'bad' });
    setSelected(null);
    holdCard(null);
  }

  if (!game) return null;
  if (game.phase === 'ended') return <ResultScreen />;

  const topCard = game.topCard;
  const topDef = topCard ? getCardDef(topCard.defId) : null;

  /**
   * Two pillars, not one.
   *
   * Numbers and actions are the game: they match the colour and the number and
   * they go on the discard pile. Rules (curses/rewards) and chaos break that —
   * so they are laid out separately on the side, as a stack you flip to use,
   * instead of being dealt into the same fan as the main game.
   */

  const breakCount = hand.filter(isBreakCard).length;
  /**
   * Your turn, no prompt, and not one card in hand can be played. The engine
   * lets you end the turn from here; the screen has to offer it.
   */
  const nothingToDo =
    isMyTurn &&
    !myPending &&
    !game.turnState.drew &&
    hand.length > 0 &&
    hand.every((c) => !canPlay[c.uid]);

  /**
   * Who a curse can be aimed at.
   *
   * Curses are the cards you point at a person, and you are a person: some are
   * worth taking on purpose (a Heavy Toll on yourself to dodge a worse pile, a
   * Color Prison that locks a colour you do not hold). So the list is everyone
   * still in the match, yourself included, and the chooser marks which one is
   * you. Rewards and chaos keep the old list — those are aimed at other people
   * by definition.
   */
  const selfTargetable =
    selected && getCardDef(selected.defId).category === 'rule' &&
    RULE_DEFS[getCardDef(selected.defId).ruleId!]?.kind === 'curse';
  const targetCandidates = game.players
    .filter((p) => (selfTargetable ? !p.finished : p.id !== game.youId && !p.finished))
    .sort((a, b) => (a.id === game.youId ? 1 : b.id === game.youId ? -1 : 0));

  return (
    <div className={`game-screen ${shake ? 'shake' : ''}`}>
      <div className="room-floor" />

      {/* ---------------- top bar ---------------- */}
      <div className="game-topbar">
        <span className="pill" style={{ background: 'rgba(20,9,34,0.85)', borderColor: 'rgba(217,197,255,0.3)' }}>
          <span style={{ color: 'var(--lime)', letterSpacing: '0.16em', fontWeight: 700 }}>
            {game.code}
          </span>
        </span>
        <button className="history-btn" onClick={() => setShowHistory((v) => !v)}>
          {showHistory ? 'Hide' : 'History'}
        </button>
        <button className="history-btn" onClick={leaveRoom}>
          Leave
        </button>
      </div>

      {/* ---------------- table ---------------- */}
      <div className="table-stage">
        <div
          className="table-wrap"
          style={
            {
              /* Bigger piles on a bigger table. The centre bubbles are the
                 thing you look at all game; at a fixed size they shrank into
                 the middle of a wide empty stage. */
              ['--table-scale' as string]: 'clamp(1, calc((100vh - 300px) / 620), 1.5)',
            } as React.CSSProperties
          }
        >
          {/* the ring: every other player, positioned around the table */}
          <div className="seats-ring">
            {seats.map(({ player, x, y, seatIndex }) => {
              const openHand = !!player.revealed?.length;
              return (
              <div
                key={player.id}
                className={`opponent ${player.isTurn ? 'is-turn' : ''}`}
                data-spot={x === 50 ? 'front' : x < 50 ? 'left' : 'right'}
                data-gesture={player.gesture?.kind ?? undefined}
                style={{ left: `${x}%`, top: `${y}%` }}
              >
                <div className="opponent-head">
                  <div className="seat-frame">
                    <AvatarView avatar={player.avatar} size={44} />
                    {!player.connected && <span className="offline-tag">off</span>}
                  </div>
                  <div className="opponent-id">
                    <span className="seat-name">
                      {player.name}
                      {player.isBot ? ' 🤖' : ''}
                    </span>
                    <span className="seat-meta">
                      {player.finished ? (
                        <span className="place-tag">#{player.place}</span>
                      ) : (
                        <span className="hand-count-badge">{player.handCount}</span>
                      )}
                    </span>
                  </div>
                </div>

                {/* Their hand, face down, held in the same arch as yours.
                    Every card in it is drawn — no "+2" hiding the rest — and the
                    fan packs itself tighter as the hand grows, exactly like the
                    player's own fan. A face never appears on this side of the
                    table; what does appear is the card they are pointing at. */}
                <div
                  className={`opponent-hand ${openHand ? 'is-open' : ''}`}
                  data-gesture={player.gesture?.kind ?? undefined}
                  style={
                    {
                      ['--fan-scale' as string]: `${fanGeometry(shownHandCount(player, seatIndex)).scale}`,
                      ['--fan-height' as string]: `${Math.round(fanGeometry(shownHandCount(player, seatIndex)).height)}px`,
                    } as React.CSSProperties
                  }
                >
                  {Array.from({ length: shownHandCount(player, seatIndex) }).map((_, k) => {
                    const shown = openHand ? player.revealed?.[k] : undefined;
                    // Only a *held* card is drawn. A hover gesture is
                    // deliberately invisible: pointing at a card must not lift
                    // it, ring it, or bring it forward, because all three read
                    // as a play across the table.
                    const held = player.gesture?.kind === 'holding' && player.gesture.at === k;
                    // Open Book flips the hand itself. A separate strip of tiny
                    // cards under the fan was a second, unreadable copy of a
                    // hand that was already on screen — you had to look away
                    // from the cards to see what the cards were.
                    return (
                      <CardBack
                        key={shown?.uid ?? k}
                        size="fan"
                        className={`reveal-slot ${shown ? 'is-open' : ''} ${held ? 'is-holding' : ''}`}
                        title={openHand ? 'Open Book — this hand is public' : undefined}
                        {...{
                          style: fanStyle(k, shownHandCount(player, seatIndex), held),
                        }}
                      >
                        {shown && <CardView card={shown} size="fan" className="reveal-face" />}
                      </CardBack>
                    );
                  })}
                </div>

                <div className="seat-badges">
                  {player.affectedBy.slice(0, 3).map((rid, k) => (
                    <RuleBadge key={`${rid}-${k}`} ruleId={rid} />
                  ))}
                </div>
              </div>
              );
            })}
          </div>

          {/* centre: the two piles, nothing underneath them */}
          <div className="table-center">
            <div className="area-A">
              <div className="color-orbs">
                {[...STANDARD_COLORS, ...(game.blackActive ? (['black'] as const) : [])].map((c) => (
                  <span
                    key={c}
                    className={`color-orb ${game.activeColor === c ? 'on' : ''}`}
                    style={{ background: COLOR_HEX[c], color: COLOR_HEX[c] }}
                    title={c}
                  />
                ))}
              </div>

              <div className="piles">
                <div className="pile-slot">
                  <div
                    className={`draw-pile ${!isMyTurn || myPending || game.turnState.drew ? 'disabled' : ''}`}
                    onClick={async () => {
                      if (!isMyTurn || myPending || game.turnState.drew) return;
                      audio.play('draw');
                      const res = await act({ type: 'draw' });
                      if (!res.ok && res.error) pushToast({ title: 'DRAW', text: res.error, style: 'bad' });
                    }}
                    title="Draw pile"
                  >
                    <div className="draw-stack">
                      <CardBack size="large" />
                    </div>
                    <span className="draw-count">{game.deckCount}</span>
                  </div>
                  <span className="pile-label">Draw</span>
                </div>

                <div className="pile-slot">
                  <div className="discard-slot">
                    <AnimatePresence mode="popLayout">
                      {topCard && (
                        <motion.div
                          key={topCard.uid}
                          initial={{ x: -140, y: 120, rotate: -24, scale: 0.8, opacity: 0 }}
                          animate={{ x: 0, y: 0, rotate: 0, scale: 1, opacity: 1 }}
                          transition={{ type: 'spring', stiffness: 220, damping: 20 }}
                          style={{ position: 'absolute' }}
                        >
                          <CardView card={topCard} size="large" showText />
                        </motion.div>
                      )}
                    </AnimatePresence>
                    {incoming && settings.animations && (
                      <motion.div
                        key={incoming.id}
                        className="fly-ghost"
                        initial={{ y: 210, scale: 0.85, rotate: -14, opacity: 0.85 }}
                        animate={{ y: 0, scale: 1, rotate: 0, opacity: 0 }}
                        transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
                        style={{ position: 'absolute', pointerEvents: 'none' }}
                      >
                        <CardBack size="large" />
                      </motion.div>
                    )}
                  </div>
                  <span className="pile-label">
                    {topDef?.category === 'rule' && 'Rule · '}
                    {topDef?.category === 'chaos' && 'Chaos · '}
                    Discard
                  </span>
                </div>
              </div>

              <div className="area-A-footer">
                <div className="direction-pill" title="Playing direction">
                  {game.direction === 1 ? '↻' : '↺'} {game.direction === 1 ? 'CW' : 'CCW'}
                </div>
              </div>
            </div>
          </div>

          {/* the side pillar: effects and chaos live here, separate from the main game */}
          <div className="area-B">
            <div className="effect-zone-title">
              <span>Effect Zone</span>
              <span className="effect-count">{game.rules.length}</span>
            </div>
            {effectPiles.length > 0 && (
              <div className="effect-piles">
                {effectPiles.map((pile) => (
                  <div key={pile.uid} className={`effect-pile ${pile.kind}`} title={pile.name}>
                    <span className="effect-pile-glyph">
                      <Glyph name={pile.icon} />
                    </span>
                    <span className="effect-pile-name">{pile.name}</span>
                    <span className="effect-pile-kind">{pile.kind.toUpperCase()}</span>
                  </div>
                ))}
              </div>
            )}
            <div className="effect-list">
              {game.rules.length === 0 && effectPiles.length === 0 && (
                <div className="effect-empty">
                  Nothing active.
                  <br />
                  Side cards land here.
                </div>
              )}
              {game.rules.map((rule) => {
                const def = RULE_DEFS[rule.ruleId];
                // Goblin's Touch can be moved onto one player by Curse Reversal.
                const everyone =
                  def.scope === 'global' &&
                  (rule.ruleId !== 'goblins-touch' || rule.targetIds.length > 1);
                const targets =
                  everyone
                    ? 'everyone'
                    : rule.targetIds
                        .map((id) => game.players.find((p) => p.id === id)?.name ?? '?')
                        .join(', ');
                return (
                  <div
                    key={rule.uid}
                    className={`effect-chip ${def.negative ? 'curse' : 'reward'}`}
                    title={`${def.name} — ${def.text}\nAffected: ${targets}\nCreated by ${rule.creatorName}`}
                  >
                    <span style={{ width: 15, height: 15, display: 'block' }}>
                      <Glyph name={def.icon} />
                    </span>
                    <span>{def.name}</span>
                    <span className="chip-targets">
                      {everyone ? 'ALL' : targets}
                    </span>
                    {rule.data.color && (
                      <span
                        style={{
                          width: 8,
                          height: 8,
                          borderRadius: '50%',
                          background: COLOR_HEX[rule.data.color],
                          border: '1.5px solid rgba(0,0,0,0.5)',
                        }}
                      />
                    )}
                    {rule.ruleId === 'compound-tax' && (
                      <span style={{ fontWeight: 700 }}>{rule.data.coins ?? 0}/3</span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* ---------------- bottom HUD ---------------- */}
      <div className="game-hud">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
          <div className="turn-banner">
            <span className="dot" style={{ background: isMyTurn ? 'var(--lime)' : 'var(--light-purple)' }} />
            {isMyTurn
              ? 'YOUR TURN'
              : `${game.players.find((p) => p.id === game.turnPlayerId)?.name ?? '…'}'s turn`}
          </div>
        </div>
        <div style={{ display: 'flex', justifyContent: 'center', gap: 8, marginBottom: 4 }}>
          {/* End turn appears once you have drawn — and always when your turn
              has nothing left to do. Without the second case the banner can say
              YOUR TURN with no playable card and no button to press, which is
              the dead end players report as the game freezing. */}
          {isMyTurn && !myPending && (game.turnState.drew || nothingToDo) && (
            <Btn
              variant={nothingToDo && !game.turnState.drew ? 'lime' : 'ghost'}
              size="small"
              onClick={async () => {
                const res = await act({ type: 'pass' });
                if (!res.ok && res.error) {
                  pushToast({ title: 'CANNOT END TURN', text: res.error, style: 'bad' });
                }
              }}
            >
              {nothingToDo && !game.turnState.drew ? 'End turn — nothing to play' : 'End turn'}
            </Btn>
          )}
          {me && me.affectedBy.includes('oracle') && (
            <div className="row" style={{ gap: 6, alignItems: 'center' }}>
              <span style={{ fontSize: 11, color: 'var(--lavender)' }}>Oracle — peek at:</span>
              {game.players
                .filter((p) => p.id !== game.youId && !p.finished)
                .map((p) => (
                  <Btn
                    key={p.id}
                    variant="ghost"
                    size="tiny"
                    onClick={async () => {
                      const res = await act({ type: 'peek', targetId: p.id });
                      if (res.ok) setPeek({ name: p.name, cards: (res.cards as Card[]) ?? [] });
                      else pushToast({ title: 'ORACLE', text: res.error ?? 'Unavailable', style: 'bad' });
                    }}
                  >
                    {p.name}
                  </Btn>
                ))}
            </div>
          )}
        </div>
        <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: 6 }}>
          <span className="muted">
            {me?.name} · {hand.length} in hand
            {breakCount > 0 && ` · ${breakCount} break`}
          </span>
        </div>

        <div className="hand-row">
          <div className="my-hand">
            <div
              style={
                { ['--hand-gaps' as string]: `${Math.max(1, shownHand.length - 1)}` } as React.CSSProperties
              }
              className={`hand-rail ${
                shownHand.length > 16
                  ? 'densest'
                  : shownHand.length > 11
                    ? 'dense'
                    : shownHand.length > 7
                      ? 'tight'
                      : ''
              }`}
            >
              {shownHand.length === 0 && <div className="hand-empty">No cards left.</div>}
              {shownHand.map((card, i) => {
                const playable = !!canPlay[card.uid];
                const breakCard = isBreakCard(card);
                const def = getCardDef(card.defId);
                // A hand held, not a row of tiles: the cards overlap, the middle
                // of the fan rises and the ends tilt away — the shape of cards
                // fanned in the player's own hand.
                const n = shownHand.length;
                const mid = (n - 1) / 2;
                const off = mid === 0 ? 0 : (i - mid) / mid; // -1 … 1
                const rot = off * 8;
                // the raise, not the drop: the middle of the fan lifts and the
                // ends stay on the baseline, so no card can dip off the bottom
                // edge of the screen on a short window
                const lift = -(1 - off * off) * 22;
                const isSelected = selected?.uid === card.uid;
                return (
                  <div
                    key={card.uid}
                    className={`hand-card ${playable ? 'playable' : 'unplayable'} ${
                      breakCard ? 'is-break' : ''
                    } ${isSelected ? 'selected' : ''}`}
                    style={{
                      ['--rot' as string]: `${rot}deg`,
                      ['--lift' as string]: `${lift}px`,
                      // Stacking is CSS's job (`:hover` lifts a card in front of
                      // its neighbours). An inline index here always won, so the
                      // raised card stayed buried behind the one on its right.
                      ['--stack' as string]: `${i}`,
                    }}
                    onClick={() => {
                      if (breakCard) {
                        // A break is picked up, never fired from the hand: it
                        // comes to the middle of the screen to be read first.
                        if (!isMyTurn) {
                          audio.play('error');
                          pushToast({ title: 'NOT YET', text: 'Wait for your turn.', style: 'bad' });
                          return;
                        }
                        openBreak(card);
                        return;
                      }
                      if (playable) {
                        audio.play('click');
                        void handlePlay(card);
                      } else {
                        audio.play('error');
                        const reason = !isMyTurn
                          ? 'Wait for your turn.'
                          : 'That card does not match the current colour, number or symbol.';
                        pushToast({ title: 'NOT PLAYABLE', text: reason, style: 'bad' });
                      }
                    }}
                    title={
                      breakCard
                        ? `${def.name} — ${playable ? 'pick it up' : 'cannot be played right now'}`
                        : undefined
                    }
                  >
                    {/* the card face already carries its CURSE / REWARD / CHAOS
                        ribbon, so nothing is added here to say it twice */}
                    <CardView card={card} showText={false} />
                    {playable && !breakCard && <span className="playable-dot" />}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* ---------------- prompts ---------------- */}
      {myPending && myPending.type === 'draw2-response' && (
        <div className="prompt-card gummy-panel">
          <div className="prompt-title">Draw Two incoming</div>
          <div className="prompt-text">
            You must draw <strong>{myPending.amount}</strong> card
            {myPending.amount === 1 ? '' : 's'} — or stack another Draw Two.
          </div>
          <div className="prompt-actions">
            <Btn
              variant="lime"
              onClick={() => {
                audio.play('draw');
                void act({ type: 'respond-draw2' });
              }}
            >
              Draw {myPending.amount}
            </Btn>
            {game.youHand
              .filter((c) =>
                myPending.options
                  ? myPending.options.includes(c.uid)
                  : getCardDef(c.defId).action === 'draw2',
              )
              .slice(0, 3)
              .map((c) => (
                <Btn
                  key={c.uid}
                  variant="ghost"
                  onClick={() => {
                    audio.play('card');
                    void act({ type: 'respond-draw2', stackCardUid: c.uid });
                  }}
                >
                  Stack +2
                </Btn>
              ))}
          </div>
        </div>
      )}

      {myPending && myPending.type === 'choose-target' && (
        <div className="prompt-card gummy-panel">
          <div className="prompt-title">{myPending.effect === 'random-fate' ? 'Random Fate' : 'Choose a target'}</div>
          <div className="prompt-text">{myPending.reason}</div>
          <div className="prompt-actions">
            {myPending.candidates.map((id) => {
              const p = game.players.find((x) => x.id === id);
              return (
                <Btn
                  key={id}
                  variant="ghost"
                  onClick={() => {
                    void act({ type: 'choose-target', targetId: id });
                  }}
                >
                  {p?.name}
                </Btn>
              );
            })}
          </div>
        </div>
      )}

      {myPending && myPending.type === 'choose-cards' && (
        <div className="prompt-card gummy-panel">
          <div className="prompt-title">Hand Trim</div>
          <div className="prompt-text">Select up to {myPending.max} cards to discard (no effects).</div>
          <div className="row" style={{ gap: 6, flexWrap: 'wrap', justifyContent: 'center', marginBottom: 10 }}>
            {game.youHand.map((c) => {
              const on = trimMode.includes(c.uid);
              return (
                <div
                  key={c.uid}
                  onClick={() =>
                    setTrimMode((prev) =>
                      prev.includes(c.uid)
                        ? prev.filter((x) => x !== c.uid)
                        : prev.length < myPending.max
                          ? [...prev, c.uid]
                          : prev,
                    )
                  }
                  style={{ cursor: 'pointer', outline: on ? '3px solid var(--lime)' : 'none', borderRadius: 12 }}
                >
                  <CardView card={c} size="small" />
                </div>
              );
            })}
          </div>
          <div className="prompt-actions">
            <Btn
              variant="lime"
              onClick={() => {
                void act({ type: 'choose-cards', cardUids: trimMode });
                setTrimMode([]);
              }}
            >
              {trimMode.length ? `Discard ${trimMode.length}` : 'Keep all'}
            </Btn>
          </div>
        </div>
      )}

      {myPending && myPending.type === 'choose-reward' && (
        <div className="prompt-card gummy-panel">
          <div className="prompt-title">Boon Theft</div>
          <div className="prompt-text">{myPending.reason}</div>
          <div className="prompt-actions">
            {myPending.options.map((uid) => {
              const rule = game.rules.find((r) => r.uid === uid);
              return (
                <Btn key={uid} variant="ghost" onClick={() => act({ type: 'choose-reward', ruleUid: uid })}>
                  {rule ? RULE_DEFS[rule.ruleId].name : 'Reward'}
                </Btn>
              );
            })}
          </div>
        </div>
      )}

      {myPending && myPending.type === 'choose-curse' && (
        <div className="prompt-card gummy-panel">
          <div className="prompt-title">Curse Reversal</div>
          <div className="prompt-text">{myPending.reason}</div>
          <div className="prompt-actions">
            {myPending.options.map((uid) => {
              const rule = game.rules.find((r) => r.uid === uid);
              return (
                <Btn key={uid} variant="ghost" onClick={() => act({ type: 'choose-curse', ruleUid: uid })}>
                  {rule ? RULE_DEFS[rule.ruleId].name : 'Curse'}
                </Btn>
              );
            })}
          </div>
        </div>
      )}

      {/* pick which card to steal — the victim's hand, face down, in front of you */}
      {myPending && myPending.type === 'choose-hand-card' && (
        <StealPicker
          targetName={game.players.find((p) => p.id === myPending.targetId)?.name ?? 'their'}
          count={myPending.count}
          reason={myPending.reason}
          onPick={(index) => {
            audio.play('swap');
            void act({ type: 'choose-hand-card', index });
          }}
        />
      )}

      {/* a break card, brought to the middle to be read before it is played */}
      {breakCard && !selected && (
        <BreakConfirm
          key={breakCard.uid}
          card={breakCard}
          playable={!!canPlay[breakCard.uid]}
          reason={
            !isMyTurn ? 'Wait for your turn.' : 'You can only play one break card per turn.'
          }
          onCancel={() => {
            setBreakCard(null);
            holdCard(null);
          }}
          onConfirm={() => {
            const card = breakCard;
            setBreakCard(null);
            void handlePlay(card);
          }}
        />
      )}

      {/* targeting chooser for swap / steal / targeted rules */}
      <AnimatePresence>
        {selected && (
          <TargetModal
            card={selected}
            onClose={() => {
              setSelected(null);
              holdCard(null);
            }}
            onConfirm={(targetId, color) => {
              if (targetId) void playWithTarget(selected, targetId, color);
              else if (color) void chooseColorFor(selected, color);
            }}
            candidates={targetCandidates}
            youId={game.youId}
          />
        )}
      </AnimatePresence>

      {/* cards that are travelling between seats or from the deck */}
      {settings.animations && flights.length > 0 && (
        <CardFlights
          flights={flights}
          seatAt={seatAt}
          youId={game.youId}
          onDone={dropFlight}
        />
      )}

      {/* notifications */}
      <Notifications />

      {/* effects */}
      {fxVisible && settings.animations && fxVisible.kind === 'dark' && (
        <div key={fxVisible.seq} className="dark-wash" />
      )}
      {fxVisible && settings.animations && fxVisible.kind === 'goblin' && (
        <div key={fxVisible.seq} className="goblin-wave" />
      )}
      {/* the ritual: shuffle, then deal, before play begins */}
      {dealing && settings.animations && (
        <DealAnimation
          targets={dealTargets}
          myCards={game.youHand}
          onProgress={dealProgress.onProgress}
          onDone={() => setDealtFor(game.code)}
        />
      )}
      {dealing && !settings.animations && <DealSkipped onDone={() => setDealtFor(game.code)} />}

      {fxVisible && settings.animations && fxVisible.kind === 'shatter' && (
        <ShatterFx key={fxVisible.seq} />
      )}

      {showHistory && (
        <div className="side-panel gummy-panel">
          <div className="row between" style={{ marginBottom: 8 }}>
            <h3>Game history</h3>
            <Btn variant="ghost" size="tiny" onClick={() => setShowHistory(false)}>
              ✕
            </Btn>
          </div>
          <div className="log-list">
            {[...game.log].reverse().map((l) => (
              <div key={l.seq} className={`log-item ${l.tone ?? ''}`}>
                {l.text}
              </div>
            ))}
          </div>
        </div>
      )}

      {peek && (
        <Modal onClose={() => setPeek(null)}>
          <div className="panel-top">
            <h2 className="panel-title">{peek.name}&apos;s hand</h2>
            <Btn variant="ghost" size="tiny" onClick={() => setPeek(null)}>
              ✕
            </Btn>
          </div>
          <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
            {peek.cards.map((c) => (
              <CardView key={c.uid} card={c} size="small" />
            ))}
            {peek.cards.length === 0 && <p className="muted">Empty hand.</p>}
          </div>
        </Modal>
      )}
    </div>
  );
}

/** Players who asked for less motion get the pause without the movement. */
function DealSkipped({ onDone }: { onDone: () => void }) {
  useEffect(() => {
    const t = window.setTimeout(onDone, 400);
    return () => window.clearTimeout(t);
  }, [onDone]);
  return null;
}

function RuleBadge({ ruleId }: { ruleId: string }) {
  const def = (RULE_DEFS as Record<string, { kind: string; name: string; icon: string }>)[ruleId];
  if (!def) return null;
  return (
    <span
      className={`seat-badge ${def.kind === 'reward' ? 'reward' : 'curse'}`}
      title={def.name}
    >
      <span style={{ width: 11, height: 11, display: 'block' }}>
        <Glyph name={def.icon} />
      </span>
    </span>
  );
}

function Notifications() {
  const { toasts, dismissToast } = useStore();
  return (
    <div className="notif-stack" aria-live="polite">
      <AnimatePresence initial={false}>
        {toasts.map((t) => (
          <motion.div
            key={t.id}
            className={`notif ${t.style}`}
            initial={{ opacity: 0, x: -40, scale: 0.94 }}
            animate={{ opacity: 1, x: 0, scale: 1 }}
            exit={{ opacity: 0, x: -30, scale: 0.94 }}
            transition={{ type: 'spring', stiffness: 320, damping: 26 }}
            onClick={() => dismissToast(t.id)}
          >
            <div className="n-title">{t.title}</div>
            <div className="n-text">{t.text}</div>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}

/**
 * A break card, held up in the middle of the screen.
 *
 * Curses, rewards and chaos are the cards you cannot take back, and they used
 * to fire the instant the small card in the pillar was clicked. Now the card
 * comes to the centre, large enough to read, and waits: Confirm plays it,
 * Cancel puts it back. Nothing about what a card does lives here.
 */
function BreakConfirm({
  card,
  playable,
  reason,
  onCancel,
  onConfirm,
}: {
  card: Card;
  playable: boolean;
  reason: string;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const def = getCardDef(card.defId);
  const ruleDef = def.ruleId ? RULE_DEFS[def.ruleId] : null;
  const kind = ruleDef
    ? ruleDef.kind === 'reward'
      ? 'REWARD'
      : 'CURSE'
    : 'CHAOS';

  return (
    <motion.div
      className="break-confirm-layer"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.16 }}
      onClick={onCancel}
    >
      <motion.div
        className="break-confirm"
        initial={{ y: 60, scale: 0.86, rotate: -4 }}
        animate={{ y: 0, scale: 1, rotate: 0 }}
        exit={{ y: 40, scale: 0.9, opacity: 0 }}
        transition={{ type: 'spring', stiffness: 260, damping: 24 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className={`break-card-wrap ${def.category === 'chaos' ? 'is-chaos' : ''}`}>
          <CardView card={card} size="huge" showText />
        </div>
        <div className="break-confirm-body">
          <span className={`break-kind ${kind.toLowerCase()}`}>{kind}</span>
          <h2 className="break-name">{ruleDef?.name ?? def.name}</h2>
          <p className="break-text">{ruleDef?.text ?? def.text}</p>
          <div className="break-actions">
            <Btn variant="ghost" onClick={onCancel}>
              Put it back
            </Btn>
            <Btn variant="lime" disabled={!playable} onClick={onConfirm}>
              {playable ? 'Play it' : 'Not playable'}
            </Btn>
          </div>
          {!playable && <p className="break-hint">{reason}</p>}
        </div>
      </motion.div>
    </motion.div>
  );
}

function TargetModal({
  card,
  candidates,
  youId,
  onClose,
  onConfirm,
}: {
  card: Card;
  candidates: ClientGameState['players'];
  /** Whose list this is, so the chooser can point out "that one is you". */
  youId: string;
  onClose: () => void;
  onConfirm: (targetId?: string, color?: Color) => void;
}) {
  const def = getCardDef(card.defId);
  const ruleDef = def.ruleId ? RULE_DEFS[def.ruleId] : null;
  const [chosenColor, setChosenColor] = useState<Color | null>(null);
  const needsTarget = ruleDef
    ? ruleDef.needs.startsWith('target')
    : def.chaosId === 'random-fate' || (def.action === 'swap' || def.action === 'steal');
  const needsColor = ruleDef ? ruleDef.needs.includes('color') : false;

  return (
    <Modal onClose={onClose}>
      <div className="panel-top">
        <h2 className="panel-title">{ruleDef?.name ?? def.name}</h2>
        <Btn variant="ghost" size="tiny" onClick={onClose}>
          ✕
        </Btn>
      </div>
      <div className="row center" style={{ marginBottom: 14, gap: 14 }}>
        <CardView card={card} size="large" showText />
        <p style={{ fontSize: 13, lineHeight: 1.5, maxWidth: 250, color: 'rgba(255,247,232,0.9)' }}>
          {ruleDef?.text ?? def.text}
        </p>
      </div>
      {needsColor && (
        <div style={{ marginBottom: 14 }}>
          <div className="field">
            <span className="field-label">
              {ruleDef?.needs === 'target+color' ? 'Colour to lock' : 'Choose a colour'}
            </span>
          </div>
          <div className="row center" style={{ gap: 10 }}>
            {STANDARD_COLORS.map((c) => (
              <button
                key={c}
                onClick={() => {
                  setChosenColor(c);
                  audio.play('click');
                }}
                style={{
                  width: 44,
                  height: 44,
                  borderRadius: '50%',
                  background: COLOR_HEX[c],
                  border: chosenColor === c ? '4px solid #fff' : '3px solid var(--ink)',
                  boxShadow:
                    chosenColor === c ? `0 0 0 4px ${COLOR_HEX[c]}, 0 4px 0 rgba(0,0,0,0.4)` : '0 4px 0 rgba(0,0,0,0.4)',
                  cursor: 'pointer',
                }}
                title={c}
              />
            ))}
          </div>
          {!needsTarget && (
            <div className="row center" style={{ marginTop: 16 }}>
              <Btn
                variant="lime"
                disabled={!chosenColor}
                onClick={() => {
                  if (chosenColor) onConfirm(undefined, chosenColor);
                }}
              >
                Activate
              </Btn>
            </div>
          )}
        </div>
      )}

      {needsTarget && (
        <div>
          <div className="field">
            <span className="field-label">
              {candidates.some((p) => p.id === youId) ? 'Choose who to curse' : 'Choose a target'}
            </span>
          </div>
          <div className="row" style={{ gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
            {candidates.map((p) => {
              const isYou = p.id === youId;
              return (
                <button
                  key={p.id}
                  onClick={() => {
                    onConfirm(p.id, chosenColor ?? undefined);
                  }}
                  disabled={needsColor && !chosenColor}
                  title={isYou ? 'Curse yourself' : `Curse ${p.name}`}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 7,
                    padding: '5px 12px 5px 5px',
                    borderRadius: 999,
                    // yourself is outline-lime so it is never picked by accident
                    border: isYou ? '3px solid var(--lime)' : '3px solid var(--ink)',
                    background: isYou
                      ? 'linear-gradient(180deg, #3f5a1e, #23330f)'
                      : 'linear-gradient(180deg, var(--purple-2), var(--purple-3))',
                    color: 'var(--cream)',
                    fontSize: 12.5,
                    opacity: needsColor && !chosenColor ? 0.5 : 1,
                    cursor: needsColor && !chosenColor ? 'not-allowed' : 'pointer',
                  }}
                >
                  <span style={{ width: 28, height: 28, borderRadius: '50%', overflow: 'hidden', display: 'block' }}>
                    <AvatarView avatar={p.avatar} size={28} />
                  </span>
                  {isYou ? `${p.name} (you)` : p.name}
                </button>
              );
            })}
            {candidates.length === 0 && <p className="muted">No valid targets.</p>}
          </div>
        </div>
      )}
    </Modal>
  );
}

/** Effect Breakdown: the failed rule cracks, shakes and bursts into shards. */
function ShatterFx() {
  const shards = Array.from({ length: 18 }, (_, i) => i);
  return (
    <div className="shatter-fx" aria-hidden="true">
      <div className="shatter-core">EFFECT BROKEN</div>
      {shards.map((i) => (
        <span
          key={i}
          className="shard"
          style={{
            left: `${50 + (Math.random() - 0.5) * 46}%`,
            top: `${42 + (Math.random() - 0.5) * 30}%`,
            width: 8 + Math.random() * 16,
            height: 8 + Math.random() * 16,
            background: ['#ff7a9c', '#c7f36b', '#c9a6ff', '#ffd23f'][i % 4],
            animationDelay: `${Math.random() * 0.28}s`,
            ['--dx' as string]: `${(Math.random() - 0.5) * 260}px`,
            transform: `rotate(${Math.random() * 360}deg)`,
          }}
        />
      ))}
    </div>
  );
}
