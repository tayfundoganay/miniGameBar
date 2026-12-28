import { createRng, shuffle } from '../../core/rng';

/**
 * Blok Yerleştir: an 8 × 8 board and three pieces at a time. Fill a row or
 * column to blow it up. Clearing on consecutive pieces builds a combo. When no
 * piece fits, the board is wiped after a short wait and the combo is lost; on
 * Efsane the player's round ends instead.
 */

export const N = 8;
export const HAND = 3;
export const MAX_COMBO = 5;
export const LINE_POINTS = 10;
/** Waiting time when nothing fits. */
export const STUCK_MS = 2_500;
/** Efsane: no wipe, running out of moves ends the player's round. */
export const endsWhenStuck = (level: number) => level >= 2;
/** How long the full board stays in view before the round ends. */
export const END_MS = 1_500;

/** Cells of a piece, [x, y], starting at 0. */
export type Shape = [number, number][];

const parse = (rows: string): Shape => rows.split('/').flatMap((r, y) => [...r].flatMap((c, x) => (c === '#' ? [[x, y] as [number, number]] : [])));
/** All turns of a drawing, without repeats. */
function turns(rows: string): Shape[] {
  const out: Shape[] = [];
  let s = parse(rows);
  for (let i = 0; i < 4; i++) {
    const key = JSON.stringify(s);
    if (!out.some((o) => JSON.stringify(o) === key)) out.push(s);
    const h = Math.max(...s.map(([, y]) => y));
    s = s.map(([x, y]) => [h - y, x] as [number, number]).sort((a, b) => a[1] - b[1] || a[0] - b[0]);
  }
  return out;
}

const SMALL = ['#', '##', '###', '#./##', '##/##'];
const MEDIUM = ['####', '###/#..', '###/..#', '###/.#.', '##./.##', '.##/##.', '##/##'];
const BIG = ['#####', '###/###', '###/###/###', '#../#../###'];

/** Pieces per level: [drawings, how often each group is picked]. */
const POOLS: [string[], number][][] = [
  [[SMALL, 6], [MEDIUM, 4]],
  [[SMALL, 4], [MEDIUM, 5], [BIG, 2]],
  [[SMALL, 3], [MEDIUM, 5], [BIG, 3]],
];

export interface Piece {
  shape: Shape;
  /** 1-6, index of the color. */
  color: number;
}

/** The i-th piece; the same for everyone. */
export function pieceAt(seed: number, i: number, level: number): Piece {
  const rng = createRng((seed ^ Math.imul(i + 1, 0x9e3779b1)) >>> 0);
  const pools = POOLS[level] ?? POOLS[1];
  let left = rng() * pools.reduce((a, [, w]) => a + w, 0);
  const group = (pools.find(([, w]) => (left -= w) < 0) ?? pools[0])[0];
  const all = turns(group[Math.floor(rng() * group.length)]);
  return { shape: all[Math.floor(rng() * all.length)], color: 1 + Math.floor(rng() * 6) };
}

/** 0 = empty, else color. */
export type Board = number[];

export function startBoard(seed: number, level: number): Board {
  const b: Board = Array(N * N).fill(0);
  if (level < 2) return b;
  // Efsane starts with some rubble.
  const rng = createRng((seed ^ 0x51ab7e) >>> 0);
  for (const c of shuffle(rng, b.map((_, i) => i)).slice(0, 12)) b[c] = 1 + Math.floor(rng() * 6);
  return b;
}

export function fits(b: Board, s: Shape, x: number, y: number): boolean {
  return s.every(([dx, dy]) => x + dx >= 0 && x + dx < N && y + dy >= 0 && y + dy < N && !b[(y + dy) * N + x + dx]);
}

export function fitsAnywhere(b: Board, s: Shape): boolean {
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (fits(b, s, x, y)) return true;
  return false;
}

/** Cells of every full row and column, and how many lines that is. */
export function fullLines(b: Board): { cells: Set<number>; lines: number } {
  const cells = new Set<number>();
  let lines = 0;
  for (let k = 0; k < N; k++) {
    const row = Array.from({ length: N }, (_, i) => k * N + i);
    const col = Array.from({ length: N }, (_, i) => i * N + k);
    for (const line of [row, col]) {
      if (!line.every((c) => b[c])) continue;
      lines++;
      line.forEach((c) => cells.add(c));
    }
  }
  return { cells, lines };
}

export function put(b: Board, p: Piece, x: number, y: number): Board {
  const n = b.slice();
  for (const [dx, dy] of p.shape) n[(y + dy) * N + x + dx] = p.color;
  return n;
}

/** 1 per cell; lines pay 10, 30, 60… times the combo. */
export const pointsFor = (cells: number, lines: number, combo: number) => cells + ((LINE_POINTS * lines * (lines + 1)) / 2) * Math.max(1, Math.min(MAX_COMBO, combo));

export interface Placed {
  board: Board;
  cleared: Set<number>;
  lines: number;
  combo: number;
  points: number;
}

/** Places a piece and clears full lines; null when it does not fit. */
export function place(b: Board, p: Piece, x: number, y: number, combo: number): Placed | null {
  if (!fits(b, p.shape, x, y)) return null;
  const full = put(b, p, x, y);
  const { cells, lines } = fullLines(full);
  const next = lines ? combo + 1 : 0;
  return { board: full.map((c, i) => (cells.has(i) ? 0 : c)), cleared: cells, lines, combo: next, points: pointsFor(p.shape.length, lines, next) };
}
