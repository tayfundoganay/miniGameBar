import type { BotTurn } from '../../core/types';
import { best, byLevel, jitter } from '../botkit';
import { EMPTY, grow, neighbors, type BahceAction, type BahceState } from './logic';

export function bahceBot({ state: s, me, level, rng }: BotTurn<BahceState>): BahceAction | null {
  if (s.over || s.seats[s.turn] !== me) return null;
  const seat = s.turn;
  const open = s.cells.flatMap((c, i) => (c === EMPTY ? [i] : []));
  const cell = best(rng, open, (i) => {
    const cells = s.cells.slice();
    cells[i] = seat;
    // Two growth steps ahead, as if nobody else planted.
    const one = grow(cells, s.n).cells;
    const two = level > 0 ? grow(one, s.n).cells : one;
    let score = 0;
    for (const c of two) score += c === seat ? 1 : c >= 0 ? -0.6 : 0;
    const room = neighbors(s.n, i).filter((j) => s.cells[j] === EMPTY).length;
    return score + room * 0.2 + jitter(rng, byLevel(level, [1.5, 0.5, 0.1]));
  });
  return cell === undefined ? null : { cell };
}
