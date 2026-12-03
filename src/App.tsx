import { Fragment, useEffect, useRef } from 'react';
import { useStore } from './lib/store';
import { audio } from './lib/audio';
import { MenuScreen, PlayScreen } from './screens/MenuScreen';
import { IdentityScreen } from './screens/IdentityScreen';
import { LobbyScreen } from './screens/LobbyScreen';
import { GameScreen } from './screens/GameScreen';
import { HowToScreen } from './screens/HowToScreen';
import { SettingsScreen } from './screens/SettingsScreen';

export default function App() {
  const { screen, settings } = useStore();

  // A soft whoosh under every change of screen (not on the first one).
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    audio.play('screen');
  }, [screen]);

  // Browsers require a gesture before audio can start.
  useEffect(() => {
    const kick = () => {
      audio.resume();
      // Decode the card samples now, so the first flip is not silent.
      audio.preload();
      window.removeEventListener('pointerdown', kick);
      window.removeEventListener('keydown', kick);
    };
    window.addEventListener('pointerdown', kick);
    window.addEventListener('keydown', kick);
    return () => {
      window.removeEventListener('pointerdown', kick);
      window.removeEventListener('keydown', kick);
    };
  }, []);

  return (
    // Re-created when the language changes, so every screen starts clean in it.
    <Fragment key={settings.language}>
      <Screen screen={screen} />
      {/* A sweep of the four card colours covers every change of screen. */}
      <div key={screen} className="screen-wipe" aria-hidden="true">
        <i />
        <i />
        <i />
        <i />
      </div>
    </Fragment>
  );
}

function Screen({ screen }: { screen: ReturnType<typeof useStore>['screen'] }) {
  switch (screen) {
    case 'menu':
      return <MenuScreen />;
    case 'play':
      return <PlayScreen />;
    case 'identity':
      return <IdentityScreen />;
    case 'lobby':
      return <LobbyScreen />;
    case 'game':
      return <GameScreen />;
    case 'howto':
      return <HowToScreen />;
    case 'settings':
      return <SettingsScreen />;
    default:
      return <MenuScreen />;
  }
}
