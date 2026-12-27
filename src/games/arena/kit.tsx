import type { ComponentChildren } from 'preact';
import { useEffect, useRef } from 'preact/hooks';
import './kit.css';

/**
 * Shared bits for the grid action games (Mıknatıs Arenası, Geçmişin Peşinde,
 * Karanlık Labirent): directions, keyboard and swipe controls, the direction
 * pad and percentage positions on a square board.
 */

export type Dir = 'u' | 'd' | 'l' | 'r';
export const DIRS: Record<Dir, [number, number]> = { u: [0, -1], d: [0, 1], l: [-1, 0], r: [1, 0] };
export const isDir = (d: unknown): d is Dir => typeof d === 'string' && d in DIRS;

const KEYS: Record<string, Dir> = { ArrowUp: 'u', ArrowDown: 'd', ArrowLeft: 'l', ArrowRight: 'r', w: 'u', s: 'd', a: 'l', d: 'r', W: 'u', S: 'd', A: 'l', D: 'r' };

/** Keyboard (arrows/WASD, X stops, extra keys for abilities) and swipe on `board`. */
export function useArenaControls(opts: {
  playing: boolean;
  dir: Dir | null;
  onDir: (d: Dir | null) => void;
  keys?: Record<string, () => void>;
}) {
  const ref = useRef(opts);
  ref.current = opts;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const r = ref.current;
      if (!r.playing || e.repeat) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      const d = KEYS[e.key];
      if (d) {
        e.preventDefault();
        if (d !== r.dir) r.onDir(d);
        return;
      }
      if (e.key === 'x' || e.key === 'X') return r.onDir(null);
      const extra = r.keys?.[e.key] ?? r.keys?.[e.key.toLowerCase()] ?? (e.key === ' ' ? r.keys?.Space : undefined);
      if (extra) {
        e.preventDefault();
        extra();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return useSwipe(opts);
}

/** Finger travel that counts as a swipe. */
const SWIPE_PX = 18;

/**
 * Swipe steering for a board. The turn happens while the finger is still
 * moving, and one touch can steer many times without lifting.
 */
export function useSwipe(opts: { playing: boolean; dir: Dir | null; onDir: (d: Dir) => void }) {
  const ref = useRef(opts);
  ref.current = opts;
  const from = useRef<[number, number] | null>(null);
  /** Last direction asked for in this touch: the game answers a moment later. */
  const asked = useRef<Dir | null>(null);
  return {
    onTouchStart: (e: TouchEvent) => {
      from.current = [e.touches[0].clientX, e.touches[0].clientY];
      asked.current = ref.current.dir;
    },
    onTouchMove: (e: TouchEvent) => {
      const r = ref.current;
      if (!from.current || !r.playing) return;
      const p = e.touches[0];
      const dx = p.clientX - from.current[0];
      const dy = p.clientY - from.current[1];
      if (Math.max(Math.abs(dx), Math.abs(dy)) < SWIPE_PX) return;
      from.current = [p.clientX, p.clientY];
      const d: Dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'r' : 'l') : dy > 0 ? 'd' : 'u';
      if (d === asked.current) return;
      asked.current = d;
      r.onDir(d);
    },
    onTouchEnd: () => {
      from.current = null;
    },
  };
}

/** Button that acts when it is pressed, not when the finger lifts: Safari drops the click of a tap that overlaps another finger. Keyboard and screen readers still work through click. */
export function press(run: () => void) {
  return {
    onPointerDown: (e: PointerEvent) => {
      if (e.button === 0 && !(e.currentTarget as HTMLButtonElement).disabled) run();
    },
    onClick: (e: MouseEvent) => {
      if (e.detail === 0) run();
    },
  };
}

export function Pad({ dir, onDir, children }: { dir: Dir | null; onDir: (d: Dir | null) => void; children?: ComponentChildren }) {
  return (
    <div class="ar-controls">
      <div class="ar-pad" role="group" aria-label="Yön">
        <button type="button" class={`btn ar-u ${dir === 'u' ? 'on' : ''}`} {...press(() => onDir('u'))} aria-label="Yukarı">
          ▲
        </button>
        <button type="button" class={`btn ar-l ${dir === 'l' ? 'on' : ''}`} {...press(() => onDir('l'))} aria-label="Sola">
          ◀
        </button>
        <button type="button" class="btn ar-s" {...press(() => onDir(null))} aria-label="Dur">
          ■
        </button>
        <button type="button" class={`btn ar-r ${dir === 'r' ? 'on' : ''}`} {...press(() => onDir('r'))} aria-label="Sağa">
          ▶
        </button>
        <button type="button" class={`btn ar-d ${dir === 'd' ? 'on' : ''}`} {...press(() => onDir('d'))} aria-label="Aşağı">
          ▼
        </button>
      </div>
      {children && <div class="ar-abilities">{children}</div>}
    </div>
  );
}

/** Left/top position of a cell on a board of `size` cells, as a CSS percentage. */
export const at = (n: number, size: number) => `${(n * 100) / size}%`;

/** Steps the host clock forward in fixed steps (at most three per tick, like Kaos Meydanı). */
export function runSteps<S extends { stepAt: number }>(s: S, now: number, stepMs: number, step: (s: S, at: number) => S): S {
  let t = s;
  for (let i = 0; i < 3 && now >= t.stepAt; i++) t = { ...step(t, t.stepAt), stepAt: t.stepAt + stepMs };
  if (now >= t.stepAt) t = { ...t, stepAt: now + stepMs };
  return t;
}
