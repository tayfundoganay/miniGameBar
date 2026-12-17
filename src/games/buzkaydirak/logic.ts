import { createRng } from '../../core/rng';

/**
 * Buz Kaydırak: a penguin on an icy grid slides in the chosen direction until
 * it hits a rock or the edge. Stop exactly on the fish to solve the puzzle.
 * Everyone gets the same puzzles (same seed); fewer moves score more.
 */

export const LEVELS = [
  { size: 7, rocks: 0.14, min: 3, max: 5 },
  { size: 8, rocks: 0.15, min: 5, max: 7 },
  { size: 9, rocks: 0.16, min: 7, max: 11 },
];
export const DIRS = [
  { id: 'up', dx: 0, dy: -1, key: 'ArrowUp', icon: '⬆️' },
  { id: 'down', dx: 0, dy: 1, key: 'ArrowDown', icon: '⬇️' },
  { id: 'left', dx: -1, dy: 0, key: 'ArrowLeft', icon: '⬅️' },
  { id: 'right', dx: 1, dy: 0, key: 'ArrowRight', icon: '➡️' },
] as const;
export type Dir = (typeof DIRS)[number];

export interface Puzzle {
  size: number;
  rocks: boolean[];
  start: number;
  goal: number;
  /** Fewest moves that solve it. */
  par: number;
}

/** Where a slide from `pos` in direction `d` stops. */
export function slide(p: Pick<Puzzle, 'size' | 'rocks'>, pos: number, d: { dx: number; dy: number }): number {
  let x = pos % p.size;
  let y = Math.floor(pos / p.size);
  for (;;) {
    const nx = x + d.dx;
    const ny = y + d.dy;
    if (nx < 0 || ny < 0 || nx >= p.size || ny >= p.size || p.rocks[ny * p.size + nx]) return y * p.size + x;
    x = nx;
    y = ny;
  }
}

/** Fewest moves from `from` to every reachable stopping cell. */
export function distances(p: Pick<Puzzle, 'size' | 'rocks'>, from: number): Map<number, number> {
  const dist = new Map<number, number>([[from, 0]]);
  const queue = [from];
  while (queue.length) {
    const cur = queue.shift()!;
    for (const d of DIRS) {
      const next = slide(p, cur, d);
      if (!dist.has(next)) {
        dist.set(next, dist.get(cur)! + 1);
        queue.push(next);
      }
    }
  }
  return dist;
}

/** The n-th puzzle of a round. Same seed, level and n give the same puzzle everywhere. */
export function puzzle(seed: number, level: number, n: number): Puzzle {
  const L = LEVELS[level] ?? LEVELS[1];
  const rng = createRng((seed ^ Math.imul(n + 1, 0x9e3779b1)) >>> 0);
  let best: Puzzle | null = null;
  for (let attempt = 0; attempt < 300; attempt++) {
    const cells = L.size * L.size;
    const rocks = Array.from({ length: cells }, () => rng() < L.rocks);
    const free = rocks.flatMap((r, i) => (r ? [] : [i]));
    if (free.length < 4) continue;
    const start = free[Math.floor(rng() * free.length)];
    const dist = distances({ size: L.size, rocks }, start);
    const fits = [...dist].filter(([, d]) => d >= L.min && d <= L.max);
    if (fits.length) {
      const [goal, par] = fits[Math.floor(rng() * fits.length)];
      return { size: L.size, rocks, start, goal, par };
    }
    // Keep the hardest one found so far as a fallback.
    const far = [...dist].reduce((a, b) => (b[1] > a[1] ? b : a));
    if (far[1] >= 2 && (!best || far[1] > best.par)) best = { size: L.size, rocks, start, goal: far[0], par: far[1] };
  }
  return best!;
}

/** Points for solving a puzzle in `moves` (par is the best possible). */
export function solvePoints(par: number, moves: number): number {
  if (moves <= par) return 3;
  if (moves <= par + 2) return 2;
  return 1;
}
