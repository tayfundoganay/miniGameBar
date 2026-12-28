import { createRng } from '../../core/rng';

export interface Target {
  /** Center, as a fraction of the play area (0..1). */
  x: number;
  y: number;
  /** Radius as a fraction of the play area's shorter side. */
  r: number;
}

/** Target size per room level (Çaylak/Usta/Efsane/Kâbus): starting radius, shrink per hit, smallest. */
const SIZES = [
  { start: 0.11, shrink: 0.001, min: 0.06 },
  { start: 0.09, shrink: 0.0015, min: 0.035 },
  { start: 0.07, shrink: 0.0015, min: 0.025 },
  { start: 0.075, shrink: 0.001, min: 0.045 },
];

/** Target `index` for `seed`: same sequence for everyone, and they get smaller. */
export function target(seed: number, index: number, level = 1): Target {
  const rng = createRng((seed ^ Math.imul(index + 7, 0x85ebca6b)) >>> 0);
  const size = SIZES[level] ?? SIZES[1];
  const r = Math.max(size.min, size.start - index * size.shrink);
  const pad = r + 0.02;
  return { x: pad + rng() * (1 - 2 * pad), y: pad + rng() * (1 - 2 * pad), r };
}

/** Folds a coordinate back into [lo, hi], as if it bounced off both ends. */
function bounce(v: number, lo: number, hi: number): number {
  const span = hi - lo;
  const m = (((v - lo) % (2 * span)) + 2 * span) % (2 * span);
  return lo + (m > span ? 2 * span - m : m);
}

/** Kâbus: where a running target is `ms` after it appeared. Later targets run faster. */
export function runningTarget(seed: number, index: number, level: number, ms: number): Target {
  const t = target(seed, index, level);
  const angle = createRng((seed ^ Math.imul(index + 31, 0xc2b2ae35)) >>> 0)() * 2 * Math.PI;
  const way = (Math.min(0.6, 0.28 + index * 0.008) * Math.max(0, ms)) / 1000;
  const pad = t.r + 0.02;
  return { ...t, x: bounce(t.x + Math.cos(angle) * way, pad, 1 - pad), y: bounce(t.y + Math.sin(angle) * way, pad, 1 - pad) };
}

/** Is the point (px, py) (fractions of width/height) inside the target, for an area of w x h pixels? */
export function isHit(t: Target, px: number, py: number, w: number, h: number): boolean {
  const unit = Math.min(w, h);
  const dx = (px - t.x) * w;
  const dy = (py - t.y) * h;
  return Math.hypot(dx, dy) <= t.r * unit * 1.1; // small forgiveness for fingers
}

/** Points for a hit: faster hits are worth more (1-3). */
export function hitPoints(ms: number): number {
  return ms < 600 ? 3 : ms < 1100 ? 2 : 1;
}
