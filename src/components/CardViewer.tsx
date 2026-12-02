import { useEffect, useRef, type ReactNode } from 'react';
import { motion } from 'framer-motion';
import type { Card } from '../../shared/types';
import { RULE_DEFS, getCardDef } from '../../shared/catalogue';
import { CardView } from './Card';
import { audio } from '../lib/audio';

/**
 * A card held up to be read: the card itself, as large as the screen allows,
 * with whatever you can do with it underneath. No box around it and no second
 * copy of its words; the printed face is what you read. The name and rule are
 * repeated only for screen readers.
 */
export function CardViewer({
  card,
  onClose,
  children,
  className = '',
}: {
  card: Card;
  onClose: () => void;
  /** Buttons, choices and hints shown under the card. */
  children: ReactNode;
  className?: string;
}) {
  const def = getCardDef(card.defId);
  const ruleDef = def.ruleId ? RULE_DEFS[def.ruleId] : null;
  const root = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    root.current?.focus();
    audio.play('open');
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close.current();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      audio.play('close');
    };
  }, []);

  return (
    <motion.div
      className={`card-viewer ${className}`}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.18 }}
      onClick={onClose}
    >
      <motion.div
        ref={root}
        className="card-viewer-stage"
        role="dialog"
        aria-modal="true"
        aria-label={ruleDef?.name ?? def.name}
        tabIndex={-1}
        initial={{ y: 28, scale: 0.94 }}
        animate={{ y: 0, scale: 1 }}
        transition={{ duration: 0.28, ease: [0.2, 0.8, 0.2, 1] }}
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="break-name sr-only">{ruleDef?.name ?? def.name}</h2>
        <p className="break-text sr-only">{ruleDef?.text ?? def.text}</p>
        <div className={`card-viewer-card is-${ruleDef?.kind ?? def.category}`}>
          <CardView card={card} size="huge" hires title={ruleDef?.name ?? def.name} />
        </div>
        <div className="card-viewer-side">{children}</div>
      </motion.div>
    </motion.div>
  );
}
