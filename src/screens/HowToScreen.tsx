import { useState } from 'react';
import { useStore } from '../lib/store';
import { Ambient, Btn, Logo, Panel } from '../components/ui';
import { CardView } from '../components/Card';
import { AvatarPlaceholder } from '../components/Avatar';
import { SHADOW_PACK } from '../../shared/catalogue';

const SECTIONS = [
  { id: 'basics', label: '1 · Basics' },
  { id: 'matching', label: '2 · Matching' },
  { id: 'drawing', label: '3 · Drawing' },
  { id: 'actions', label: '4 · Actions' },
  { id: 'rules', label: '5 · Rule cards' },
  { id: 'curses', label: '6 · Curses' },
  { id: 'rewards', label: '7 · Rewards' },
  { id: 'chaos', label: '8 · Chaos' },
  { id: 'dark', label: '9 · Dark Curse' },
  { id: 'breakdown', label: '10 · Breakdown' },
  { id: 'winning', label: '11 · Winning' },
];

const preview = (defId: string, size: 'small' | 'large' = 'small') => (
  <CardView key={defId} card={{ uid: `p-${defId}`, defId }} size={size} showText />
);

export function HowToScreen() {
  const { setScreen } = useStore();
  const [active, setActive] = useState('basics');

  function jump(id: string) {
    setActive(id);
    document.getElementById(`howto-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  return (
    <div className="screen" style={{ overflowY: 'auto' }}>
      <Ambient />
      <div style={{ width: '100%', maxWidth: 1080, position: 'relative', zIndex: 2 }}>
        <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 6 }}>
          <Logo small onClick={() => setScreen('menu')} />
        </div>

        <div className="row center" style={{ marginBottom: 12 }}>
          <h2
            style={{
              fontSize: 24,
              letterSpacing: '0.14em',
              textTransform: 'uppercase',
              textShadow: '0 4px 0 rgba(0,0,0,0.35)',
            }}
          >
            How to play
          </h2>
        </div>

        <div className="howto-layout">
          <nav className="howto-nav">
            {SECTIONS.map((s) => (
              <button key={s.id} className={active === s.id ? 'active' : ''} onClick={() => jump(s.id)}>
                {s.label}
              </button>
            ))}
            <Btn variant="ghost" size="small" style={{ marginTop: 10 }} onClick={() => setScreen('menu')}>
              ← Back to menu
            </Btn>
          </nav>

          <div className="howto-body">
            <Panel className="howto-section"><div id="howto-basics" />
              <h2>1 · Basics</h2>
              <p>
                2–4 players sit around the table. Everyone gets 7 cards and one card starts
                face-up in the middle. Play a matching card, stack effects, and curse your friends.
              </p>
              <p>
                The first player to empty their hand takes <strong>first place</strong> — but the match
                keeps going until only one player is left.
              </p>
              <div className="howto-cards">
                <span className="howto-portrait">
                  <AvatarPlaceholder size={44} />
                </span>
                <span className="howto-portrait">
                  <AvatarPlaceholder size={44} />
                </span>
                <span className="howto-portrait">
                  <AvatarPlaceholder size={44} />
                </span>
                <span className="pill" style={{ alignSelf: 'center' }}>7 cards each</span>
              </div>
            </Panel>

            <Panel className="howto-section"><div id="howto-matching" />
              <h2>2 · Matching numbers &amp; colours</h2>
              <p>
                Play a card that matches the top card by <strong>colour</strong>, by{' '}
                <strong>number</strong>, or — for Action cards — by <strong>symbol</strong>.
              </p>
              <div className="howto-cards">
                {preview('n:red:7:0')}
                {preview('n:blue:7:0')}
                {preview('n:red:3:0')}
                {preview('a:red:skip:0')}
                {preview('a:green:skip:0')}
              </div>
              <div className="howto-note">
                Rule and Chaos cards never need to match — they go to the Effect Zone, not the main pile.
              </div>
            </Panel>

            <Panel className="howto-section"><div id="howto-drawing" />
              <h2>3 · Drawing cards</h2>
              <ul>
                <li>Drawing is optional while you still hold a playable card.</li>
                <li>Voluntarily drawing one card lets you play it if it is playable; otherwise your turn ends.</li>
                <li>
                  With no playable card you must keep drawing until you find one — then you may play it.
                </li>
                <li>There is no automatic draw at the start of a turn.</li>
                <li>The draw pile is never reshuffled. If it runs dry, you pass.</li>
              </ul>
            </Panel>

            <Panel className="howto-section"><div id="howto-actions" />
              <h2>4 · Action cards</h2>
              <div className="howto-cards">
                {preview('a:red:skip:0')}
                {preview('a:blue:reverse:0')}
                {preview('a:green:draw2:0')}
                {preview('a:yellow:swap:0')}
                {preview('a:red:steal:0')}
              </div>
              <ul>
                <li><strong>Skip</strong> — the next player loses their turn.</li>
                <li><strong>Reverse</strong> — flips the playing direction.</li>
                <li><strong>Draw Two</strong> — the next player draws 2 or stacks another Draw Two; penalties accumulate.</li>
                <li><strong>Swap Hands</strong> — exchange hands with a chosen opponent.</li>
                <li><strong>Steal One</strong> — take a random card from a chosen opponent.</li>
              </ul>
              <div className="howto-note">
                If you play Swap Hands or Steal One as your final card, you are never forced to complete
                the exchange — you keep your victory.
              </div>
            </Panel>

            <Panel className="howto-section"><div id="howto-rules" />
              <h2>5 · Rule cards</h2>
              <p>
                Rule cards live in the <strong>Effect Zone</strong>, separate from the main pile. They stay
                active until they are destroyed or resolved. Rules can target one player, several, or everyone.
              </p>
              <div className="howto-note">
                Personal rules beat global rules when they conflict, and newer rules beat older ones.
                Removing the newest rule brings the previous one back into force.
              </div>
            </Panel>

            <Panel className="howto-section"><div id="howto-curses" />
              <h2>6 · Curses</h2>
              <div className="howto-cards">
                {preview('r:color-prison')}
                {preview('r:heavy-toll')}
                {preview('r:open-book')}
                {preview('r:goblins-touch')}
                {preview('r:dark-curse')}
              </div>
              <ul>
                <li><strong>Color Prison</strong> — target cannot play the chosen colour.</li>
                <li><strong>Action Lock</strong> — target cannot play coloured Action cards.</li>
                <li><strong>Heavy Toll</strong> — target draws 1 at the start of each turn.</li>
                <li><strong>Open Book</strong> — the target&apos;s hand is visible to everyone.</li>
                <li><strong>Number Lock</strong> — target cannot play 7, 8 or 9.</li>
                <li><strong>Color Freeze</strong> — nobody can play the frozen colour.</li>
                <li>
                  <strong>Action Tax / Reverse Tax / Compound Tax</strong> — extra draws for playing actions,
                  for reversing, or a growing tax debt every three coins.
                </li>
                <li><strong>Mirror Curse</strong> — reflects a negative effect back at its creator, once.</li>
                <li><strong>The Leech</strong> — its creator gets a random card whenever the target draws.</li>
                <li><strong>Wanted</strong> — a bounty for the first opponent to make the target draw.</li>
                <li>
                  <strong>Goblin&apos;s Touch</strong> — choose a player (yourself included): every coloured
                  card they hold or draw becomes GREEN.
                </li>
              </ul>
            </Panel>

            <Panel className="howto-section"><div id="howto-rewards" />
              <h2>7 · Rewards</h2>
              <div className="howto-cards">
                {preview('r:shield')}
                {preview('r:double-play')}
                {preview('r:draw-guard')}
                {preview('r:lucky-exit')}
                {preview('r:anti-theft')}
              </div>
              <ul>
                <li><strong>Shield</strong> — blocks the next negative Rule or Chaos effect.</li>
                <li><strong>Double Play</strong> — play two main-pile cards in one turn.</li>
                <li><strong>Color Freedom</strong> — ignores colour curses.</li>
                <li><strong>Draw Guard</strong> — reduces incoming draw penalties by 1.</li>
                <li><strong>Oracle</strong> — peek at another player&apos;s hand (one use).</li>
                <li><strong>Anti-Theft</strong> — you can&apos;t be stolen from or swapped with.</li>
                <li><strong>Lucky Exit</strong> — draw one card and end your turn (one use).</li>
              </ul>
            </Panel>

            <Panel className="howto-section"><div id="howto-chaos" />
              <h2>8 · Chaos cards</h2>
              <div className="howto-cards">
                {preview('c:rule-apocalypse')}
                {preview('c:total-exchange')}
                {preview('c:curse-storm')}
                {preview('c:clean-slate')}
                {preview('c:reality-break')}
              </div>
              <ul>
                <li><strong>Rule Apocalypse</strong> — shatter every active Rule.</li>
                <li><strong>Total Exchange</strong> — everyone passes their hand onward.</li>
                <li><strong>Mass Draw</strong> — every opponent draws two.</li>
                <li><strong>Random Fate</strong> — an opponent receives 1–5 random cards.</li>
                <li><strong>Curse Storm</strong> — every opponent receives a random Curse.</li>
                <li><strong>Clean Slate</strong> — remove all Curses affecting you.</li>
                <li><strong>Hand Trim</strong> — discard up to three cards with no effect.</li>
                <li><strong>Boon Theft</strong> — steal an active Reward for yourself.</li>
                <li><strong>Curse Reversal</strong> — send a Curse back to its creator.</li>
                <li><strong>Reality Break</strong> — play one extra card, ignoring matching.</li>
              </ul>
            </Panel>

            <Panel className="howto-section"><div id="howto-dark" />
              <h2>9 · Dark Curse &amp; Black cards</h2>
              <p>
                Activating <strong>Dark Curse</strong> introduces <strong>BLACK</strong> as a fifth colour
                and shuffles the <strong>Shadow Pack</strong> (black 0–9 and the five Actions) into the draw
                pile. Black cards match
                other Black cards, and match numbers or symbols across colours as usual.
              </p>
              <div className="howto-cards">
                {SHADOW_PACK.filter((_, i) => [0, 4, 7, 10, 14].includes(i)).map((d) => (
                  <CardView key={d.id} card={{ uid: `sp-${d.id}`, defId: d.id }} size="small" />
                ))}
              </div>
              <div className="howto-note">
                When Dark Curse is removed, undrawn Shadow cards leave the deck, Black cards in hands
                convert to a random standard colour of the same number or symbol, and a Black top card
                reverts to the last legal standard colour.
              </div>
            </Panel>

            <Panel className="howto-section"><div id="howto-breakdown" />
              <h2>10 · Effect Breakdown</h2>
              <p>
                If a player-created effect cannot complete — for example a forced draw when the pile is
                empty — the effect cracks and shatters. The original creator of that effect is punished
                with <strong>1–10 random cards</strong> (50% number, 25% action, 15% rule, 10% chaos).
              </p>
              <div className="howto-note">
                Blocked or successfully completed effects never trigger a breakdown.
              </div>
            </Panel>

            <Panel className="howto-section"><div id="howto-winning" />
              <h2>11 · Winning &amp; rankings</h2>
              <ul>
                <li>The first player to empty their hand takes first place.</li>
                <li>Play continues; each further finisher takes the next place.</li>
                <li>The match ends when only one player remains — they are ranked last.</li>
                <li>Victory is checked after your card&apos;s effect has fully resolved.</li>
                <li>There is no &quot;last card&quot; button — you just win.</li>
              </ul>
              <div className="row center" style={{ marginTop: 14 }}>
                <Btn variant="lime" onClick={() => setScreen('play')}>
                  Play now →
                </Btn>
              </div>
            </Panel>
          </div>
        </div>
      </div>
    </div>
  );
}
