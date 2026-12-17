import type { GameResult, PlayerId } from '../../core/types';

/** Board side per room level (Çaylak/Usta/Efsane). */
export const SIZES = [7, 9, 11];

/**
 * Hex connection game on an n x n rhombus. Seat 0 links the top and bottom
 * edges, seat 1 links the left and right edges. Someone always wins: the board
 * can never fill up without a connection.
 */
export interface KopruState {
  n: number;
  /** Row-major; seat index or -1 when empty. */
  board: number[];
  seats: PlayerId[];
  turn: number;
  moves: number;
  last: number | null;
  /** True once the second player used the swap on move two. */
  swapped: boolean;
  winner: number | null;
  /** Cells of the winning chain. */
  path: number[] | null;
}

export type KopruAction = { cell: number } | { swap: true };

export function sizeFor(level: number): number {
  return SIZES[level] ?? SIZES[1];
}

export function init(seats: PlayerId[], level = 1): KopruState {
  const n = sizeFor(level);
  return {
    n,
    board: Array(n * n).fill(-1),
    seats: seats.slice(0, 2),
    turn: 0,
    moves: 0,
    last: null,
    swapped: false,
    winner: null,
    path: null,
  };
}

/** The six neighbors of a cell on the rhombus. */
export function neighbors(n: number, i: number): number[] {
  const r = Math.floor(i / n);
  const c = i % n;
  const out: number[] = [];
  for (const [dr, dc] of [
    [-1, 0],
    [-1, 1],
    [0, -1],
    [0, 1],
    [1, -1],
    [1, 0],
  ]) {
    const nr = r + dr;
    const nc = c + dc;
    if (nr >= 0 && nc >= 0 && nr < n && nc < n) out.push(nr * n + nc);
  }
  return out;
}

/** The shortest chain of `seat` joining its two edges, or null. */
export function winningPath(board: number[], n: number, seat: number): number[] | null {
  const starts: number[] = [];
  for (let k = 0; k < n; k++) {
    const cell = seat === 0 ? k : k * n;
    if (board[cell] === seat) starts.push(cell);
  }
  const isGoal = (i: number) => (seat === 0 ? Math.floor(i / n) === n - 1 : i % n === n - 1);
  const prev = new Map<number, number>();
  const queue = [...starts];
  for (const s of starts) prev.set(s, -1);
  while (queue.length) {
    const i = queue.shift()!;
    if (isGoal(i)) {
      const path: number[] = [];
      for (let k = i; k !== -1; k = prev.get(k)!) path.push(k);
      return path.reverse();
    }
    for (const nb of neighbors(n, i)) {
      if (board[nb] === seat && !prev.has(nb)) {
        prev.set(nb, i);
        queue.push(nb);
      }
    }
  }
  return null;
}

/** The second player may, as their first move, take over the opening stone (mirrored to their direction). */
export function canSwap(s: KopruState, seat: number): boolean {
  return s.winner === null && s.moves === 1 && seat === 1 && s.turn === 1 && !s.swapped;
}

export function act(state: KopruState, playerId: PlayerId, action: KopruAction): KopruState | null {
  if (state.winner !== null || !action) return null;
  const seat = state.seats.indexOf(playerId);
  if (seat < 0 || seat !== state.turn) return null;
  const n = state.n;

  if ('swap' in action) {
    if (!canSwap(state, seat) || state.last === null) return null;
    const r = Math.floor(state.last / n);
    const c = state.last % n;
    const mirrored = c * n + r;
    const board = state.board.slice();
    board[state.last] = -1;
    board[mirrored] = 1;
    return { ...state, board, turn: 0, moves: 2, last: mirrored, swapped: true };
  }

  const cell = (action as { cell: number }).cell;
  if (!Number.isInteger(cell) || cell < 0 || cell >= n * n || state.board[cell] !== -1) return null;
  const board = state.board.slice();
  board[cell] = seat;
  const path = winningPath(board, n, seat);
  return {
    ...state,
    board,
    turn: 1 - seat,
    moves: state.moves + 1,
    last: cell,
    winner: path ? seat : null,
    path,
  };
}

export function result(s: KopruState): GameResult | null {
  if (s.winner === null) return null;
  return {
    ranking: [[s.seats[s.winner]], [s.seats[1 - s.winner]]],
    summary: `${s.path?.length ?? 0} taşlık köprü, ${s.moves} hamlede.`,
  };
}
