/** Site look, chosen per device. Each theme is a set of CSS variables in themes.css. */
export type ThemeId = 'klasik' | 'kis';

export interface ThemeInfo {
  id: ThemeId;
  name: string;
  icon: string;
  /** Browser bar colour on phones, the theme's --bg. */
  barColor: string;
}

export const THEMES: ThemeInfo[] = [
  { id: 'klasik', name: 'Klasik', icon: '🎲', barColor: '#14101f' },
  { id: 'kis', name: 'Kış', icon: '❄️', barColor: '#0b1628' },
];

const KEY = 'mgb.theme';

export function themeInfo(id: ThemeId): ThemeInfo {
  return THEMES.find((t) => t.id === id) ?? THEMES[0];
}

export function savedTheme(): ThemeId {
  try {
    const v = localStorage.getItem(KEY);
    return THEMES.some((t) => t.id === v) ? (v as ThemeId) : 'klasik';
  } catch {
    return 'klasik';
  }
}

export function applyTheme(id: ThemeId) {
  const root = document.documentElement;
  if (id === 'klasik') delete root.dataset.theme;
  else root.dataset.theme = id;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', themeInfo(id).barColor);
}

export function saveTheme(id: ThemeId) {
  applyTheme(id);
  try {
    localStorage.setItem(KEY, id);
  } catch {
    /* private mode: the theme still applies for this visit */
  }
}
