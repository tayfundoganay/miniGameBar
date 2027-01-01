import type { BotTurn } from '../../core/types';
import { best, byLevel, jitter } from '../botkit';
import { COLS, ROWS, dropRow, findLine, type DortleAction, type DortleState } from './logic';

const ORDER = [3, 2, 4, 1, 5, 0, 6];
const WIN = 10_000;

/** Every run of four cells on the board. */
const WINDOWS: number[][] = [];
for (let r = 0; r < ROWS; r++)
  for (let c = 0; c < COLS; c++)
    for (const [dr, dc] of [[0, 1], [1, 0], [1, 1], [1, -1]]) {
      const er = r + dr * 3;
      const ec = c + dc * 3;
      if (er < ROWS && ec >= 0 && ec < COLS) WINDOWS.push([0, 1, 2, 3].map((k) => (r + dr * k) * COLS + c + dc * k));
    }

const WEIGHT = [0, 1, 6, 30, 0];

function evaluate(board: number[], seat: number): number {
  let score = 0;
  for (const w of WINDOWS) {
    let mine = 0;
    let theirs = 0;
    for (const i of w) {
      if (board[i] === seat) mine++;
      else if (board[i] >= 0) theirs++;
    }
    if (!theirs) score += WEIGHT[mine];
    else if (!mine) score -= WEIGHT[theirs];
  }
  return score;
}

function search(board: number[], seat: number, depth: number, alpha: number, beta: number): number {
  if (depth === 0) return evaluate(board, seat);
  let moved = false;
  for (const col of ORDER) {
    const row = dropRow(board, col);
    if (row < 0) continue;
    moved = true;
    alpha = Math.max(alpha, play(board, row, col, seat, depth, alpha, beta));
    if (alpha >= beta) break;
  }
  return moved ? alpha : 0;
}

function play(board: number[], row: number, col: number, seat: number, depth: number, alpha: number, beta: number): number {
  const cell = row * COLS + col;
  board[cell] = seat;
  const value = findLine(board, row, col, seat) ? WIN + depth : -search(board, 1 - seat, depth - 1, -beta, -alpha);
  board[cell] = -1;
  return value;
}

export function dortleBot({ state, me, level, rng }: BotTurn<DortleState>): DortleAction | null {
  if (state.winner !== null || state.draw || state.seats[state.turn] !== me) return null;
  const board = state.board.slice();
  const depth = byLevel(level, [2, 4, 6]);
  const open = ORDER.filter((c) => dropRow(board, c) >= 0);
  const col = best(rng, open, (c) => play(board, dropRow(board, c), c, state.turn, depth, -Infinity, Infinity) + jitter(rng, 3));
  return col === undefined ? null : { col };
}
