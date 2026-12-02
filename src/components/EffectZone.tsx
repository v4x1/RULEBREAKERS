import { useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence } from 'framer-motion';
import type { ActiveRule, ClientGameState } from '../../shared/types';
import { RULE_DEFS } from '../../shared/catalogue';
import { artFor } from './cardArt';
import { AvatarView } from './Avatar';
import { CardViewer } from './CardViewer';
import { Btn } from './ui';

type Player = ClientGameState['players'][number];

/** Who an active effect is currently acting on. */
export function affectedPlayers(rule: ActiveRule, players: Player[]): Player[] {
  const def = RULE_DEFS[rule.ruleId];
  // Goblin's Touch can be moved onto one player by Curse Reversal.
  const everyone =
    def.scope === 'global' && (rule.ruleId !== 'goblins-touch' || rule.targetIds.length > 1);
  return everyone ? players : players.filter((p) => rule.targetIds.includes(p.id));
}

/**
 * Active curses and rewards, told in pictures: each one is the art of its own
 * card, with the faces of the players it is acting on, a swatch for a locked
 * colour and pips for debt coins. The words are one tap away, on the card.
 */
export function EffectZone({
  rules,
  players,
  youId,
}: {
  rules: ActiveRule[];
  players: Player[];
  youId: string;
}) {
  const [openUid, setOpenUid] = useState<string | null>(null);
  // An effect that ends while it is open simply closes.
  const open = rules.find((r) => r.uid === openUid);

  return (
    <div className="area-B">
      <div className="effect-zone-title">
        <span>Effects</span>
        <span className="effect-count">{rules.length}</span>
      </div>
      <div className="effect-list">
        {rules.length === 0 && (
          <div className="effect-empty" role="img" aria-label="No active effects">
            <i />
            <i />
          </div>
        )}
        {rules.map((rule) => {
          const def = RULE_DEFS[rule.ruleId];
          const hit = affectedPlayers(rule, players);
          const onYou = hit.some((p) => p.id === youId);
          const who =
            hit.length === players.length && players.length > 1
              ? 'everyone'
              : hit.map((p) => (p.id === youId ? 'you' : p.name)).join(', ') || 'no one';
          return (
            <button
              type="button"
              key={rule.uid}
              className={`effect-chip ${def.kind} ${onYou ? 'on-you' : ''}`}
              title={`${def.name}: ${def.text}\nAffects ${who}. Played by ${rule.creatorName}.`}
              aria-label={`${def.name}, affects ${who}`}
              onClick={() => setOpenUid(rule.uid)}
            >
              <span className="effect-art">
                <img src={artFor(`r:${rule.ruleId}`)} alt="" draggable={false} />
              </span>
              {rule.data.color && (
                <span className={`effect-swatch ${rule.data.color}`} title={rule.data.color} />
              )}
              {rule.ruleId === 'compound-tax' && (
                <span className="effect-coins" title={`${rule.data.coins ?? 0} of 3 coins`}>
                  {[0, 1, 2].map((i) => (
                    <i key={i} className={i < (rule.data.coins ?? 0) ? 'full' : ''} />
                  ))}
                </span>
              )}
              <span className="effect-faces">
                {hit.map((p) => (
                  <span key={p.id} className={`effect-face ${p.id === youId ? 'you' : ''}`}>
                    <AvatarView avatar={p.avatar} size={26} name={p.name} />
                  </span>
                ))}
              </span>
            </button>
          );
        })}
      </div>

      {createPortal(
        <AnimatePresence>
          {open && (
            <CardViewer
              key={open.uid}
              card={{ uid: open.cardUid, defId: open.defId }}
              onClose={() => setOpenUid(null)}
              className="effect-view"
            >
              <ul className="effect-who">
                {affectedPlayers(open, players).map((p) => (
                  <li key={p.id}>
                    <span className="target-face">
                      <AvatarView avatar={p.avatar} size={34} name={p.name} />
                    </span>
                    {p.id === youId ? `${p.name} (you)` : p.name}
                  </li>
                ))}
              </ul>
              <div className="break-actions">
                <Btn variant="lime" onClick={() => setOpenUid(null)}>
                  Close
                </Btn>
              </div>
            </CardViewer>
          )}
        </AnimatePresence>,
        document.body,
      )}
    </div>
  );
}
