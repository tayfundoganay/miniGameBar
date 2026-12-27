import { useEffect, useState } from 'preact/hooks';

/**
 * Phones, upright or on their side. While a round runs they get the focused
 * game screen (see `FocusBar.tsx`). Keep in step with the media queries marked
 * "phone" in styles.css.
 */
export const PHONE_QUERY = '(max-width: 820px), (max-height: 500px) and (pointer: coarse)';

export function isPhone(): boolean {
  return typeof matchMedia !== 'undefined' && matchMedia(PHONE_QUERY).matches;
}

export function usePhone(): boolean {
  const [phone, setPhone] = useState(isPhone);
  useEffect(() => {
    const q = matchMedia(PHONE_QUERY);
    const sync = () => setPhone(q.matches);
    q.addEventListener('change', sync);
    return () => q.removeEventListener('change', sync);
  }, []);
  return phone;
}

/** Keeps the screen from dimming or locking while `on` (iOS 16.4+, Android). */
export function useWakeLock(on: boolean) {
  useEffect(() => {
    if (!on || !navigator.wakeLock) return;
    let lock: WakeLockSentinel | null = null;
    let stopped = false;
    const take = async () => {
      if (document.visibilityState !== 'visible' || (lock && !lock.released)) return;
      try {
        const next = await navigator.wakeLock.request('screen');
        if (stopped) void next.release();
        else lock = next;
      } catch {
        /* low battery mode or not allowed: the screen just dims as usual */
      }
    };
    void take();
    // The browser drops the lock when the page is hidden.
    document.addEventListener('visibilitychange', take);
    return () => {
      stopped = true;
      document.removeEventListener('visibilitychange', take);
      void lock?.release();
    };
  }, [on]);
}

/**
 * Height of the screen with the browser's bars showing. `innerHeight` grows
 * when Safari folds its bars away, and boards must not change size for that
 * in the middle of a game.
 */
export function stableHeight(): number {
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;top:0;width:0;height:100svh;visibility:hidden;pointer-events:none';
  document.body.append(probe);
  const small = probe.offsetHeight;
  probe.remove();
  return small > 0 ? Math.min(small, window.innerHeight) : window.innerHeight;
}

/** Things that need the browser's own touch handling. */
const NATIVE_TOUCH = 'button, a, input, textarea, select, label, summary';

/** `el` or something around it scrolls by itself (chat, rules, score strip). */
function inScroller(el: Element | null): boolean {
  for (let e = el; e && e !== document.body; e = e.parentElement) {
    const s = getComputedStyle(e);
    if (/auto|scroll/.test(s.overflowY) && e.scrollHeight > e.clientHeight + 1) return true;
    if (/auto|scroll/.test(s.overflowX) && e.scrollWidth > e.clientWidth + 1) return true;
  }
  return false;
}

/** A board that handles the finger itself (`touch-action: none` on it or around it). */
function onBoard(el: Element | null): boolean {
  for (let e = el; e && e !== document.body; e = e.parentElement) if (getComputedStyle(e).touchAction === 'none') return true;
  return false;
}

/**
 * Safari's own gestures that `touch-action` and `overscroll-behavior` do not
 * stop: going back with a swipe that starts near the edge, the magnifier on a
 * long press, pinching with two thumbs, and the page bouncing under a finger.
 * Pointer events, and so the games, are not affected.
 */
function holdStill(): () => void {
  const target = (e: Event) => (e.target instanceof Element ? e.target : null);
  const onStart = (e: TouchEvent) => {
    const el = target(e);
    if (e.cancelable && el && !el.closest(NATIVE_TOUCH) && onBoard(el)) e.preventDefault();
  };
  const onMove = (e: TouchEvent) => {
    const el = target(e);
    if (!e.cancelable || !el || el.closest('input, textarea, select')) return;
    // A page that is longer than the screen still has to scroll.
    const fits = document.documentElement.scrollHeight <= window.innerHeight + 1;
    if (fits && !inScroller(el)) e.preventDefault();
  };
  const onPinch = (e: Event) => {
    // Someone who zoomed in before the game can still zoom out.
    if (e.cancelable && target(e)?.closest('.stage') && (window.visualViewport?.scale ?? 1) < 1.05) e.preventDefault();
  };
  const opts = { passive: false };
  document.addEventListener('touchstart', onStart, opts);
  document.addEventListener('touchmove', onMove, opts);
  document.addEventListener('gesturestart', onPinch, opts);
  return () => {
    document.removeEventListener('touchstart', onStart);
    document.removeEventListener('touchmove', onMove);
    document.removeEventListener('gesturestart', onPinch);
  };
}

/**
 * Marks the page as "a round is running" (no pull-to-refresh, no
 * stray browser gestures) and, while the
 * on-screen keyboard is open, as `keyboard`, so styles can make room.
 */
export function usePlayingPage(on: boolean) {
  useEffect(() => {
    if (!on) return;
    const root = document.documentElement;
    root.classList.add('playing');
    const vv = window.visualViewport;
    // Zooming in also makes the visible part smaller, so take the zoom out.
    const sync = () => root.classList.toggle('keyboard', !!vv && vv.height * vv.scale < window.innerHeight - 140);
    vv?.addEventListener('resize', sync);
    const letGo = holdStill();
    return () => {
      vv?.removeEventListener('resize', sync);
      letGo();
      root.classList.remove('playing', 'keyboard');
    };
  }, [on]);
}

/** Opened from the home screen icon, without the browser's bars. */
function isStandalone(): boolean {
  return matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
}

export interface FullScreen {
  /** 'toggle': the browser can do it. 'install': only from a home screen icon (iPhone). 'none': already full screen app. */
  mode: 'toggle' | 'install' | 'none';
  on: boolean;
  toggle: () => void;
}

export function useFullScreen(): FullScreen {
  const [on, setOn] = useState(() => !!document.fullscreenElement);
  useEffect(() => {
    const sync = () => setOn(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', sync);
    return () => document.removeEventListener('fullscreenchange', sync);
  }, []);
  const toggle = () => {
    const done = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
    done.catch(() => undefined);
  };
  return { mode: isStandalone() ? 'none' : document.fullscreenEnabled ? 'toggle' : 'install', on, toggle };
}
