import { createRng } from '../../core/rng';

export interface Target {
  /** Center, as a fraction of the play area (0..1). */
  x: number;
  y: number;
  /** Radius as a fraction of the play area's shorter side. */
  r: number;
}

/** Target `index` for `seed`: same sequence for everyone, and they get smaller. */
export function target(seed: number, index: number): Target {
  const rng = createRng((seed ^ Math.imul(index + 7, 0x85ebca6b)) >>> 0);
  const r = Math.max(0.035, 0.09 - index * 0.0015);
  const pad = r + 0.02;
  return { x: pad + rng() * (1 - 2 * pad), y: pad + rng() * (1 - 2 * pad), r };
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
