import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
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

/** Smooth acceleration and deceleration: a hand lifts a card, it does not slide on rails. */
const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const STEPS = 12;

export function CardFlights({ flights, seatAt, youId, onDone }: CardFlightsProps) {
  const layer = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = layer.current;
    if (!el) return;
    const measure = () => setBox({ w: el.clientWidth, h: el.clientHeight });
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, []);
  return (
    <div className="flight-layer" ref={layer} aria-hidden="true">
      {box.w > 0 &&
        flights.map((f) => {
          const a = placeAt(f.from, f.fromId, seatAt, youId);
          const b = placeAt(f.to, f.toId, seatAt, youId);
          const from = { x: (a.x / 100) * box.w, y: (a.y / 100) * box.h };
          const to = { x: (b.x / 100) * box.w, y: (b.y / 100) * box.h };
          const n = Math.max(1, Math.min(6, f.count ?? 1));
          return Array.from({ length: n }).map((_, i) => (
            <FlightCard
              key={`${f.id}-${i}`}
              from={from}
              to={to}
              index={i}
              count={n}
              delay={i * 85}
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
  index,
  count,
  delay,
  ms,
  card,
  onDone,
}: {
  from: { x: number; y: number };
  to: { x: number; y: number };
  index: number;
  count: number;
  delay: number;
  ms: number;
  card?: CardT;
  onDone: () => void;
}) {
  /**
   * Removal is driven by a timer, not by `onAnimationComplete`: the flight is
   * decorative, and a dropped completion callback (a tab in the background)
   * would leave a ghost card stuck on the table forever.
   */
  useEffect(() => {
    const t = window.setTimeout(onDone, delay + ms + 60);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /**
   * The path is a curve with a lifted control point, sampled once per frame of
   * a fixed budget along an eased clock. The card therefore accelerates out of
   * the pile, travels at speed in the middle and settles into place, and it
   * only ever moves with `transform`, so it stays on the compositor.
   */
  const track = useMemo(() => {
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const dist = Math.hypot(dx, dy) || 1;
    const lift = Math.min(90, 26 + dist * 0.18);
    // Fan the cards of one move slightly apart so a draw of 3 reads as three.
    const fan = (index - (count - 1) / 2) * 9;
    const cx = (from.x + to.x) / 2 + (-dy / dist) * fan;
    const cy = (from.y + to.y) / 2 - lift + (dx / dist) * fan;
    const xs: number[] = [];
    const ys: number[] = [];
    const rot: number[] = [];
    const sc: number[] = [];
    const op: number[] = [];
    const tilt = Math.max(-14, Math.min(14, dx / 30)) + (index - (count - 1) / 2) * 3;
    for (let i = 0; i <= STEPS; i++) {
      const raw = i / STEPS;
      const t = easeInOut(raw);
      const u = 1 - t;
      xs.push(u * u * from.x + 2 * u * t * cx + t * t * to.x);
      ys.push(u * u * from.y + 2 * u * t * cy + t * t * to.y);
      rot.push(tilt * Math.sin(Math.PI * raw) * (raw < 0.5 ? 1 : 0.6));
      // up off the table, then pressed down as it lands
      sc.push(0.9 + 0.2 * Math.sin(Math.PI * Math.min(1, raw * 1.1)) - 0.04 * raw);
      op.push(raw < 0.08 ? raw / 0.08 : raw > 0.94 ? (1 - raw) / 0.06 * 0.4 + 0.6 : 1);
    }
    return { xs, ys, rot, sc, op };
  }, [from.x, from.y, to.x, to.y, index, count]);

  return (
    <motion.div
      className="flight-card"
      initial={{ x: track.xs[0], y: track.ys[0], opacity: 0, scale: 0.9 }}
      animate={{ x: track.xs, y: track.ys, rotate: track.rot, scale: track.sc, opacity: track.op }}
      transition={{ duration: ms / 1000, delay: delay / 1000, ease: 'linear' }}
    >
      {card ? <CardView card={card} size="small" /> : <CardBack size="small" />}
    </motion.div>
  );
}
