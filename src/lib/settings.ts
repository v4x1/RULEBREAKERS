export interface Settings {
  music: boolean;
  sfx: boolean;
  animations: boolean;
  reducedMotion: boolean;
  masterVolume: number;
  musicVolume: number;
  sfxVolume: number;
  showTooltips: boolean;
  /** Size of cards on the table. Real CSS scale, not cosmetic. */
  cardScale: 'compact' | 'normal' | 'large';
  nickname: string;
  avatar: string;
}

const KEY = 'rulebreakers.settings.v1';

export const DEFAULT_SETTINGS: Settings = {
  music: true,
  sfx: true,
  animations: true,
  reducedMotion: false,
  masterVolume: 0.7,
  musicVolume: 0.35,
  sfxVolume: 0.7,
  showTooltips: true,
  cardScale: 'normal',
  nickname: '',
  avatar: 'bubble',
};

export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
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
