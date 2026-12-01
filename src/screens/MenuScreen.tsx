import { useStore } from '../lib/store';
import { audio } from '../lib/audio';
import { Ambient, Btn, Confetti, Logo } from '../components/ui';
import { Glyph } from '../components/Glyph';
import { artFor } from '../components/cardArt';

/** Real faces from the deck, tossed around the edges of the menu. */
const SHOWCASE = {
  left: ['n:red:7', 'c:mass-draw', 'a:blue:reverse'],
  right: ['n:yellow:3', 'r:goblins-touch', 'a:green:draw2'],
} as const;

function CardToss({ side }: { side: keyof typeof SHOWCASE }) {
  return (
    <div className={`menu-toss ${side}`} aria-hidden="true">
      {SHOWCASE[side].map((id) => (
        <span key={id} className="menu-toss-card">
          <span className="menu-toss-face" style={{ backgroundImage: `url("${artFor(id)}")` }} />
        </span>
      ))}
    </div>
  );
}

export function MenuScreen() {
  const { setScreen } = useStore();

  const go = (s: 'play' | 'howto' | 'settings') => {
    audio.play('click');
    setScreen(s);
  };

  return (
    <div className="screen menu-screen">
      <Ambient burst />
      <CardToss side="left" />
      <CardToss side="right" />
      <div className="menu-stack">
        <Logo />
        <div className="menu-actions">
          <button className="menu-action menu-action-play" onClick={() => go('play')}>
            <span className="menu-action-icon" aria-hidden="true">
              <PlayIcon />
            </span>
            <span className="menu-action-text">
              <b>Play</b>
            </span>
          </button>

          <button className="menu-action menu-action-howto" onClick={() => go('howto')}>
            <span className="menu-action-icon" aria-hidden="true">
              <BookIcon />
            </span>
            <span className="menu-action-text">
              <b>How to play</b>
            </span>
          </button>

          <button className="menu-action menu-action-settings" onClick={() => go('settings')}>
            <span className="menu-action-icon" aria-hidden="true">
              <CogIcon />
            </span>
            <span className="menu-action-text">
              <b>Settings</b>
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}

const INK = '#1b0f2b';

function PlayIcon() {
  return (
    <svg viewBox="0 0 100 100" aria-hidden="true" focusable="false">
      <path
        d="M35 24c0-5 5-8 9-5l37 24c4 2 4 8 0 10L44 78c-4 3-9 0-9-5V24Z"
        fill={INK}
        stroke={INK}
        strokeWidth="7"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function BookIcon() {
  return (
    <svg viewBox="0 0 100 100" aria-hidden="true" focusable="false">
      <path
        d="M12 26c13-6 27-6 34 2 7-8 22-8 41-1 4 1 4 42 0 44-19 6-33 6-41 0-8 6-21 6-34 0-4-2-4-43 0-45Z"
        fill="#fffaf2"
        stroke={INK}
        strokeWidth="7"
        strokeLinejoin="round"
      />
      <path d="M49 29v43" stroke={INK} strokeWidth="5" strokeLinecap="round" />
      <path
        d="M21 43c6-2 14-2 20 0M21 56c6-2 14-2 20 0M59 43c6-2 14-2 20 0M59 56c6-2 14-2 20 0"
        stroke={INK}
        strokeOpacity="0.4"
        strokeWidth="4.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

function CogIcon() {
  return (
    <svg viewBox="0 0 100 100" aria-hidden="true" focusable="false">
      <path
        d="M50 8 61.5 22.3 79.7 20.3 77.7 38.5 92 50 77.7 61.5 79.7 79.7 61.5 77.7 50 92 38.5 77.7 20.3 79.7 22.3 61.5 8 50 22.3 38.5 20.3 20.3 38.5 22.3Z"
        fill="#fffaf2"
        stroke={INK}
        strokeWidth="7"
        strokeLinejoin="round"
      />
      <circle cx="50" cy="50" r="14" fill={INK} />
    </svg>
  );
}

export function PlayScreen() {
  const { setScreen, setNextIntent } = useStore();
  return (
    <div className="screen">
      <Ambient burst />
      <Confetti count={12} />
      <div className="screen-inner">
        <Logo small onClick={() => setScreen('menu')} />
        <h2 className="play-heading">Choose your chaos</h2>

        <div className="play-menu-cards">
          <button
            className="menu-choice highlight"
            onClick={() => {
              audio.play('click');
              setNextIntent('create');
              setScreen('identity');
            }}
          >
            <span className="mc-icon">
              <Glyph name="apocalypse" />
            </span>
            <h3>Create Room</h3>
            <p>Become the host, get a 5-letter code and invite up to 3 friends.</p>
          </button>
          <button
            className="menu-choice"
            onClick={() => {
              audio.play('click');
              setNextIntent('join');
              setScreen('identity');
            }}
          >
            <span className="mc-icon">
              <Glyph name="exchange" />
            </span>
            <h3>Join Room</h3>
            <p>Enter a room code and jump straight into the mayhem.</p>
          </button>
        </div>

        <Btn variant="ghost" style={{ marginTop: 26 }} onClick={() => setScreen('menu')}>
          Back
        </Btn>
      </div>
    </div>
  );
}
