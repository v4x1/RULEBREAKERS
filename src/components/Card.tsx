import { memo } from 'react';
import type { Card as CardT } from '../../shared/types';
import {
  ACTION_GLYPH,
  RULE_DEFS,
  getCardDef,
  tryGetCardDef,
} from '../../shared/catalogue';
import { Glyph } from './Glyph';
import { artFor } from './cardArt';

export type CardSize = 'tiny' | 'small' | 'normal' | 'large' | 'huge' | 'fan';

/** Colours that have a generated illustrated plate in /card-art. */
const PLATES = new Set(['red', 'blue', 'green', 'yellow', 'black']);

interface CardProps {
  card: CardT;
  size?: CardSize;
  className?: string;
  showText?: boolean;
  faceDown?: boolean;
  style?: React.CSSProperties;
  onClick?: () => void;
  title?: string;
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
  showText = false,
  faceDown = false,
  style,
  onClick,
  title,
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

  // The illustrated face carries the name and the rule text, so the drawn
  // internals are only a fallback for a card whose art is missing.
  const art = artFor(card.defId);

  const cornerLabel =
    def.category === 'number'
      ? String(def.number)
      : def.category === 'action'
        ? ACTION_GLYPH[def.action!] === 'draw2'
          ? '+2'
          : ''
        : '';

  return (
    <div
      className={`card ${cls} ${sizeClass} ${className}`}
      style={style}
      onClick={onClick}
      title={title ?? `${def.name}${def.text ? ` — ${def.text}` : ''}`}
      data-category={def.category}
      data-plate={art ? undefined : PLATES.has(def.color ?? '') ? def.color : undefined}
    >
      {art && <img className="card-art" src={art} alt="" aria-hidden="true" draggable={false} />}
      {def.category === 'rule' && (
        <div className="kind-ribbon">{kind === 'reward' ? 'REWARD' : 'CURSE'}</div>
      )}
      {def.category === 'chaos' && <div className="kind-ribbon">CHAOS</div>}
      <div className="card-inner" style={def.category === 'rule' || def.category === 'chaos' ? { paddingTop: 16 } : undefined}>
        {def.category === 'number' && (
          <>
            <span className="corner tl">{cornerLabel}</span>
            <span className="big-number">{def.number}</span>
            <span className="corner br">{cornerLabel}</span>
          </>
        )}
        {def.category === 'action' && (
          <>
            <span className="corner tl">{cornerLabel}</span>
            <Glyph name={ACTION_GLYPH[def.action!]} />
            <span className="card-name">{def.name}</span>
          </>
        )}
        {def.category === 'rule' && ruleDef && (
          <>
            <Glyph name={ruleDef.icon} />
            <span className="rule-title">{ruleDef.name}</span>
            {showText && <span className="tiny-text">{ruleDef.text}</span>}
            <span className="corner br" style={{ fontSize: 10 }}>
              {kind === 'reward' ? '✿' : '✦'}
            </span>
          </>
        )}
        {def.category === 'chaos' && (
          <>
            <Glyph name={
              {
                'rule-apocalypse': 'apocalypse',
                'total-exchange': 'exchange',
                'mass-draw': 'massdraw',
                'random-fate': 'fate',
                'curse-storm': 'storm',
                'clean-slate': 'slate',
                'hand-trim': 'trim',
                'boon-theft': 'boon',
                'curse-reversal': 'reversal',
                'reality-break': 'reality',
              }[def.chaosId!]
            } />
            <span className="card-name">{def.name}</span>
            {showText && <span className="tiny-text">{def.text}</span>}
          </>
        )}
        {def.shadow && (
          <div
            style={{
              position: 'absolute',
              bottom: 3,
              left: 0,
              right: 0,
              textAlign: 'center',
              fontSize: 6.5,
              letterSpacing: '0.18em',
              color: '#c9a6ff',
              fontWeight: 700,
            }}
          >
            SHADOW
          </div>
        )}
      </div>
      {(def.category === 'number' || def.category === 'action') && def.color && (
        <span className={`color-pip ${def.color}`} title={def.color} />
      )}
      {def.category === 'action' && <span className="card-stamp">ACTION</span>}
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

/** Woven emblem printed on the back of every card. */
function CardBackArt() {
  return (
    <svg className="back-art" viewBox="0 0 100 146" aria-hidden="true">
      <defs>
        <linearGradient id="backGold" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#fff0b8" />
          <stop offset="50%" stopColor="#ffc93c" />
          <stop offset="100%" stopColor="#c4890c" />
        </linearGradient>
      </defs>
      <g fill="none" stroke="#d9c5ff" strokeWidth="2" opacity="0.4">
        <ellipse cx="50" cy="73" rx="32" ry="46" strokeDasharray="3 7" />
        <circle cx="50" cy="73" r="21" strokeDasharray="2 6" opacity="0.7" />
      </g>
      <path
        d="M50 44l7 15 16 2-12 11 3 16-14-8-14 8 3-16-12-11 16-2z"
        fill="url(#backGold)"
        stroke="#1b0b2b"
        strokeWidth="2.4"
        strokeLinejoin="round"
      />
      <path d="M46 66l4-1 3 3-3 4-4-1z" fill="#3a1a5c" opacity="0.7" />
      <g fill="#c7f36b" opacity="0.85">
        <circle cx="22" cy="34" r="2.2" />
        <circle cx="78" cy="106" r="2" />
        <path d="M78 34l1.6 3.6 3.8.5-2.8 2.6.8 3.8-3.4-2-3.4 2 .8-3.8-2.8-2.6 3.8-.5z" />
      </g>
      <text x="50" y="120" textAnchor="middle" fill="#eadcff" fontSize="8.5" fontWeight="700" letterSpacing="2.2" opacity="0.8">
        RULEBREAKERS
      </text>
    </svg>
  );
}

export function CardBack({
  size = 'normal',
  count,
  label,
  className = '',
  style,
}: {
  size?: CardSize;
  count?: number;
  label?: string;
  /** State hooks (an opponent's hovered or held card) and the fan geometry. */
  className?: string;
  style?: React.CSSProperties;
}) {
  return (
    <div className={`card card-back ${size === 'normal' ? '' : size} ${className}`} style={style}>
      <CardBackArt />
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
