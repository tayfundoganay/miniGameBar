import { createRng, shuffle } from '../../core/rng';

/** Board per room level (Çaylak/Usta/Efsane). */
export const LEVELS = [
  { w: 8, h: 8, mines: 9 },
  { w: 10, h: 10, mines: 17 },
  { w: 12, h: 12, mines: 30 },
];
export const LIVES = 3;
/** Bonus for clearing a whole board, before moving on to the next one. */
export const CLEAR_BONUS = 15;

export interface Board {
  w: number;
  h: number;
  /** True where a mine is. */
  mines: boolean[];
  /** Mines around each cell. */
  counts: number[];
  /** Cell opened for everyone at the start (always a 0, so a region opens). */
  start: number;
}

export function sizeOf(level: number) {
  return LEVELS[level] ?? LEVELS[1];
}

export function neighbors(w: number, h: number, i: number): number[] {
  const x = i % w;
  const y = Math.floor(i / w);
  const out: number[] = [];
  for (let dy = -1; dy <= 1; dy++)
    for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const nx = x + dx;
      const ny = y + dy;
      if (nx >= 0 && ny >= 0 && nx < w && ny < h) out.push(ny * w + nx);
    }
  return out;
}

const boardCache = new Map<string, Board>();

/**
 * Board `index` for `seed`: the same for everyone in the room. A starting cell
 * near the middle and its neighbors are kept free of mines, so every board
 * starts with an open region and nobody has to guess the first move.
 */
export function board(seed: number, index: number, level: number): Board {
  const key = `${seed}:${index}:${level}`;
  const hit = boardCache.get(key);
  if (hit) return hit;
  const { w, h, mines: count } = sizeOf(level);
  const rng = createRng((seed ^ Math.imul(index + 11, 0x9e3779b1)) >>> 0);
  const cx = Math.floor(w / 2) - 1 + Math.floor(rng() * 3);
  const cy = Math.floor(h / 2) - 1 + Math.floor(rng() * 3);
  const start = cy * w + cx;
  const safe = new Set([start, ...neighbors(w, h, start)]);
  const candidates = Array.from({ length: w * h }, (_, i) => i).filter((i) => !safe.has(i));
  const mineCells = new Set(shuffle(rng, candidates).slice(0, count));
  const mines = Array.from({ length: w * h }, (_, i) => mineCells.has(i));
  const counts = mines.map((_, i) => neighbors(w, h, i).filter((n) => mines[n]).length);
  const b = { w, h, mines, counts, start };
  if (boardCache.size > 50) boardCache.clear();
  boardCache.set(key, b);
  return b;
}

/** 0 hidden, 1 open, 2 flagged, 3 exploded mine (shown, cost a life). */
export type CellState = 0 | 1 | 2 | 3;

export interface MayinProgress {
  index: number;
  cells: CellState[];
  lives: number;
  /** Points from earlier boards (safe cells opened plus clear bonuses). */
  banked: number;
  cleared: number;
}

/** Opens a cell and floods through zeros. Returns a new cell array. */
export function flood(b: Board, cells: CellState[], from: number): CellState[] {
  const out = cells.slice();
  const stack = [from];
  while (stack.length) {
    const i = stack.pop()!;
    if (out[i] === 1 || out[i] === 3 || b.mines[i]) continue;
    out[i] = 1;
    if (b.counts[i] === 0) for (const n of neighbors(b.w, b.h, i)) if (out[n] === 0 || out[n] === 2) stack.push(n);
  }
  return out;
}

export function freshCells(b: Board): CellState[] {
  return flood(b, Array(b.w * b.h).fill(0), b.start);
}

export function initialProgress(seed: number, level: number): MayinProgress {
  return { index: 0, cells: freshCells(board(seed, 0, level)), lives: LIVES, banked: 0, cleared: 0 };
}

export function openedSafe(b: Board, cells: CellState[]): number {
  let n = 0;
  for (let i = 0; i < cells.length; i++) if (cells[i] === 1 && !b.mines[i]) n++;
  return n;
}

/** Safe cells opened by the free start region (not worth points). */
function freeCount(b: Board): number {
  return openedSafe(b, freshCells(b));
}

/** Score: safe cells you opened yourself (the free start region does not count) plus bonuses. */
export function scoreOf(seed: number, level: number, p: MayinProgress): number {
  const b = board(seed, p.index, level);
  return p.banked + Math.max(0, openedSafe(b, p.cells) - freeCount(b));
}

export function isCleared(b: Board, cells: CellState[]): boolean {
  return cells.every((c, i) => b.mines[i] || c === 1);
}

export type OpenOutcome = 'none' | 'open' | 'boom' | 'gameover' | 'cleared';
export interface Step {
  progress: MayinProgress;
  outcome: OpenOutcome;
}

function afterOpen(seed: number, level: number, p: MayinProgress, b: Board, cells: CellState[], boom: boolean): Step {
  if (boom) {
    const lives = p.lives - 1;
    return { progress: { ...p, cells, lives }, outcome: lives <= 0 ? 'gameover' : 'boom' };
  }
  if (isCleared(b, cells)) {
    const gained = openedSafe(b, cells) - freeCount(b) + CLEAR_BONUS;
    const index = p.index + 1;
    return {
      progress: {
        ...p,
        index,
        cells: freshCells(board(seed, index, level)),
        banked: p.banked + gained,
        cleared: p.cleared + 1,
      },
      outcome: 'cleared',
    };
  }
  return { progress: { ...p, cells }, outcome: 'open' };
}

/** Opens one hidden cell. A mine costs a life and stays shown as exploded. */
export function open(seed: number, level: number, p: MayinProgress, i: number): Step {
  const b = board(seed, p.index, level);
  if (p.lives <= 0 || !Number.isInteger(i) || i < 0 || i >= b.mines.length || p.cells[i] !== 0) {
    return { progress: p, outcome: 'none' };
  }
  if (b.mines[i]) {
    const cells = p.cells.slice();
    cells[i] = 3;
    return afterOpen(seed, level, p, b, cells, true);
  }
  return afterOpen(seed, level, p, b, flood(b, p.cells, i), false);
}

/**
 * Tapping an open number whose flags (and exploded mines) match it opens all
 * other hidden neighbors at once. A wrong flag makes this hit a mine.
 */
export function chord(seed: number, level: number, p: MayinProgress, i: number): Step {
  const b = board(seed, p.index, level);
  if (p.lives <= 0 || p.cells[i] !== 1 || b.counts[i] === 0) return { progress: p, outcome: 'none' };
  const around = neighbors(b.w, b.h, i);
  const marked = around.filter((n) => p.cells[n] === 2 || p.cells[n] === 3).length;
  const hidden = around.filter((n) => p.cells[n] === 0);
  if (marked !== b.counts[i] || hidden.length === 0) return { progress: p, outcome: 'none' };
  let cells = p.cells;
  for (const n of hidden) {
    if (b.mines[n]) {
      cells = cells.slice();
      cells[n] = 3;
      return afterOpen(seed, level, p, b, cells, true);
    }
    cells = flood(b, cells, n);
  }
  return afterOpen(seed, level, p, b, cells, false);
}

export function toggleFlag(p: MayinProgress, i: number): MayinProgress {
  const c = p.cells[i];
  if (c !== 0 && c !== 2) return p;
  const cells = p.cells.slice();
  cells[i] = c === 0 ? 2 : 0;
  return { ...p, cells };
}

/** Flags placed plus exploded mines, for the "mines left" counter. */
export function minesLeft(seed: number, level: number, p: MayinProgress): number {
  const b = board(seed, p.index, level);
  const total = b.mines.filter(Boolean).length;
  return total - p.cells.filter((c) => c === 2 || c === 3).length;
}
