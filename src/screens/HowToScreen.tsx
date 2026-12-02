import { useEffect, useState, type ComponentType, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence } from 'framer-motion';
import { useStore } from '../lib/store';
import { Ambient, Btn, Logo } from '../components/ui';
import { CardViewer } from '../components/CardViewer';
import { artFor } from '../components/cardArt';
import {
  ActionIcon,
  BasicsIcon,
  BreakIcon,
  ChaosIcon,
  CurseIcon,
  DarkIcon,
  DrawIcon,
  MatchIcon,
  RewardIcon,
  TrophyIcon,
} from '../components/icons';
import { CHAOS_DEFS, INITIAL_CURSES, INITIAL_REWARDS, RULE_DEFS, SHADOW_PACK } from '../../shared/catalogue';

type Tone = 'blue' | 'green' | 'purple' | 'gold' | 'orange' | 'night' | 'red';

const CHAPTERS: { id: string; label: string; Icon: ComponentType<{ className?: string }>; tone: Tone }[] = [
  { id: 'basics', label: 'The basics', Icon: BasicsIcon, tone: 'blue' },
  { id: 'matching', label: 'Matching', Icon: MatchIcon, tone: 'red' },
  { id: 'drawing', label: 'Drawing', Icon: DrawIcon, tone: 'purple' },
  { id: 'actions', label: 'Action cards', Icon: ActionIcon, tone: 'green' },
  { id: 'curses', label: 'Curses', Icon: CurseIcon, tone: 'purple' },
  { id: 'rewards', label: 'Rewards', Icon: RewardIcon, tone: 'gold' },
  { id: 'chaos', label: 'Chaos', Icon: ChaosIcon, tone: 'orange' },
  { id: 'dark', label: 'Dark Curse', Icon: DarkIcon, tone: 'night' },
  { id: 'breakdown', label: 'Breakdown', Icon: BreakIcon, tone: 'red' },
  { id: 'winning', label: 'Winning', Icon: TrophyIcon, tone: 'gold' },
];

const ACTIONS = [
  { id: 'a:red:skip:0', name: 'Skip', text: 'The next player loses their turn.' },
  { id: 'a:blue:reverse:0', name: 'Reverse', text: 'Flips the direction of play.' },
  { id: 'a:green:draw2:0', name: 'Draw Two', text: 'The next player draws 2, or stacks another Draw Two. Penalties add up.' },
  { id: 'a:yellow:swap:0', name: 'Swap Hands', text: 'Trade hands with an opponent you choose.' },
  { id: 'a:red:steal:0', name: 'Steal One', text: 'Take a random card from an opponent you choose.' },
];

/** Every card name and rule below comes from the game's own card list (the printed deck). */
const CURSES = INITIAL_CURSES.map((id) => RULE_DEFS[id]);
const REWARDS = INITIAL_REWARDS.map((id) => RULE_DEFS[id]);
const CHAOS = Object.values(CHAOS_DEFS);

function Chapter({
  id,
  lead,
  children,
}: {
  id: string;
  lead: ReactNode;
  children?: ReactNode;
}) {
  const c = CHAPTERS.find((x) => x.id === id)!;
  return (
    <section id={`howto-${id}`} className={`ht-chapter tone-${c.tone}`}>
      <header className="ht-head">
        <span className="ht-badge">
          <c.Icon />
        </span>
        <div>
          <h2>{c.label}</h2>
          <p className="ht-lead">{lead}</p>
        </div>
      </header>
      {children}
    </section>
  );
}

/** Cards laid out as a row, each with its name underneath. */
function Shelf({ items, onOpen }: { items: { id: string; caption: string }[]; onOpen: (id: string) => void }) {
  return (
    <div className="ht-shelf">
      {items.map((it) => (
        <button key={it.id + it.caption} className="ht-shelf-card" onClick={() => onOpen(it.id)}>
          <img src={artFor(it.id)} alt="" draggable={false} />
          <span>{it.caption}</span>
        </button>
      ))}
    </div>
  );
}

/** A card, its name, and what it does. */
function Facts({
  items,
  onOpen,
}: {
  items: { id: string; name: string; text: string }[];
  onOpen: (id: string) => void;
}) {
  return (
    <ul className="ht-facts">
      {items.map((it) => (
        <li key={it.id}>
          <button className="ht-thumb" onClick={() => onOpen(it.id)} aria-label={`Show ${it.name}`}>
            <img src={artFor(it.id)} alt="" draggable={false} />
          </button>
          <div>
            <b>{it.name}</b>
            <p>{it.text}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}

function Tip({ children }: { children: ReactNode }) {
  return (
    <div className="ht-tip">
      <i aria-hidden="true">!</i>
      <p>{children}</p>
    </div>
  );
}

export function HowToScreen() {
  const { setScreen } = useStore();
  const [active, setActive] = useState('basics');
  const [viewing, setViewing] = useState<string | null>(null);

  // The chapter in view lights up in the list.
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return;
    const seen = new Map<string, number>();
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) seen.set(e.target.id, e.isIntersecting ? e.intersectionRatio : 0);
        let best = '';
        let top = 0;
        for (const [id, r] of seen) if (r > top) [best, top] = [id, r];
        if (best) setActive(best.replace('howto-', ''));
      },
      { rootMargin: '-15% 0px -55% 0px', threshold: [0, 0.1, 0.4, 1] },
    );
    for (const c of CHAPTERS) {
      const el = document.getElementById(`howto-${c.id}`);
      if (el) io.observe(el);
    }
    return () => io.disconnect();
  }, []);

  function jump(id: string) {
    setActive(id);
    document.getElementById(`howto-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  return (
    <div className="screen ht-screen" style={{ overflowY: 'auto' }}>
      <Ambient />
      <div className="ht-wrap">
        <header className="ht-hero">
          <Logo small onClick={() => setScreen('menu')} />
          <h1>How to play</h1>
          <p>Empty your hand first. Break the rules on your way there, and make sure everyone else suffers.</p>
          <ol className="ht-steps">
            <li>
              <MatchIcon />
              <span>Match the top card</span>
            </li>
            <li>
              <CurseIcon />
              <span>Play curses on your rivals</span>
            </li>
            <li>
              <TrophyIcon />
              <span>Be first to empty your hand</span>
            </li>
          </ol>
        </header>

        <div className="ht-layout">
          <nav className="ht-nav" aria-label="Chapters">
            {CHAPTERS.map((c) => (
              <button key={c.id} className={active === c.id ? 'on' : ''} onClick={() => jump(c.id)}>
                <c.Icon />
                <span>{c.label}</span>
              </button>
            ))}
            <Btn variant="ghost" size="small" onClick={() => setScreen('menu')}>
              Back to menu
            </Btn>
          </nav>

          <div className="ht-body">
            <Chapter
              id="basics"
              lead="2 to 4 players. Everyone starts with 7 cards and one card is turned face up in the middle."
            >
              <Shelf
                onOpen={setViewing}
                items={[
                  { id: 'n:red:7:0', caption: 'Numbers' },
                  { id: 'a:blue:reverse:0', caption: 'Actions' },
                  { id: 'r:shield', caption: 'Rules' },
                  { id: 'c:rule-apocalypse', caption: 'Chaos' },
                ]}
              />
              <Tip>
                The first player to empty their hand takes first place, but the match keeps going until only one
                player is left.
              </Tip>
            </Chapter>

            <Chapter id="matching" lead="Play a card that matches the top card by colour, by number, or, for Action cards, by symbol.">
              <Shelf
                onOpen={setViewing}
                items={[
                  { id: 'n:red:7:0', caption: 'Top card' },
                  { id: 'n:blue:7:0', caption: 'Same number' },
                  { id: 'n:red:3:0', caption: 'Same colour' },
                  { id: 'a:red:skip:0', caption: 'Same colour' },
                ]}
              />
              <Tip>Rule and Chaos cards never need to match. They go to the Effect Zone instead of the main pile.</Tip>
            </Chapter>

            <Chapter id="drawing" lead="You can draw when you have nothing to play, or any time you like.">
              <ul className="ht-checks">
                <li>Drawing is optional while you still hold a playable card.</li>
                <li>Draw one on purpose and you may play it if it fits; if not, your turn ends.</li>
                <li>With nothing playable you keep drawing until you find a card that fits.</li>
                <li>Nothing is drawn for you at the start of a turn.</li>
                <li>The draw pile is never reshuffled. When it runs out, you pass.</li>
              </ul>
            </Chapter>

            <Chapter id="actions" lead="Coloured cards with a symbol instead of a number.">
              <Facts items={ACTIONS} onOpen={setViewing} />
              <Tip>
                Play Swap Hands or Steal One as your very last card and you never have to finish it. You keep the win.
              </Tip>
            </Chapter>

            <Chapter
              id="curses"
              lead="Rule cards go to the Effect Zone, separate from the main pile, and stay active until they are destroyed or resolved. Curses hurt the player you aim them at."
            >
              <Facts items={CURSES.map((d) => ({ id: `r:${d.id}`, name: d.name, text: d.text }))} onOpen={setViewing} />
              <Tip>
                When rules clash, a rule on one player beats a rule on everyone, and a newer rule beats an older one.
                Remove the newest and the one before it comes back.
              </Tip>
            </Chapter>

            <Chapter id="rewards" lead="Rewards help whoever plays them.">
              <Facts items={REWARDS.map((d) => ({ id: `r:${d.id}`, name: d.name, text: d.text }))} onOpen={setViewing} />
            </Chapter>

            <Chapter id="chaos" lead="One-shot cards that change the whole table.">
              <Facts items={CHAOS.map((d) => ({ id: `c:${d.id}`, name: d.name, text: d.text }))} onOpen={setViewing} />
            </Chapter>

            <Chapter
              id="dark"
              lead="Dark Curse adds Black as a fifth colour and shuffles the Shadow Pack into the draw pile: black 0 to 9 and the five Actions."
            >
              <div className="ht-shelf">
                {SHADOW_PACK.filter((_, i) => [0, 4, 7, 10, 14].includes(i)).map((d) => (
                  <button key={d.id} className="ht-shelf-card" onClick={() => setViewing(d.id)}>
                    <img src={artFor(d.id)} alt="" draggable={false} />
                  </button>
                ))}
              </div>
              <ul className="ht-checks">
                <li>Black cards match other Black cards, and match numbers or symbols across colours as usual.</li>
                <li>
                  When Dark Curse ends, undrawn Shadow cards leave the deck and Black cards in hands turn into a
                  random normal colour of the same number or symbol. A Black top card goes back to the last legal normal
                  colour.
                </li>
              </ul>
            </Chapter>

            <Chapter
              id="breakdown"
              lead="If an effect a player created cannot finish, such as a forced draw from an empty pile, it cracks and shatters."
            >
              <Tip>
                Whoever created it is punished with 1 to 10 random cards: half the time numbers, then 25% actions, 15%
                rules and 10% chaos. Blocked or finished effects never break.
              </Tip>
            </Chapter>

            <Chapter id="winning" lead="Everyone gets a place, not only the winner.">
              <ul className="ht-checks">
                <li>First to empty their hand takes first place.</li>
                <li>Play carries on, and each next finisher takes the next place.</li>
                <li>The match ends when one player is left. They take last place.</li>
                <li>Victory is checked after your last card has finished doing its job. There is no button to press.</li>
              </ul>
              <div className="ht-cta">
                <Btn variant="lime" size="mega" onClick={() => setScreen('play')}>
                  Play now
                </Btn>
              </div>
            </Chapter>
          </div>
        </div>
      </div>

      {createPortal(
        <AnimatePresence>
          {viewing && (
            <CardViewer
              key={viewing}
              card={{ uid: `view-${viewing}`, defId: viewing }}
              onClose={() => setViewing(null)}
              className="ht-view"
            >
              <div className="break-actions">
                <Btn variant="lime" onClick={() => setViewing(null)}>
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
