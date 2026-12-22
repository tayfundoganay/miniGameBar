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
 * Marks the page as "a round is running" (no pull-to-refresh) and, while the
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
    return () => {
      vv?.removeEventListener('resize', sync);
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
