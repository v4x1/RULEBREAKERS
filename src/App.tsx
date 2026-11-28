import { useEffect } from 'react';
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

  // Browsers require a gesture before audio can start.
  useEffect(() => {
    const kick = () => {
      audio.resume();
      if (settings.music) audio.startMusic();
      window.removeEventListener('pointerdown', kick);
      window.removeEventListener('keydown', kick);
    };
    window.addEventListener('pointerdown', kick);
    window.addEventListener('keydown', kick);
    return () => {
      window.removeEventListener('pointerdown', kick);
      window.removeEventListener('keydown', kick);
    };
  }, [settings.music]);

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
