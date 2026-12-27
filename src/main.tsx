import { render } from 'preact';
import { lazy, Suspense } from 'preact/compat';
import { connectFavorites } from './core/favorites';
import { getAccount } from './net/account';
import { Admin, isAdminPage } from './ui/Admin';
import { App } from './ui/App';
import { Particles } from './ui/ThemePicker';
import { applyTheme, savedTheme } from './ui/theme';
import '@fontsource-variable/nunito/index.css';
import './styles.css';
import './themes.css';

/** Sis Denizi (`?deniz`), its own page and its own chunk. */
const Deniz = lazy(() => import('./deniz/Deniz').then((m) => ({ default: m.Deniz })));
const isDenizPage = new URLSearchParams(location.search).has('deniz');

// iOS Safari shows :active (a pressed button) only when the page listens for touches.
document.addEventListener('touchstart', () => undefined, { passive: true });

applyTheme(savedTheme());
connectFavorites(getAccount());
render(
  <>
    <Particles />
    {isAdminPage() ? (
      <Admin />
    ) : isDenizPage ? (
      <Suspense fallback={<p class="loading">Limana yanaşılıyor…</p>}>
        <Deniz />
      </Suspense>
    ) : (
      <App />
    )}
  </>,
  document.getElementById('app')!,
);
