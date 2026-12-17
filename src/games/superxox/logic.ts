import type { GameResult, PlayerId } from '../../core/types';

export const LINES = [
  [0, 1, 2], [3, 4, 5], [6, 7, 8],
  [0, 3, 6], [1, 4, 7], [2, 5, 8],
  [0, 4, 8], [2, 4, 6],
];

export interface XoxState {
  seats: PlayerId[];
  turn: number;
  /** 81 cells: board b, cell c -> b * 9 + c. Value is a seat or -1. */
  cells: number[];
  /** Small board owners: seat, -1 open, -2 full without a winner. */
  boards: number[];
  /** Board the next move must be played in, or -1 for any open board. */
  forced: number;
  last: number | null;
  winner: number | null;
  /** Winning line of small boards. */
  line: number[] | null;
  over: boolean;
}

export interface XoxAction {
  board: number;
  cell: number;
}

export function lineOf(values: number[], seat: number): number[] | null {
  return LINES.find((l) => l.every((i) => values[i] === seat)) ?? null;
}

export function init(seats: PlayerId[]): XoxState {
  return {
    seats: seats.slice(0, 2),
    turn: 0,
    cells: Array(81).fill(-1),
    boards: Array(9).fill(-1),
    forced: -1,
    last: null,
    winner: null,
    line: null,
    over: false,
  };
}

export function isPlayable(s: XoxState, board: number, cell: number): boolean {
  if (s.over) return false;
  if (!Number.isInteger(board) || !Number.isInteger(cell) || board < 0 || board > 8 || cell < 0 || cell > 8) return false;
  if (s.boards[board] !== -1) return false;
  if (s.forced !== -1 && s.forced !== board) return false;
  return s.cells[board * 9 + cell] === -1;
}

export function act(s: XoxState, playerId: PlayerId, a: XoxAction): XoxState | null {
  const seat = s.seats.indexOf(playerId);
  if (seat !== s.turn || !a || !isPlayable(s, a.board, a.cell)) return null;
  const cells = s.cells.slice();
  const idx = a.board * 9 + a.cell;
  cells[idx] = seat;
  const boards = s.boards.slice();
  const small = cells.slice(a.board * 9, a.board * 9 + 9);
  if (lineOf(small, seat)) boards[a.board] = seat;
  else if (small.every((v) => v !== -1)) boards[a.board] = -2;

  const line = lineOf(boards, seat);
  const noMoves = boards.every((b) => b !== -1);
  let winner: number | null = line ? seat : null;
  if (!line && noMoves) {
    const won = [0, 1].map((p) => boards.filter((b) => b === p).length);
    winner = won[0] === won[1] ? null : won[0] > won[1] ? 0 : 1;
  }
  return {
    ...s,
    cells,
    boards,
    last: idx,
    line,
    winner,
    over: !!line || noMoves,
    // You are sent to the board matching the cell you played, unless it is closed.
    forced: boards[a.cell] === -1 ? a.cell : -1,
    turn: 1 - s.turn,
  };
}

export function result(s: XoxState): GameResult | null {
  if (!s.over) return null;
  const won = [0, 1].map((p) => s.boards.filter((b) => b === p).length);
  const scores = { [s.seats[0]]: won[0], [s.seats[1]]: won[1] };
  if (s.winner === null) return { ranking: [s.seats.slice()], scores, summary: `Berabere (${won[0]} - ${won[1]} tahta)` };
  return {
    ranking: [[s.seats[s.winner]], [s.seats[1 - s.winner]]],
    scores,
    summary: s.line ? 'Üç büyük kare yan yana!' : `Hamle kalmadı, tahta sayısıyla: ${Math.max(...won)} - ${Math.min(...won)}`,
  };
}
