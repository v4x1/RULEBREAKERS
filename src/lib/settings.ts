import { preferredLang } from './i18n';

export interface Settings {
  sfx: boolean;
  /** The menu music. */
  music: boolean;
  animations: boolean;
  reducedMotion: boolean;
  masterVolume: number;
  sfxVolume: number;
  musicVolume: number;
  showTooltips: boolean;
  /** Size of cards on the table. Real CSS scale, not cosmetic. */
  cardScale: 'compact' | 'normal' | 'large';
  nickname: string;
  /** The language of the whole game. */
  language: 'en' | 'ar';
}

const KEY = 'rulebreakers.settings.v1';

export const DEFAULT_SETTINGS: Settings = {
  sfx: true,
  music: true,
  animations: true,
  reducedMotion: false,
  masterVolume: 0.7,
  sfxVolume: 0.8,
  musicVolume: 0.5,
  showTooltips: true,
  cardScale: 'normal',
  nickname: '',
  language: 'en',
};

export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(KEY);
    // First visit: the language the browser asks for.
    if (!raw) return { ...DEFAULT_SETTINGS, language: preferredLang() };
    return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(s: Settings) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* ignore */
  }
}

export function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}
