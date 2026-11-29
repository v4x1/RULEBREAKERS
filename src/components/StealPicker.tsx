import { useState } from 'react';
import { CardBack } from './Card';
import { Btn } from './ui';
import { audio } from '../lib/audio';

/**
 * Choose which card to steal.
 *
 * Steal One used to take a *random* card, so the card you paid for made the
 * decision for you. Now you pick: the victim's hand is dealt out face down in
 * front of you and you choose a back — you are guessing which one is worth
 * taking, which is exactly the gamble the card is named for.
 *
 * Nothing here knows what the cards are. The engine sends `count` and nothing
 * else; the index goes back as a number, so the choice is genuinely blind on
 * both sides of the wire. The owner sees their card leave, because the steal
 * is a real movement on the table.
 */

interface StealPickerProps {
  targetName: string;
  count: number;
  reason: string;
  onPick: (index: number) => void;
  /** Let the hand settle before you commit: a mis-click costs a card. */
  busy?: boolean;
}

export function StealPicker({ targetName, count, reason, onPick, busy }: StealPickerProps) {
  const [hovered, setHovered] = useState<number | null>(null);
  const [picked, setPicked] = useState<number | null>(null);

  const choose = (i: number) => {
    if (picked !== null || busy) return;
    audio.play('card');
    setPicked(i);
    // A beat of "you took that one" before the state changes under you.
    window.setTimeout(() => onPick(i), 380);
  };

  return (
    <div className="steal-picker-layer">
      <div className="steal-picker gummy-panel">
        <div className="steal-head">
          <span className="steal-kind">STEAL ONE</span>
          <h3 className="steal-title">Pick a card from {targetName}</h3>
          <p className="steal-text">{reason}</p>
        </div>

        <div className="steal-hand" role="listbox" aria-label={`${targetName}'s hand`}>
          {Array.from({ length: Math.max(1, count) }).map((_, i) => {
            const mid = (count - 1) / 2;
            const off = mid === 0 ? 0 : (i - mid) / mid;
            const isHovered = hovered === i;
            const isPicked = picked === i;
            const dimmed = picked !== null && !isPicked;
            return (
              <div
                key={i}
                className={`steal-card ${isHovered ? 'is-hover' : ''} ${isPicked ? 'is-picked' : ''} ${
                  dimmed ? 'is-dim' : ''
                }`}
                style={{
                  ['--r' as string]: `${off * 4}deg`,
                  ['--lift' as string]: `${-(1 - off * off) * 8}px`,
                  zIndex: isPicked ? 30 : isHovered ? 20 : i,
                  marginLeft: i === 0 ? 0 : count > 8 ? -58 : -34,
                }}
                role="option"
                aria-selected={isPicked}
                tabIndex={0}
                onMouseEnter={() => {
                  setHovered(i);
                  audio.play('card');
                }}
                onMouseLeave={() => setHovered((h) => (h === i ? null : h))}
                onFocus={() => setHovered(i)}
                onBlur={() => setHovered((h) => (h === i ? null : h))}
                onClick={() => choose(i)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    choose(i);
                  }
                }}
                title={`Card ${i + 1} of ${count} — you cannot see the face`}
              >
                <CardBack size="fan" />
              </div>
            );
          })}
        </div>

        <div className="steal-foot">
          <span className="steal-hint">
            {picked === null
              ? 'Hover to look, click to take. It is a guess — the faces are hidden from everyone.'
              : 'Taking it…'}
          </span>
          {picked === null && (
            <Btn variant="ghost" size="small" onClick={() => onPick(Math.floor(Math.random() * Math.max(1, count)))}>
              Take a random one
            </Btn>
          )}
        </div>
      </div>
    </div>
  );
}

export default StealPicker;
