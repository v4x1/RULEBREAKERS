import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import type { Card as CardT } from '../../shared/types';
import { CardBack } from './Card';
import { artFor } from './cardArt';
import { audio } from '../lib/audio';

/**
 * The deal.
 *
 * A match used to cut straight to a full table: every hand already in place,
 * the discard already showing. That is the one moment in a card game where the
 * ritual matters — the shuffle, then cards going out one at a time.
 *
 * The previous version dealt *over* the finished table: the hands were already
 * sitting there, fully formed, while a duplicate card flew to each seat. That is
 * why it read as pointless — you could see the cards it was "dealing".
 *
 * So the deal is now the thing that fills the table rather than a flourish on
 * top of it. The screen renders every hand EMPTY while this runs and adds one
 * card each time one lands, so what you watch is the hand being built. The
 * engine still dealt long ago; this is presentation, and it can only ever show
 * the cards that are really there.
 */

export interface DealTarget {
  /** Where this seat sits, as a fraction of the stage. */
  x: number;
  y: number;
  /** How many cards this player receives. */
  count: number;
  me: boolean;
}

interface DealAnimationProps {
  targets: DealTarget[];
  /** The first cards of the local player's hand, so their deal reveals faces. */
  myCards: CardT[];
  /** How many cards have landed at each seat — drives the empty→full hands. */
  onProgress: (landed: number[]) => void;
  onDone: () => void;
}

const DEAL_STEP = 110; // ms between cards
const SHUFFLE_MS = 900;
const TRAVEL_MS = 0.46;

export function DealAnimation({ targets, myCards, onProgress, onDone }: DealAnimationProps) {
  const [phase, setPhase] = useState<'shuffle' | 'deal'>('shuffle');
  const [dealt, setDealt] = useState(0);
  const done = useRef(false);

  /**
   * One flying card per dealt card, in seat order: p0, p1, p2, p0, p1 …
   *
   * `slot` is where the card will sit in that hand once it lands, which is what
   * the table animates when the hand grows.
   */
  const flights = useMemo(() => {
    const total = targets.reduce((n, t) => n + t.count, 0);
    const maxCount = Math.max(...targets.map((t) => t.count), 0);
    const out: { key: string; to: DealTarget; toIndex: number; slot: number; mine: number }[] = [];
    let mineSeen = 0;
    for (let round = 0; round < maxCount; round++) {
      targets.forEach((t, ti) => {
        if (round >= t.count) return;
        out.push({
          key: `${ti}-${round}`,
          to: t,
          toIndex: ti,
          slot: round,
          mine: t.me ? mineSeen++ : -1,
        });
      });
    }
    return out.slice(0, total);
  }, [targets]);

  /** How many cards have landed at each seat so far. */
  const landed = useMemo(() => {
    const counts = targets.map(() => 0);
    for (const f of flights.slice(0, dealt)) counts[f.toIndex] += 1;
    return counts;
  }, [dealt, flights, targets]);

  useEffect(() => {
    onProgress(landed);
  }, [landed, onProgress]);

  useEffect(() => {
    const t = window.setTimeout(() => setPhase('deal'), SHUFFLE_MS);
    return () => window.clearTimeout(t);
  }, []);

  /**
   * Drive the whole deal from ONE interval.
   *
   * A per-card timeout keyed on `dealt` gets cleared and re-armed by its own
   * state change, which leaked a full interval per card (one card every two
   * seconds instead of every 120ms). A single interval that just counts is
   * immune to that.
   */
  useEffect(() => {
    if (phase !== 'deal') return;
    const id = window.setInterval(() => {
      setDealt((n) => {
        if (n + 1 < flights.length) return n + 1;
        window.clearInterval(id);
        return flights.length;
      });
    }, DEAL_STEP);
    return () => window.clearInterval(id);
  }, [phase, flights.length]);

  // Hand control back once the last card has landed.
  useEffect(() => {
    if (phase !== 'deal' || dealt < flights.length) return;
    const t = window.setTimeout(() => {
      if (done.current) return;
      done.current = true;
      onDone();
    }, 320);
    return () => window.clearTimeout(t);
  }, [phase, dealt, flights.length, onDone]);

  // One shuffle sound at the top, then a soft tap per card.
  useEffect(() => {
    audio.play('shuffle');
  }, []);
  useEffect(() => {
    if (dealt > 0) audio.play('deal');
  }, [dealt]);

  return (
    <div className="deal-layer" aria-hidden="true">
      {/* the deck itself, sitting where the draw pile will be */}
      <div className="deal-deck-anchor">
        <motion.div
          className="deal-deck"
          initial={{ scale: 0.8, opacity: 0, y: 14 }}
          animate={{ scale: phase === 'shuffle' ? 1 : 0.94, opacity: 1, y: 0 }}
          transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
        >
          <CardBack size="large" />
          {/* The pile visibly thins as cards leave it. */}
          <span className="deal-deck-depth" data-dealt={dealt} />
        </motion.div>
        {/* Riffle: the pile splits into two halves that slide together twice. */}
        {phase === 'shuffle' &&
          [-1, 1].map((side) => (
            <motion.div
              key={side}
              className="deal-half"
              initial={{ x: 0, rotate: 0, opacity: 0 }}
              animate={{
                x: [0, side * 54, side * 4, side * 46, 0],
                rotate: [0, side * 5, side * 1, side * 4, 0],
                y: [0, -6, 0, -6, 0],
                opacity: [0, 1, 1, 1, 0],
              }}
              transition={{ duration: SHUFFLE_MS / 1000, delay: 0.08, ease: 'easeInOut', times: [0, 0.3, 0.55, 0.78, 1] }}
            >
              <CardBack size="large" />
            </motion.div>
          ))}
      </div>

      {phase === 'deal' &&
        flights.slice(0, dealt).map((f) => {
          const face = f.mine >= 0 ? myCards[f.mine] : undefined;
          const art = face ? artFor(face.defId) : undefined;
          return (
            <motion.div
              key={f.key}
              className="deal-card"
              initial={{ x: 'calc(-50% + 0vw)', y: 'calc(-50% + 0vh)', rotate: 0, opacity: 0, scale: 0.92 }}
              animate={{
                // A curve, not a line: out of the pile, over, and down onto the seat.
                x: [
                  'calc(-50% + 0vw)',
                  `calc(-50% + ${((f.to.x - 0.5) * 55).toFixed(2)}vw)`,
                  `calc(-50% + ${((f.to.x - 0.5) * 100).toFixed(2)}vw)`,
                ],
                y: [
                  'calc(-50% + 0vh)',
                  `calc(-50% + ${((f.to.y - 0.5) * 50 - 5).toFixed(2)}vh)`,
                  // Land where that card sits in the hand, not at the panel centre.
                  `calc(${f.to.me ? '-40%' : '-50%'} + ${((f.to.y - 0.5) * 100).toFixed(2)}vh)`,
                ],
                rotate: [0, f.to.me ? -4 : -9, f.to.me ? 0 : -4],
                opacity: [0, 1, 1],
                scale: [0.92, 1.08, 1],
              }}
              transition={{ duration: TRAVEL_MS, ease: [0.3, 0.1, 0.2, 1], times: [0, 0.5, 1] }}
            >
              {art ? (
                <img className="deal-face" src={art} alt="" draggable={false} />
              ) : (
                <CardBack size="small" />
              )}
            </motion.div>
          );
        })}

      {phase === 'shuffle' && <div className="deal-caption">Shuffling…</div>}
      {phase === 'deal' && dealt < flights.length && <div className="deal-caption">Dealing…</div>}
    </div>
  );
}

/**
 * Hook-friendly wrapper: remembers how many cards have landed per seat.
 *
 * The table needs this to draw a hand that grows one card at a time, and it has
 * to survive re-renders without the deal restarting.
 */
export function useDealProgress(enabled: boolean) {
  const [progress, setProgress] = useState<number[] | null>(null);
  const onProgress = useCallback((landed: number[]) => setProgress(landed), []);
  useEffect(() => {
    if (!enabled) setProgress(null);
  }, [enabled]);
  return { progress, onProgress };
}
