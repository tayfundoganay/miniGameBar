/** The logo: a cube with an M on one side and an O on the other, next to the wordmark.
 *  Sized by the parent's font-size. Colours come from the theme variables, so it follows the seasonal themes. */
export function LogoMark() {
  return (
    <svg class="logo-mark" viewBox="0 0 64 64" aria-hidden="true">
      <path class="logo-mark-top" d="M32 4 L58 18 L32 32 L6 18 Z" />
      <path class="logo-mark-left" d="M6 18 L32 32 V61 L6 47 Z" />
      <path class="logo-mark-right" d="M58 18 L32 32 V61 L58 47 Z" />
      <path class="logo-mark-m" d="M11 43.5 V27.5 L19 39 L27 36 V52.5" />
      <path class="logo-mark-o" d="M37 37.5 L53 29 V42.5 L37 51 Z" />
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
