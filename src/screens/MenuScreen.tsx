import { useStore } from '../lib/store';
import { audio } from '../lib/audio';
import { Ambient, Btn, Confetti, Logo } from '../components/ui';
import { Glyph } from '../components/Glyph';

export function MenuScreen() {
  const { setScreen } = useStore();

  const go = (s: 'play' | 'howto' | 'settings') => {
    audio.play('click');
    setScreen(s);
  };

  return (
    <div className="screen menu-screen">
      <Ambient />
      <div className="menu-stack">
        <Logo />
        <div className="sticker-bar">
          <button className="sticker sticker-play" onClick={() => go('play')} aria-label="Play">
            <StickerIcon kind="play" />
            <span className="sticker-label">Play</span>
          </button>
          <button
            className="sticker sticker-howto"
            onClick={() => go('howto')}
            aria-label="How to play"
          >
            <StickerIcon kind="howto" />
            <span className="sticker-label">How to play</span>
          </button>
          <button
            className="sticker sticker-settings"
            onClick={() => go('settings')}
            aria-label="Settings"
          >
            <StickerIcon kind="settings" />
            <span className="sticker-label">Settings</span>
          </button>
        </div>
      </div>
    </div>
  );
}

/** Hand-scribbled sticker icons: play triangle, how-to book, cog. */
function StickerIcon({ kind }: { kind: 'play' | 'howto' | 'settings' }) {
  const ink = '#1b0f2b';
  if (kind === 'play') {
    return (
      <svg className="sticker-art" viewBox="0 0 100 100" aria-hidden="true" focusable="false">
        <path
          d="M35 20c16-5 34 2 41 18 7 16-2 34-18 40-16 6-33-3-38-19-5-15 2-34 15-39Z"
          fill="rgba(255,255,255,0.28)"
          stroke={ink}
          strokeWidth="6"
          strokeLinejoin="round"
        />
        <path
          d="M40 33c0-2 2-4 4-3l25 17c2 1 2 4 0 5L44 70c-2 1-4 0-4-3V33Z"
          fill={ink}
          stroke={ink}
          strokeWidth="6"
          strokeLinejoin="round"
        />
        <path d="M46 42c3 1 6 4 7 7" stroke="rgba(255,255,255,0.55)" strokeWidth="3" fill="none" strokeLinecap="round" />
      </svg>
    );
  }
  if (kind === 'howto') {
    return (
      <svg className="sticker-art" viewBox="0 0 100 100" aria-hidden="true" focusable="false">
        <path
          d="M14 26c12-6 25-6 31 1 6-7 21-7 40 0 3 1 3 42 0 44-18 6-31 6-38 0-7 6-21 6-33 0-3-1-3-43 0-45Z"
          fill="#fffaf2"
          stroke={ink}
          strokeWidth="6"
          strokeLinejoin="round"
        />
        <path d="M50 27c0 16 0 30 0 44" stroke={ink} strokeWidth="5" strokeLinecap="round" />
        <path
          d="M22 40c6-2 14-2 20 0M22 52c6-2 14-2 20 0M58 40c6-2 14-2 20 0M58 52c6-2 14-2 20 0"
          stroke="rgba(27,15,43,0.45)"
          strokeWidth="4"
          strokeLinecap="round"
          fill="none"
        />
        <path
          d="M64 22c-2-6 3-9 7-8"
          stroke={ink}
          strokeWidth="4"
          strokeLinecap="round"
          fill="none"
        />
      </svg>
    );
  }
  return (
    <svg className="sticker-art" viewBox="0 0 100 100" aria-hidden="true" focusable="false">
      <path
        d="M50 8 61.5 22.3 79.7 20.3 77.7 38.5 92 50 77.7 61.5 79.7 79.7 61.5 77.7 50 92 38.5 77.7 20.3 79.7 22.3 61.5 8 50 22.3 38.5 20.3 20.3 38.5 22.3Z"
        fill="rgba(255,255,255,0.3)"
        stroke={ink}
        strokeWidth="6"
        strokeLinejoin="round"
      />
      <circle cx="50" cy="50" r="15" fill="#fffaf2" stroke={ink} strokeWidth="5.5" />
      <circle cx="50" cy="50" r="6" fill={ink} />
    </svg>
  );
}

export function PlayScreen() {
  const { setScreen, setNextIntent } = useStore();
  return (
    <div className="screen">
      <Ambient />
      <Confetti count={12} />
      <div className="screen-inner">
        <Logo small onClick={() => setScreen('menu')} />
        <h2
          style={{
            fontSize: 26,
            letterSpacing: '0.16em',
            textTransform: 'uppercase',
            color: 'var(--cream)',
            margin: '14px 0 18px',
            textShadow: '0 4px 0 rgba(0,0,0,0.35)',
          }}
        >
          Choose your chaos
        </h2>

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
            <p>Become the host, get a 5-letter code and invite up to 7 friends.</p>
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

        <Btn variant="ghost" style={{ marginTop: 22 }} onClick={() => setScreen('menu')}>
          ← Back
        </Btn>
      </div>
    </div>
  );
}
