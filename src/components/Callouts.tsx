import { useEffect, useRef, useState } from 'react';
import type { GameEvent } from '../../shared/types';
import { RULE_DEFS } from '../../shared/catalogue';

/**
 * Comic-book shouts over the table: the moment something breaks the rules it is
 * stamped in the middle of the screen. The toasts still carry the detail (and
 * are what screen readers hear), so this layer is decoration and is hidden
 * from them.
 */
type Tone = 'sun' | 'berry' | 'sky' | 'leaf' | 'violet' | 'lime' | 'dark';

interface Shout {
  id: number;
  word: string;
  sub?: string;
  tone: Tone;
}

type Draft = Omit<Shout, 'id'>;

const SHOW_MS = 1150;

const titleCase = (text = '') => text.toLowerCase().replace(/(^|\s)\p{L}/gu, (c) => c.toUpperCase());

function shoutFor(ev: GameEvent): Draft | null {
  switch (ev.type) {
    case 'action:skip':
      return { word: 'Skip!', tone: 'sun' };
    case 'action:reverse':
      return { word: 'Reverse!', tone: 'sky' };
    case 'action:draw2':
      return { word: 'Draw 2!', tone: 'berry' };
    case 'action:draw2-stack':
      return { word: 'Stacked!', tone: 'berry' };
    case 'action:draw2-hit':
      return { word: 'Ouch!', tone: 'berry' };
    case 'action:swap':
      return { word: 'Swap!', tone: 'violet' };
    case 'action:steal':
      return { word: 'Yoink!', tone: 'leaf' };
    case 'rule:activated': {
      const def = RULE_DEFS[(ev.payload?.ruleId ?? '') as keyof typeof RULE_DEFS];
      if (!def) return null;
      return def.kind === 'reward'
        ? { word: 'Reward!', sub: def.name, tone: 'lime' }
        : { word: 'Cursed!', sub: def.name, tone: 'violet' };
    }
    case 'effect:blocked':
      return { word: 'Blocked!', sub: titleCase(ev.title), tone: 'sky' };
    case 'effect:breakdown':
      return { word: 'Broken!', tone: 'berry' };
    case 'chaos:dark':
      return { word: 'Darkness!', sub: 'Black cards are in play', tone: 'dark' };
    case 'chaos:undark':
      return null;
    default:
      return ev.type.startsWith('chaos:')
        ? { word: 'Chaos!', sub: titleCase(ev.title), tone: 'sun' }
        : null;
  }
}

/** A jagged comic burst, drawn once. */
const BURST = Array.from({ length: 36 }, (_, i) => {
  const angle = (i / 36) * Math.PI * 2;
  const long = i % 2 === 0;
  const wobble = long ? (i % 4 === 0 ? 1 : 0.93) : 0.76;
  return `${(Math.cos(angle) * 208 * wobble).toFixed(1)},${(Math.sin(angle) * 118 * wobble).toFixed(1)}`;
}).join(' ');

export function Callouts({
  events,
  myTurn,
  enabled,
}: {
  events: GameEvent[];
  myTurn: boolean;
  enabled: boolean;
}) {
  const [queue, setQueue] = useState<Shout[]>([]);
  const seen = useRef(new Set<number>());
  const nextId = useRef(0);
  const wasMyTurn = useRef(false);

  /** Never fall far behind the game: only the newest two wait their turn. */
  const add = (drafts: Draft[]) => {
    if (!drafts.length) return;
    const stamped = drafts.map((d) => ({ ...d, id: ++nextId.current }));
    setQueue((q) => [...q.slice(0, 1), ...[...q.slice(1), ...stamped].slice(-2)]);
  };

  useEffect(() => {
    const drafts: Draft[] = [];
    for (const ev of events) {
      if (seen.current.has(ev.seq)) continue;
      seen.current.add(ev.seq);
      const shout = shoutFor(ev);
      if (shout && !drafts.some((d) => d.word === shout.word && d.sub === shout.sub)) drafts.push(shout);
    }
    if (enabled) add(drafts);
  }, [events, enabled]);

  useEffect(() => {
    if (enabled && myTurn && !wasMyTurn.current) add([{ word: 'Your turn!', tone: 'lime' }]);
    wasMyTurn.current = myTurn;
  }, [myTurn, enabled]);

  const current = queue[0];
  useEffect(() => {
    if (!current) return;
    const timer = window.setTimeout(() => setQueue((q) => q.slice(1)), SHOW_MS);
    return () => window.clearTimeout(timer);
  }, [current?.id]);

  if (!enabled || !current) return null;
  return (
    <>
    <div key={`w${current.id}`} className={`callout-wash ${current.tone}`} aria-hidden="true" />
    <div key={current.id} className={`callout ${current.tone}`} aria-hidden="true">
      <svg viewBox="-220 -130 440 266">
        <polygon className="callout-shadow" points={BURST} transform="translate(0 12)" />
        <polygon className="callout-burst" points={BURST} />
      </svg>
      <div className="callout-text">
        <b>{current.word}</b>
        {current.sub && <span>{current.sub}</span>}
      </div>
    </div>
    </>
  );
}
