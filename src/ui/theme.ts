/** Site look, chosen per device. Each theme is a set of CSS variables in themes.css. */
export type ThemeId = 'klasik' | 'kis' | 'ilkbahar' | 'yaz' | 'sonbahar';
/** What the player picked: a theme, or "oto" to follow the season. */
export type ThemeChoice = ThemeId | 'oto';

export interface ThemeInfo {
  id: ThemeChoice;
  name: string;
  icon: string;
}

export const THEMES: ThemeInfo[] = [
  { id: 'klasik', name: 'Klasik', icon: '🎲' },
  { id: 'kis', name: 'Kış', icon: '❄️' },
  { id: 'ilkbahar', name: 'İlkbahar', icon: '🌸' },
  { id: 'yaz', name: 'Yaz', icon: '☀️' },
  { id: 'sonbahar', name: 'Sonbahar', icon: '🍁' },
  { id: 'oto', name: 'Mevsime göre', icon: '🗓️' },
];

/** Browser bar colour on phones: each theme's --bg. */
const BAR_COLOR: Record<ThemeId, string> = {
  klasik: '#14101f',
  kis: '#0b1628',
  ilkbahar: '#0f1f1a',
  yaz: '#0a1d2b',
  sonbahar: '#1c120b',
};

const KEY = 'mgb.theme';

export function themeInfo(id: ThemeChoice): ThemeInfo {
  return THEMES.find((t) => t.id === id) ?? THEMES[0];
}

/** Season of a date (northern hemisphere): Dec-Feb winter, Mar-May spring, and so on. */
export function seasonOf(date: Date): ThemeId {
  const m = date.getMonth();
  if (m === 11 || m <= 1) return 'kis';
  if (m <= 4) return 'ilkbahar';
  if (m <= 7) return 'yaz';
  return 'sonbahar';
}

export function resolveTheme(choice: ThemeChoice, now = new Date()): ThemeId {
  return choice === 'oto' ? seasonOf(now) : choice;
}

export function savedTheme(): ThemeChoice {
  try {
    const v = localStorage.getItem(KEY);
    return THEMES.some((t) => t.id === v) ? (v as ThemeChoice) : 'klasik';
  } catch {
    return 'klasik';
  }
}

export function applyTheme(choice: ThemeChoice) {
  const id = resolveTheme(choice);
  const root = document.documentElement;
  if (id === 'klasik') delete root.dataset.theme;
  else root.dataset.theme = id;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', BAR_COLOR[id]);
}

export function saveTheme(choice: ThemeChoice) {
  applyTheme(choice);
  try {
    localStorage.setItem(KEY, choice);
  } catch {
    /* private mode: the theme still applies for this visit */
  }
}
