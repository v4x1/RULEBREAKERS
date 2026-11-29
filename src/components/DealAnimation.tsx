import { useEffect, useMemo, useRef, useState } from 'react';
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
 * ritual matters — the shuffle, then cards going out one at a time — so the
 * first state of a match is now dealt before play begins.
 *
 * The animation is presentation only: the engine has already dealt, and this
 * replays it. Nothing here can change the outcome of a game.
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
  onDone: () => void;
}

const DEAL_STEP = 140; // ms between cards
const SHUFFLE_MS = 620;

export function DealAnimation({ targets, myCards, onDone }: DealAnimationProps) {
  const [phase, setPhase] = useState<'shuffle' | 'deal'>('shuffle');
  const [dealt, setDealt] = useState(0);
  const done = useRef(false);

  /** One flying card per dealt card, in seat order: p0, p1, p0, p1 … */
  const flights = useMemo(() => {
    const total = targets.reduce((n, t) => n + t.count, 0);
    const out: { key: string; to: DealTarget; index: number; mine: number }[] = [];
    let mineSeen = 0;
    for (let round = 0; round < Math.max(...targets.map((t) => t.count), 0); round++) {
      targets.forEach((t, ti) => {
        if (round >= t.count) return;
        out.push({
          key: `${ti}-${round}`,
          to: t,
          index: out.length,
          mine: t.me ? mineSeen++ : -1,
        });
      });
    }
    return out.slice(0, total);
  }, [targets]);

  useEffect(() => {
    const t = window.setTimeout(() => setPhase('deal'), SHUFFLE_MS);
    return () => window.clearTimeout(t);
  }, []);

  /**
   * Drive the whole deal from ONE interval.
   *
   * A per-card timeout keyed on `dealt` gets cleared and re-armed by its own
   * state change, which leaked a full interval per card (one card every two
   * seconds instead of every 140ms). A single interval that just counts is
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
    audio.play('start');
  }, []);
  useEffect(() => {
    if (dealt > 0) audio.play('card');
  }, [dealt]);

  return (
    <div className="deal-layer" aria-hidden="true">
      {/* the deck itself, centred where the piles will appear */}
      <motion.div
        className="deal-deck"
        initial={{ scale: 0.7, opacity: 0, rotate: 0 }}
        animate={
          phase === 'shuffle'
            ? { scale: 1, opacity: 1, rotate: [0, -5, 5, -3, 0] }
            : { scale: 0.9, opacity: 1, rotate: 0 }
        }
        transition={
          phase === 'shuffle'
            ? { rotate: { duration: SHUFFLE_MS / 1000, ease: 'easeInOut' }, default: { duration: 0.25 } }
            : { duration: 0.25 }
        }
      >
        <CardBack size="large" />
      </motion.div>

      {phase === 'deal' &&
        flights.slice(0, dealt).map((f) => {
          const face = f.mine >= 0 ? myCards[f.mine] : undefined;
          const art = face ? artFor(face.defId) : undefined;
          return (
            <motion.div
              key={f.key}
              className="deal-card"
              initial={{ left: '50%', top: '50%', x: '-50%', y: '-50%', rotate: 0, opacity: 1 }}
              animate={{
                left: `${f.to.x * 100}%`,
                top: `${f.to.y * 100}%`,
                x: '-50%',
                y: f.to.me ? '-40%' : '-50%',
                rotate: f.to.me ? 0 : -4,
                opacity: 0.98,
              }}
              transition={{ duration: 0.34, ease: [0.22, 1, 0.36, 1] }}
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
