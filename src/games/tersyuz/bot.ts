import type { BotTurn } from '../../core/types';
import { best, byLevel, jitter } from '../botkit';
import { act, counts, legalMoves, type TersYuzAction, type TersYuzState } from './logic';

/** Corners are safe for good; the squares next to an empty corner give it away. */
function evaluate(s: TersYuzState, seat: number): number {
  const { n, board } = s;
  const [a, b] = counts(s);
  const discs = seat === 0 ? a - b : b - a;
  if (s.over) return discs * 1_000;
  const side = (v: number) => (v === seat ? 1 : v === -1 ? 0 : -1);
  let score = 0;
  for (const r of [0, n - 1])
    for (const c of [0, n - 1]) {
      const corner = board[r * n + c];
      if (corner >= 0) score += 60 * side(corner);
      else {
        const dr = r ? -1 : 1;
        const dc = c ? -1 : 1;
        score -= 25 * side(board[(r + dr) * n + c + dc]) + 10 * side(board[(r + dr) * n + c]) + 10 * side(board[r * n + c + dc]);
      }
    }
  for (let k = 1; k < n - 1; k++) for (const i of [k, (n - 1) * n + k, k * n, k * n + n - 1]) score += 3 * side(board[i]);
  const mobility = legalMoves(board, n, seat).length - legalMoves(board, n, 1 - seat).length;
  return score + 4 * mobility + (n * n - a - b < 12 ? 3 * discs : 0);
}

function search(s: TersYuzState, seat: number, depth: number, alpha: number, beta: number): number {
  if (s.over || depth === 0) return evaluate(s, seat);
  const mine = s.turn === seat;
  for (const cell of legalMoves(s.board, s.n, s.turn)) {
    const v = search(act(s, s.seats[s.turn], { cell })!, seat, depth - 1, alpha, beta);
    if (mine) alpha = Math.max(alpha, v);
    else beta = Math.min(beta, v);
    if (alpha >= beta) break;
  }
  return mine ? alpha : beta;
}

export function tersYuzBot({ state: s, me, level, rng }: BotTurn<TersYuzState>): TersYuzAction | null {
  if (s.over || s.seats[s.turn] !== me) return null;
  const depth = byLevel(level, [0, 1, 2]);
  const cell = best(rng, legalMoves(s.board, s.n, s.turn), (c) => search(act(s, me, { cell: c })!, s.turn, depth, -Infinity, Infinity) + jitter(rng, byLevel(level, [12, 4, 1])));
  return cell === undefined ? null : { cell };
}
