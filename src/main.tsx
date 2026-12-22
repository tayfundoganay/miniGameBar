import { render } from 'preact';
import { connectFavorites } from './core/favorites';
import { getAccount } from './net/account';
import { Admin, isAdminPage } from './ui/Admin';
import { App } from './ui/App';
import { Particles } from './ui/ThemePicker';
import { applyTheme, savedTheme } from './ui/theme';
import './styles.css';
import './themes.css';

applyTheme(savedTheme());
connectFavorites(getAccount());
render(
  <>
    <Particles />
    {isAdminPage() ? <Admin /> : <App />}
  </>,
  document.getElementById('app')!,
);
