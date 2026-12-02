import { memo } from 'react';
import type { Card as CardT } from '../../shared/types';
import { RULE_DEFS, getCardDef, tryGetCardDef } from '../../shared/catalogue';
import { CARD_BACK_ART, artFor, largeArtFor } from './cardArt';

export type CardSize = 'tiny' | 'small' | 'normal' | 'large' | 'huge' | 'fan';

interface CardProps {
  card: CardT;
  size?: CardSize;
  className?: string;
  showText?: boolean;
  faceDown?: boolean;
  style?: React.CSSProperties;
  onClick?: () => void;
  title?: string;
  /** Use the double-size face, for a card held up to be read. */
  hires?: boolean;
}

function colorClass(defColor: string | undefined, category: string, kind?: 'curse' | 'reward') {
  if (category === 'rule') return kind === 'reward' ? 'c-reward' : 'c-curse';
  if (category === 'chaos') return 'c-chaos';
  return `c-${defColor ?? 'black'}`;
}

export const CardView = memo(function CardView({
  card,
  size = 'normal',
  className = '',
  // Kept in the signature: the text now lives in the artwork, and callers still
  // pass it for the large table / prompt views.
  showText: _showText = false,
  faceDown = false,
  style,
  onClick,
  title,
  hires = false,
}: CardProps) {
  const def = tryGetCardDef(card.defId);
  const sizeClass = size === 'normal' ? '' : size;

  if (!def || faceDown) {
    return (
      <div
        className={`card card-back ${sizeClass} ${className}`}
        style={style}
        onClick={onClick}
        title={title ?? 'Hidden card'}
      >
        <CardBackArt />
      </div>
    );
  }

  const ruleDef = def.ruleId ? RULE_DEFS[def.ruleId] : undefined;
  const kind = ruleDef?.kind;
  const cls = colorClass(def.color, def.category, kind);

  // The finished face: body, glyph, name, number and rule text in one image.
  const art = hires ? largeArtFor(card.defId) : artFor(card.defId);

  return (
    <div
      className={`card ${cls} ${sizeClass} ${className}`}
      style={style}
      onClick={onClick}
      title={title ?? `${def.name}${def.text ? ` — ${def.text}` : ''}`}
      data-category={def.category}
    >
      {art && <img className="card-art" src={art} alt="" aria-hidden="true" draggable={false} />}
      {/*
        The CURSE / REWARD / CHAOS label is printed into the artwork. It stays
        here, hidden, as the card's accessible name and as the hook the layout
        uses to tell a break card from a play card — but nothing is drawn on top
        of the painted chip.
      */}
      {def.category === 'rule' && (
        <div className="kind-ribbon sr-only">{kind === 'reward' ? 'REWARD' : 'CURSE'}</div>
      )}
      {def.category === 'chaos' && <div className="kind-ribbon sr-only">CHAOS</div>}
      {/*
        Every card has a finished face — the glyph, name, number and text are
        baked into the image by `scripts/build-card-art.mjs`. There is no drawn
        fallback any more: a second set of DOM text over painted text is what
        used to double up and slide off the rails at small sizes. A card with a
        missing face now fails the art test instead of rendering a blank.
      */}
      {(def.category === 'number' || def.category === 'action') && def.color && (
        <span className={`color-pip sr-only ${def.color}`} title={def.color} />
      )}
      {card.tint && card.tint !== def.color && (
        <div
          style={{
            position: 'absolute',
            top: 2,
            right: 2,
            width: 9,
            height: 9,
            borderRadius: '50%',
            background: 'var(--green)',
            border: '1.5px solid #123',
            zIndex: 6,
          }}
          title="Transformed into GREEN by Goblin's Touch"
        />
      )}
    </div>
  );
});

export function CardByDefId({ defId, ...rest }: { defId: string } & Omit<CardProps, 'card'>) {
  const def = getCardDef(defId);
  return <CardView card={{ uid: `preview-${defId}`, defId: def.id }} {...rest} />;
}

/**
 * The back of every face-down card.
 *
 * It used to be an SVG emblem drawn in the browser — a compromise from when
 * there was no back artwork. The supplied sheet has one, so the back is now the
 * same kind of image as the faces: painted once, identical at every size.
 */
function CardBackArt({ className = '' }: { className?: string }) {
  return (
    <img
      className={`card-art card-back-art ${className}`}
      src={CARD_BACK_ART}
      alt=""
      aria-hidden="true"
      draggable={false}
    />
  );
}

export function CardBack({
  size = 'normal',
  count,
  label,
  className = '',
  style,
  title,
  children,
}: {
  size?: CardSize;
  count?: number;
  label?: string;
  /** State hooks (an opponent's hovered or held card) and the fan geometry. */
  className?: string;
  style?: React.CSSProperties;
  title?: string;
  /**
   * The card's face, for a hand that is open. Laid over the back and turned
   * away until the slot is flipped — the back and the face are one card, not
   * two, so a reveal never moves anything.
   */
  children?: React.ReactNode;
}) {
  return (
    <div
      className={`card card-back ${size === 'normal' ? '' : size} ${className}`}
      style={style}
      title={title}
    >
      <CardBackArt className="reveal-back" />
      {children}
      {count !== undefined && (
        <span
          style={{
            position: 'absolute',
            bottom: 4,
            right: 5,
            background: 'rgba(0,0,0,0.65)',
            borderRadius: 8,
            padding: '0 5px',
            fontSize: 10,
            fontWeight: 700,
            color: '#fff',
          }}
        >
          {count}
        </span>
      )}
      {label && (
        <span
          style={{
            position: 'absolute',
            bottom: -16,
            left: '50%',
            transform: 'translateX(-50%)',
            fontSize: 9,
            whiteSpace: 'nowrap',
            color: 'var(--lavender)',
            fontWeight: 600,
          }}
        >
          {label}
        </span>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Generated art layer                                                 */
/* Card bodies are illustrated plates (numbers/actions/keywords/back).  */
/* The plate is painted by CSS; this layer only draws the emblem.       */
/* ------------------------------------------------------------------ */
