import { memo } from 'react';
import type { Card as CardT } from '../../shared/types';
import {
  ACTION_GLYPH,
  RULE_DEFS,
  getCardDef,
  tryGetCardDef,
} from '../../shared/catalogue';
import { Glyph } from './Glyph';

export type CardSize = 'tiny' | 'small' | 'normal' | 'large' | 'huge';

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
        <span className="back-mark">RB</span>
      </div>
    );
  }

  const ruleDef = def.ruleId ? RULE_DEFS[def.ruleId] : undefined;
  const kind = ruleDef?.kind;
  const cls = colorClass(def.color, def.category, kind);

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
    >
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

export function CardBack({ size = 'normal', count, label }: { size?: CardSize; count?: number; label?: string }) {
  return (
    <div className={`card card-back ${size === 'normal' ? '' : size}`}>
      <span className="back-mark">RB</span>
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
