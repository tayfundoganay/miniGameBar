import type { GameResult, PlayerId } from '../../core/types';

/**
 * Beşle: two players take turns placing stones on a grid; the first to line
 * up five in a row (across, down or diagonally) wins. Efsane level uses the
 * "exactly five" rule: six or more in a row does not count.
 */

export const SIZES = [11, 15, 15];

export interface BesleState {
  seats: PlayerId[];
  size: number;
  /** Exactly five needed (six or more does not win). */
  exact: boolean;
  turn: number;
  /** size*size cells: seat index or -1. */
  board: number[];
  last: number | null;
  winner: number | null;
  line: number[] | null;
  draw: boolean;
  moves: number;
}

export interface BesleAction {
  cell: number;
}

export function init(seats: PlayerId[], level = 1): BesleState {
  const lvl = Math.max(0, Math.min(2, level | 0));
  const size = SIZES[lvl];
  return {
    seats: seats.slice(0, 2),
    size,
    exact: lvl === 2,
    turn: 0,
    board: Array(size * size).fill(-1),
    last: null,
    winner: null,
    line: null,
    draw: false,
    moves: 0,
  };
}

const DIRS = [
  [1, 0],
  [0, 1],
  [1, 1],
  [1, -1],
];

/** The winning line through `cell`, or null. */
export function lineAt(board: number[], size: number, cell: number, exact: boolean): number[] | null {
  const seat = board[cell];
  if (seat < 0) return null;
  const x0 = cell % size;
  const y0 = Math.floor(cell / size);
  for (const [dx, dy] of DIRS) {
    const run = [cell];
    for (const sign of [1, -1]) {
      let x = x0 + dx * sign;
      let y = y0 + dy * sign;
      while (x >= 0 && y >= 0 && x < size && y < size && board[y * size + x] === seat) {
        run.push(y * size + x);
        x += dx * sign;
        y += dy * sign;
      }
    }
    if (exact ? run.length === 5 : run.length >= 5) return run.sort((a, b) => a - b);
  }
  return null;
}

export function act(s: BesleState, by: PlayerId, a: BesleAction): BesleState | null {
  if (s.winner !== null || s.draw) return null;
  if (s.seats[s.turn] !== by) return null;
  const cell = a?.cell;
  if (!Number.isInteger(cell) || cell < 0 || cell >= s.board.length || s.board[cell] !== -1) return null;
  const board = s.board.slice();
  board[cell] = s.turn;
  const line = lineAt(board, s.size, cell, s.exact);
  const moves = s.moves + 1;
  return {
    ...s,
    board,
    last: cell,
    moves,
    line,
    winner: line ? s.turn : null,
    draw: !line && moves >= board.length,
    turn: line ? s.turn : 1 - s.turn,
  };
}

export function result(s: BesleState): GameResult | null {
  if (s.winner !== null) {
    return { ranking: [[s.seats[s.winner]], [s.seats[1 - s.winner]]], summary: `${s.moves}. hamlede beşledi!` };
  }
  if (s.draw) return { ranking: [s.seats.slice()], summary: 'Tahta doldu, berabere.' };
  return null;
}
