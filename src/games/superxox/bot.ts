import type { BotTurn } from '../../core/types';
import { best, byLevel, jitter } from '../botkit';
import { LINES, act, isPlayable, type XoxAction, type XoxState } from './logic';

const SPOT = [3, 2, 3, 2, 4, 2, 3, 2, 3];

/** Lines still open to `seat` minus those open to the rival, by how far along they are. */
function lines(v: number[], at: number, seat: number): number {
  let sum = 0;
  for (const l of LINES) {
    let mine = 0;
    let theirs = 0;
    for (const i of l) {
      const x = v[at + i];
      if (x === seat) mine++;
      else if (x !== -1) theirs += x === -2 ? 3 : 1;
    }
    if (mine && !theirs) sum += mine === 2 ? 4 : 1;
    else if (theirs && theirs < 3 && !mine) sum -= theirs === 2 ? 4 : 1;
  }
  return sum;
}

function evaluate(s: XoxState, seat: number): number {
  if (s.over) return s.winner === null ? 0 : s.winner === seat ? 10_000 : -10_000;
  let sum = lines(s.boards, 0, seat) * 25;
  s.boards.forEach((owner, b) => {
    if (owner >= 0) sum += (owner === seat ? 12 : -12) * SPOT[b];
    else if (owner === -1) sum += lines(s.cells, b * 9, seat);
  });
  return sum;
}

function moves(s: XoxState): XoxAction[] {
  const out: XoxAction[] = [];
  for (let board = 0; board < 9; board++) for (let cell = 0; cell < 9; cell++) if (isPlayable(s, board, cell)) out.push({ board, cell });
  return out;
}

function search(s: XoxState, seat: number, depth: number, alpha: number, beta: number): number {
  if (s.over || depth === 0) return evaluate(s, seat);
  const mine = s.turn === seat;
  for (const m of moves(s)) {
    const v = search(act(s, s.seats[s.turn], m)!, seat, depth - 1, alpha, beta);
    if (mine) alpha = Math.max(alpha, v);
    else beta = Math.min(beta, v);
    if (alpha >= beta) break;
  }
  return mine ? alpha : beta;
}

export function superXoxBot({ state: s, me, level, rng }: BotTurn<XoxState>): XoxAction | null {
  if (s.over || s.seats[s.turn] !== me) return null;
  // A free choice of board has many more moves: look less far then.
  const depth = byLevel(level, [1, 2, 3]) - (s.forced === -1 && level > 0 ? 1 : 0);
  return best(rng, moves(s), (m) => search(act(s, me, m)!, s.turn, depth, -Infinity, Infinity) + jitter(rng, 2)) ?? null;
}
