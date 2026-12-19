/** "Neon tabela" logo: a glowing sign with an M and a token, next to the wordmark.
 *  Sized by the parent's font-size. Colours come from the theme variables, so it follows the seasonal themes. */
export function LogoMark() {
  return (
    <svg class="logo-mark" viewBox="0 0 64 64" aria-hidden="true">
      <rect class="logo-mark-frame" x="4" y="8" width="56" height="48" rx="12" />
      <path class="logo-mark-m" d="M15 40 V24 L23 34 L31 24 V40" />
      <circle class="logo-mark-o" cx="43" cy="32" r="8" />
      <circle class="logo-mark-dot" cx="43" cy="32" r="2.4" />
    </svg>
  );
}

export function Logo() {
  return (
    <span class="logo-lockup">
      <LogoMark />
      <span class="logo-word">
        <span class="logo-word-top">MİNİ OYUN</span>
        <span class="logo-word-main">BAR</span>
      </span>
    </span>
  );
}
