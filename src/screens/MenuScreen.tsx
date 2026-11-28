import { useStore } from '../lib/store';
import { audio } from '../lib/audio';
import { Ambient, Btn, Confetti, Logo } from '../components/ui';
import { Glyph } from '../components/Glyph';

export function MenuScreen() {
  const { setScreen, connection } = useStore();

  const go = (s: 'play' | 'howto' | 'settings') => {
    audio.play('click');
    setScreen(s);
  };

  return (
    <div className="screen">
      <Ambient />
      <Confetti count={20} />
      <div className="screen-inner" style={{ paddingTop: '1.5vh', paddingBottom: 24 }}>
        <Logo />
        <div className="menu-chips">
          <span className="menu-chip">
            <Glyph name="fate" /> 2–8 players
          </span>
          <span className="menu-chip">
            <Glyph name="goblin" /> Curses &amp; chaos
          </span>
          <span className="menu-chip">
            <Glyph name="moon" /> 5th colour
          </span>
        </div>
        <p className="tagline">Break the rules · ruin your friends</p>

        <div className="menu-buttons">
          <Btn variant="lime" size="mega" onClick={() => go('play')}>
            <span className="btn-icon">
              <Glyph name="fate" />
            </span>
            Play
          </Btn>
          <Btn onClick={() => go('howto')}>
            <span className="btn-icon">
              <Glyph name="eye" />
            </span>
            How to Play
          </Btn>
          <Btn onClick={() => go('settings')}>
            <span className="btn-icon">
              <Glyph name="lucky" />
            </span>
            Settings
          </Btn>
        </div>

        <div className="menu-status">
          <span
            style={{
              width: 8,
              height: 8,
              borderRadius: '50%',
              background:
                connection === 'online'
                  ? 'var(--lime)'
                  : connection === 'connecting'
                    ? 'var(--gold)'
                    : '#ff6b84',
              boxShadow: '0 0 8px currentColor',
            }}
          />
          {connection === 'online'
            ? 'Online · 2–8 players'
            : connection === 'connecting'
              ? 'Connecting…'
              : 'Offline — reconnecting'}
        </div>
      </div>
    </div>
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
