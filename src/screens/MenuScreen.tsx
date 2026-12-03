import { useStore } from '../lib/store';
import { audio } from '../lib/audio';
import { Ambient, Btn, Confetti, Logo } from '../components/ui';
import { BookIcon, CogIcon, CreateIcon, JoinIcon, PlayIcon } from '../components/icons';

export function MenuScreen() {
  const { setScreen, settings, updateSettings } = useStore();

  const go = (s: 'play' | 'howto' | 'settings') => {
    setScreen(s);
  };

  return (
    <div className="screen menu-screen">
      <Ambient burst />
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
      <button
        className="lang-chip"
        translate="no"
        onClick={() => updateSettings({ language: settings.language === 'ar' ? 'en' : 'ar' })}
        aria-label="Language"
      >
        {settings.language === 'ar' ? 'English' : 'العربية'}
      </button>
    </div>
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
              <CreateIcon />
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
              <JoinIcon />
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
