import { useEffect } from 'react';
import { motion } from 'framer-motion';
import { CardBack, CardView } from './Card';
import type { Card as CardT } from '../../shared/types';

/**
 * A card that visibly travels.
 *
 * The table used to teleport. A draw put a card in your hand with nothing
 * leading up to it; a card played by someone else simply appeared on the pile;
 * a swap rearranged hands between two frames. You could not tell what had
 * happened or where anything came from.
 *
 * This layer fixes the "from where" of it. Each event carries a small route —
 * `{ from: 'deck' | 'hand', fromId, toId }` — and this draws a ghost card along
 * it: the deck is the middle of the stage, a seat is that player's panel, your
 * hand is the bottom of the screen. Nothing here decides anything; it runs for
 * as long as the movement takes and then removes itself.
 */

export type FlightFrom = 'deck' | 'hand' | 'discard';
export type FlightTo = 'deck' | 'hand' | 'discard';

export interface CardFlight {
  id: number;
  from: FlightFrom;
  /** The seat the card left, for hand-to-hand moves. */
  fromId?: string;
  to: FlightTo;
  /** The seat the card arrived at. */
  toId?: string;
  /** How many cards travel (a draw of 2 sends two ghosts). */
  count?: number;
  /** A face to show. Only ever set for cards you are allowed to see. */
  card?: CardT;
  /** Long enough to read, short enough not to queue up. */
  ms?: number;
}

interface CardFlightsProps {
  flights: CardFlight[];
  /** Centre of each seat on the stage, in percent. */
  seatAt: (playerId: string) => { x: number; y: number } | null;
  youId: string;
  onDone: (id: number) => void;
}

/** Where a named place sits on the stage, in percent. */
function placeAt(
  place: FlightFrom | FlightTo,
  playerId: string | undefined,
  seatAt: CardFlightsProps['seatAt'],
  youId: string,
): { x: number; y: number } {
  if (place === 'deck') return { x: 50, y: 46 };
  if (place === 'discard') return { x: 56, y: 46 };
  if (place === 'hand') {
    if (playerId && playerId === youId) return { x: 50, y: 96 };
    const seat = playerId ? seatAt(playerId) : null;
    if (seat) return seat;
  }
  return { x: 50, y: 96 };
}

export function CardFlights({ flights, seatAt, youId, onDone }: CardFlightsProps) {
  return (
    <div className="flight-layer" aria-hidden="true">
      {flights.map((f) => {
        const from = placeAt(f.from, f.fromId, seatAt, youId);
        const to = placeAt(f.to, f.toId, seatAt, youId);
        const n = Math.max(1, Math.min(6, f.count ?? 1));
        return Array.from({ length: n }).map((_, i) => (
          <FlightCard
            key={`${f.id}-${i}`}
            from={from}
            to={to}
            delay={i * 90}
            ms={f.ms ?? 460}
            card={f.card}
            onDone={() => onDone(f.id)}
          />
        ));
      })}
    </div>
  );
}

function FlightCard({
  from,
  to,
  delay,
  ms,
  card,
  onDone,
}: {
  from: { x: number; y: number };
  to: { x: number; y: number };
  delay: number;
  ms: number;
  card?: CardT;
  onDone: () => void;
}) {
  /**
   * Removal must be driven by a timer, not by `onAnimationComplete`: the flight
   * is decorative, and a dropped completion callback (a tab in the background)
   * would leave a ghost card stuck on the table forever.
   */
  useEffect(() => {
    const t = window.setTimeout(onDone, delay + ms + 40);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Arc the card: up and out of the hand, then down onto the pile. A straight
  // line reads as a slide; a card leaves a hand and lands.
  const midY = Math.min(from.y, to.y) - 6;

  return (
    <motion.div
      className="flight-card"
      initial={{ left: `${from.x}%`, top: `${from.y}%`, opacity: 0, scale: 0.8, rotate: -6 }}
      animate={{
        left: [`${from.x}%`, `${(from.x + to.x) / 2}%`, `${to.x}%`],
        top: [`${from.y}%`, `${midY}%`, `${to.y}%`],
        opacity: [0, 1, 1, 0.9],
        scale: [0.8, 1, 0.95],
        rotate: [-6, 3, 0],
      }}
      transition={{ duration: ms / 1000, delay: delay / 1000, ease: [0.22, 1, 0.36, 1], times: [0, 0.45, 1] }}
    >
      {card ? <CardView card={card} size="small" /> : <CardBack size="small" />}
    </motion.div>
  );
}
