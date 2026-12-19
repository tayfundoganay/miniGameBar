import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { THEMES, resolveTheme, saveTheme, savedTheme, themeInfo, type ThemeChoice } from './theme';

/** Small button that opens a list of site themes. The choice is kept on this device only. */
export function ThemePicker() {
  const [theme, setTheme] = useState<ThemeChoice>(savedTheme);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', close);
    };
  }, [open]);

  const pick = (id: ThemeChoice) => {
    saveTheme(id);
    setTheme(id);
    setOpen(false);
  };

  return (
    <div class="theme-picker" ref={ref}>
      <button
        class="btn small ghost theme-btn"
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        title="Tema"
        onClick={() => setOpen(!open)}
      >
        {themeInfo(theme).icon}
        <span class="theme-btn-label"> Tema</span>
      </button>
      {open && (
        <div class="theme-menu" role="menu">
          {THEMES.map((t) => (
            <button
              key={t.id}
              type="button"
              role="menuitemradio"
              aria-checked={t.id === theme}
              class={`theme-opt${t.id === theme ? ' on' : ''}`}
              onClick={() => pick(t.id)}
            >
              <span class={`theme-swatch sw-${resolveTheme(t.id)}`} aria-hidden="true" />
              {t.icon} {t.name}
              {t.id === 'oto' && <span class="theme-opt-hint">({themeInfo(resolveTheme('oto')).name})</span>}
              {t.id === theme && <span class="theme-opt-check" aria-hidden="true">✓</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * Falling snow, petals or leaves behind the page. Themes without particles hide it (see themes.css),
 * and a hidden layer costs nothing.
 */
export function Particles() {
  const flakes = useMemo(
    () =>
      Array.from({ length: 36 }, (_, i) => ({
        x: Math.random() * 100,
        size: 3 + Math.random() * 5,
        dur: 9 + Math.random() * 12,
        delay: -Math.random() * 20,
        drift: (Math.random() - 0.5) * 80,
        alpha: 0.35 + Math.random() * 0.5,
        spin: (Math.random() < 0.5 ? -1 : 1) * (180 + Math.random() * 360),
        key: i,
      })),
    [],
  );
  return (
    <div class="fx" aria-hidden="true">
      {flakes.map((f) => (
        <i
          key={f.key}
          style={`--x:${f.x}vw;--s:${f.size}px;--d:${f.dur}s;--delay:${f.delay}s;--drift:${f.drift}px;--a:${f.alpha};--spin:${f.spin}deg`}
        />
      ))}
    </div>
  );
}
