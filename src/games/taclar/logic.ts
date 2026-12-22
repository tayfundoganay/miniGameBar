import { createRng, shuffle, type Rng } from '../../core/rng';

/**
 * Taçlar: one crown in every row, column and coloured region, and no two crowns
 * touch, not even at a corner. Every board has exactly one solution, so it can
 * always be solved by thinking, never by guessing.
 */

export const DURATION = 240;
/** Points lost per hint; a solved board always pays at least 1. */
export const HINT_COST = 3;
/** Board size per level: first boards, then one bigger every `every` boards up to `max`. */
export const LEVELS = [
  { first: 5, every: 2, max: 7 },
  { first: 6, every: 2, max: 8 },
  { first: 7, every: 2, max: 9 },
];

export const sizeOf = (level: number, n: number) => {
  const L = LEVELS[level] ?? LEVELS[1];
  return Math.min(L.max, L.first + Math.floor(n / L.every));
};

export interface Crowns {
  size: number;
  /** Region number of every cell, 0 to size - 1. */
  region: number[];
  /** Column of the crown in every row. */
  solution: number[];
}

/** Up to `limit` solutions (column per row) of a region map. */
export function solve(size: number, region: number[], limit = 2): number[][] {
  const out: number[][] = [];
  const cols: number[] = [];
  const colUsed = Array(size).fill(false);
  const regUsed = Array(size).fill(false);
  const go = (row: number) => {
    if (row === size) {
      out.push(cols.slice());
      return;
    }
    for (let c = 0; c < size && out.length < limit; c++) {
      const r = region[row * size + c];
      if (colUsed[c] || regUsed[r] || (row > 0 && Math.abs(cols[row - 1] - c) < 2)) continue;
      colUsed[c] = regUsed[r] = true;
      cols[row] = c;
      go(row + 1);
      cols.length = row;
      colUsed[c] = regUsed[r] = false;
    }
  };
  go(0);
  return out;
}

/** Crown columns with no two crowns touching. */
function placeCrowns(rng: Rng, size: number): number[] {
  for (;;) {
    const p = shuffle(rng, Array.from({ length: size }, (_, i) => i));
    if (p.every((c, i) => i === 0 || Math.abs(c - p[i - 1]) >= 2)) return p;
  }
}

function neighbours(size: number, i: number): number[] {
  const x = i % size;
  const out: number[] = [];
  if (x > 0) out.push(i - 1);
  if (x < size - 1) out.push(i + 1);
  if (i >= size) out.push(i - size);
  if (i < size * (size - 1)) out.push(i + size);
  return out;
}

/** Grows one region from each crown until the board is full. */
function grow(rng: Rng, size: number, solution: number[]): number[] {
  const region: number[] = Array(size * size).fill(-1);
  solution.forEach((c, r) => (region[r * size + c] = r));
  // Uneven growth: small regions are what a solver can start from.
  const pull = solution.map(() => 0.15 + rng() ** 2);
  let left = size * size - size;
  while (left > 0) {
    const edge: [number, number][] = [];
    region.forEach((r, i) => r < 0 && neighbours(size, i).forEach((j) => region[j] >= 0 && edge.push([i, region[j]])));
    let roll = rng() * edge.reduce((a, [, r]) => a + pull[r], 0);
    const [cell, reg] = edge.find(([, r]) => (roll -= pull[r]) < 0) ?? edge[edge.length - 1];
    region[cell] = reg;
    left--;
  }
  return region;
}

/** Is the region still in one piece without `cell`? */
function stays(size: number, region: number[], cell: number): boolean {
  const r = region[cell];
  const rest = region.flatMap((x, i) => (x === r && i !== cell ? [i] : []));
  if (!rest.length) return false;
  const seen = new Set([rest[0]]);
  const queue = [rest[0]];
  for (const i of queue)
    for (const j of neighbours(size, i))
      if (j !== cell && region[j] === r && !seen.has(j)) {
        seen.add(j);
        queue.push(j);
      }
  return seen.size === rest.length;
}

/** The n-th board of a round. Same seed, level and n give the same board everywhere. */
export function board(seed: number, level: number, n: number): Crowns {
  const size = sizeOf(level, n);
  const rng = createRng((seed ^ Math.imul(n + 1, 0x9e3779b1)) >>> 0);
  for (;;) {
    const solution = placeCrowns(rng, size);
    const region = grow(rng, size, solution);
    // Break every other solution by handing one of its cells to a neighbour region.
    for (let tries = 0; tries < 60; tries++) {
      const other = solve(size, region).find((s) => s.some((c, r) => c !== solution[r]));
      if (!other) return { size, region, solution };
      const moves = other.flatMap((c, r) => {
        const cell = r * size + c;
        if (c === solution[r] || !stays(size, region, cell)) return [];
        return neighbours(size, cell).filter((j) => region[j] !== region[cell]).map((j) => [cell, region[j]]);
      });
      if (!moves.length) break;
      const [cell, to] = moves[Math.floor(rng() * moves.length)];
      region[cell] = to;
    }
  }
}

/** Crowns that break a rule with another crown. */
export function clashes(p: Crowns, crowns: number[]): Set<number> {
  const bad = new Set<number>();
  for (const a of crowns)
    for (const b of crowns) {
      if (a >= b) continue;
      const dx = Math.abs((a % p.size) - (b % p.size));
      const dy = Math.abs(Math.floor(a / p.size) - Math.floor(b / p.size));
      if (!dx || !dy || (dx === 1 && dy === 1) || p.region[a] === p.region[b]) bad.add(a).add(b);
    }
  return bad;
}

export const isSolved = (p: Crowns, crowns: number[]) => crowns.length === p.size && !clashes(p, crowns).size;

export const pointsFor = (size: number, hints: number) => Math.max(1, size - hints * HINT_COST);
