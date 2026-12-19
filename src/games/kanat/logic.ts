import { createRng } from '../../core/rng';

/** World size in units; the canvas scales it. */
export const W = 100;
export const H = 150;
export const BIRD_X = 28;
export const BIRD_R = 4;
export const PIPE_W = 16;
export const SPACING = 52;
export const FIRST_PIPE = 110;
export const GRAVITY = 300;
export const FLAP = -96;
export const LIVES = 3;
/** After a crash the bird is a ghost this long and flies through pipes. */
export const GHOST_SEC = 1.6;
/** Fixed physics step, so the game plays the same at any frame rate. */
export const STEP = 1 / 120;

/** Per level (Çaylak/Usta/Efsane): gap height and base scroll speed. */
export const GAPS = [56, 47, 40];
export const SPEEDS = [30, 36, 42];
/** Speed grows a little with every pipe passed, up to this factor. */
export const MAX_SPEEDUP = 1.3;

export interface Bird {
  y: number;
  vy: number;
  /** How far the world has scrolled. */
  dist: number;
  passed: number;
  lives: number;
  /** Seconds of ghost time left after a crash. */
  ghost: number;
  /** The bird waits in the air until the first flap. */
  started: boolean;
  dead: boolean;
}

export function init(): Bird {
  return { y: H / 2, vy: 0, dist: 0, passed: 0, lives: LIVES, ghost: 0, started: false, dead: false };
}

/** Center of pipe `i`'s gap: the same for everyone with this seed. */
export function gapY(seed: number, i: number, level = 1): number {
  const gap = GAPS[level] ?? GAPS[1];
  const rng = createRng((seed ^ Math.imul(i + 17, 0x2c1b3c6d)) >>> 0);
  const lo = gap / 2 + 12;
  const hi = H - gap / 2 - 16;
  return lo + rng() * (hi - lo);
}

/** Screen x of pipe `i`'s left edge. */
export function pipeX(i: number, dist: number): number {
  return FIRST_PIPE + i * SPACING - dist;
}

export function speed(passed: number, level = 1): number {
  return (SPEEDS[level] ?? SPEEDS[1]) * Math.min(MAX_SPEEDUP, 1 + passed * 0.01);
}

/** Does a bird at height `y` touch pipe `i` (scrolled by `dist`)? */
export function hitsPipe(seed: number, i: number, y: number, dist: number, level = 1): boolean {
  const x = pipeX(i, dist);
  if (BIRD_X + BIRD_R <= x || BIRD_X - BIRD_R >= x + PIPE_W) return false;
  const half = (GAPS[level] ?? GAPS[1]) / 2;
  const c = gapY(seed, i, level);
  return y - BIRD_R < c - half || y + BIRD_R > c + half;
}

/** One fixed physics step. `flap` makes the bird jump. */
export function step(b: Bird, seed: number, level: number, flap: boolean): Bird {
  if (b.dead) return b;
  if (!b.started && !flap) return b;
  const n = { ...b, started: true };
  if (flap) n.vy = FLAP;
  n.vy += GRAVITY * STEP;
  n.y += n.vy * STEP;
  n.dist += speed(n.passed, level) * STEP;
  n.ghost = Math.max(0, n.ghost - STEP);
  if (n.y < BIRD_R) {
    n.y = BIRD_R;
    n.vy = 0;
  }
  // Pipes whose right edge the bird has left behind.
  while (pipeX(n.passed, n.dist) + PIPE_W < BIRD_X - BIRD_R) n.passed++;
  const ground = n.y + BIRD_R >= H;
  const pipe = n.ghost === 0 && hitsPipe(seed, n.passed, n.y, n.dist, level);
  if (ground || pipe) return crash(n, seed, level);
  return n;
}

/** Lose a life; with lives left the bird comes back as a ghost in the next gap. */
export function crash(b: Bird, seed: number, level: number): Bird {
  const lives = b.lives - 1;
  if (lives <= 0) return { ...b, lives: 0, dead: true, y: Math.min(b.y, H - BIRD_R) };
  return { ...b, lives, y: gapY(seed, b.passed, level), vy: FLAP * 0.6, ghost: GHOST_SEC };
}

/** Most pipes one could pass in `sec` seconds at a level. */
export function maxPipes(sec: number, level: number): number {
  return Math.ceil((sec * (SPEEDS[level] ?? SPEEDS[1]) * MAX_SPEEDUP) / SPACING) + 1;
}
