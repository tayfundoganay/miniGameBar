import type { GameResult, PlayerId } from '../../core/types';

export const COLS = 7;
export const ROWS = 6;

export interface DortleState {
  /** Row-major from the top row; value is the seat index or -1 for empty. */
  board: number[];
  seats: PlayerId[];
  /** Seat index whose turn it is. */
  turn: number;
  moves: number;
  winner: number | null;
  /** Cells of the winning line. */
  line: number[] | null;
  draw: boolean;
  /** Cell of the last move (for the drop animation). */
  last: number | null;
}

export interface DortleAction {
  col: number;
}

export function init(seats: PlayerId[]): DortleState {
  return {
    board: Array(COLS * ROWS).fill(-1),
    seats: seats.slice(0, 2),
    turn: 0,
    moves: 0,
    winner: null,
    line: null,
    draw: false,
    last: null,
  };
}

/** Lowest empty row in a column, or -1 when it is full. */
export function dropRow(board: number[], col: number): number {
  for (let r = ROWS - 1; r >= 0; r--) if (board[r * COLS + col] === -1) return r;
  return -1;
}

const DIRS: [number, number][] = [
  [0, 1],
  [1, 0],
  [1, 1],
  [1, -1],
];

/** Winning line through (row, col) for `seat`, or null. */
export function findLine(board: number[], row: number, col: number, seat: number): number[] | null {
  for (const [dr, dc] of DIRS) {
    const cells = [row * COLS + col];
    for (const sign of [1, -1]) {
      let r = row + dr * sign;
      let c = col + dc * sign;
      while (r >= 0 && r < ROWS && c >= 0 && c < COLS && board[r * COLS + c] === seat) {
        cells.push(r * COLS + c);
        r += dr * sign;
        c += dc * sign;
      }
    }
    if (cells.length >= 4) return cells.sort((a, b) => a - b);
  }
  return null;
}

export function act(state: DortleState, playerId: PlayerId, action: DortleAction): DortleState | null {
  if (state.winner !== null || state.draw) return null;
  const seat = state.seats.indexOf(playerId);
  if (seat !== state.turn) return null;
  const col = action?.col;
  if (!Number.isInteger(col) || col < 0 || col >= COLS) return null;
  const row = dropRow(state.board, col);
  if (row < 0) return null;
  const board = state.board.slice();
  const cell = row * COLS + col;
  board[cell] = seat;
  const line = findLine(board, row, col, seat);
  const moves = state.moves + 1;
  return {
    ...state,
    board,
    moves,
    last: cell,
    winner: line ? seat : null,
    line,
    draw: !line && moves === COLS * ROWS,
    turn: line ? state.turn : (state.turn + 1) % state.seats.length,
  };
}

export function result(state: DortleState): GameResult | null {
  if (state.winner !== null) {
    const winner = state.seats[state.winner];
    return { ranking: [[winner], state.seats.filter((s) => s !== winner)], summary: 'Dört taş yan yana!' };
  }
  if (state.draw) return { ranking: [state.seats.slice()], summary: 'Tahta doldu: berabere.' };
  return null;
}
