import { render } from 'preact';
import { App } from './ui/App';
import { Snow } from './ui/ThemePicker';
import { applyTheme, savedTheme } from './ui/theme';
import './styles.css';
import './themes.css';

applyTheme(savedTheme());
render(
  <>
    <Snow />
    <App />
  </>,
  document.getElementById('app')!,
);
