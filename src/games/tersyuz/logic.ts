import type { GameResult, PlayerId } from '../../core/types';

/** Board side per room level (Çaylak/Usta/Efsane). */
export const SIZES = [6, 8, 10];

export interface TersYuzState {
  n: number;
  /** Row-major; seat index or -1 when empty. */
  board: number[];
  seats: PlayerId[];
  turn: number;
  /** Last placed cell and the discs it flipped (for the animation). */
  last: number | null;
  flipped: number[];
  /** Seat that had no legal move and was skipped on the last turn change. */
  passed: number | null;
  over: boolean;
}

export interface TersYuzAction {
  cell: number;
}

const DIRS = [
  [-1, -1],
  [-1, 0],
  [-1, 1],
  [0, -1],
  [0, 1],
  [1, -1],
  [1, 0],
  [1, 1],
];

export function sizeFor(level: number): number {
  return SIZES[level] ?? SIZES[1];
}

export function init(seats: PlayerId[], level = 1): TersYuzState {
  const n = sizeFor(level);
  const board = Array(n * n).fill(-1);
  const m = n / 2;
  board[(m - 1) * n + (m - 1)] = 1;
  board[m * n + m] = 1;
  board[(m - 1) * n + m] = 0;
  board[m * n + (m - 1)] = 0;
  return { n, board, seats: seats.slice(0, 2), turn: 0, last: null, flipped: [], passed: null, over: false };
}

/** Discs `seat` would flip by playing `cell` (empty when the move is illegal). */
export function flipsFor(board: number[], n: number, seat: number, cell: number): number[] {
  if (cell < 0 || cell >= n * n || board[cell] !== -1) return [];
  const r0 = Math.floor(cell / n);
  const c0 = cell % n;
  const out: number[] = [];
  for (const [dr, dc] of DIRS) {
    const line: number[] = [];
    let r = r0 + dr;
    let c = c0 + dc;
    while (r >= 0 && c >= 0 && r < n && c < n && board[r * n + c] === 1 - seat) {
      line.push(r * n + c);
      r += dr;
      c += dc;
    }
    if (line.length && r >= 0 && c >= 0 && r < n && c < n && board[r * n + c] === seat) out.push(...line);
  }
  return out;
}

export function legalMoves(board: number[], n: number, seat: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < n * n; i++) if (board[i] === -1 && flipsFor(board, n, seat, i).length) out.push(i);
  return out;
}

export function counts(s: Pick<TersYuzState, 'board'>): [number, number] {
  let a = 0;
  let b = 0;
  for (const v of s.board) {
    if (v === 0) a++;
    else if (v === 1) b++;
  }
  return [a, b];
}

export function act(state: TersYuzState, playerId: PlayerId, action: TersYuzAction): TersYuzState | null {
  if (state.over) return null;
  const seat = state.seats.indexOf(playerId);
  if (seat < 0 || seat !== state.turn) return null;
  const cell = action?.cell;
  if (!Number.isInteger(cell)) return null;
  const flips = flipsFor(state.board, state.n, seat, cell);
  if (!flips.length) return null;
  const board = state.board.slice();
  board[cell] = seat;
  for (const f of flips) board[f] = seat;
  const other = 1 - seat;
  let turn = other;
  let passed: number | null = null;
  let over = false;
  if (!legalMoves(board, state.n, other).length) {
    if (legalMoves(board, state.n, seat).length) {
      turn = seat;
      passed = other;
    } else over = true;
  }
  return { ...state, board, turn, last: cell, flipped: flips, passed, over };
}

export function result(s: TersYuzState): GameResult | null {
  if (!s.over) return null;
  const [a, b] = counts(s);
  const summary = `Taşlar: ${Math.max(a, b)} - ${Math.min(a, b)}`;
  const scores = { [s.seats[0]]: a, [s.seats[1]]: b };
  if (a === b) return { ranking: [s.seats.slice()], scores, summary: `Berabere, ${a} - ${b}` };
  return { ranking: a > b ? [[s.seats[0]], [s.seats[1]]] : [[s.seats[1]], [s.seats[0]]], scores, summary };
}
