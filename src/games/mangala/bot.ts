import type { BotTurn } from '../../core/types';
import { best, byLevel, jitter } from '../botkit';
import { PITS, STORE, act, pitIndex, type MangalaAction, type MangalaState } from './logic';

const moves = (s: MangalaState) => Array.from({ length: PITS }, (_, p) => p).filter((p) => s.board[pitIndex(s.turn, p)] > 0);

function search(s: MangalaState, seat: number, depth: number, alpha: number, beta: number): number {
  if (s.over || depth === 0) return s.board[STORE[seat]] - s.board[STORE[1 - seat]];
  const mine = s.turn === seat;
  for (const pit of moves(s)) {
    const v = search(act(s, s.seats[s.turn], { pit })!, seat, depth - 1, alpha, beta);
    if (mine) alpha = Math.max(alpha, v);
    else beta = Math.min(beta, v);
    if (alpha >= beta) break;
  }
  return mine ? alpha : beta;
}

export function mangalaBot({ state: s, me, level, rng }: BotTurn<MangalaState>): MangalaAction | null {
  if (s.over || s.seats[s.turn] !== me) return null;
  const pit = best(rng, moves(s), (p) => search(act(s, me, { pit: p })!, s.turn, byLevel(level, [1, 3, 6]), -Infinity, Infinity) + jitter(rng, 0.8));
  return pit === undefined ? null : { pit };
}
