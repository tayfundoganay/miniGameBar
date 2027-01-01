import type { BotTurn } from '../../core/types';
import { best, byLevel, jitter } from '../botkit';
import { lineAt, type BesleAction, type BesleState } from './logic';

/** Worth of a five-cell window by the stones of one colour already in it (nothing of the other). */
const MINE = [1, 12, 140, 1_800, 1_000_000];
const THEIRS = [1, 10, 110, 1_500, 100_000];

/** How good it is to put a stone here: the lines it builds plus the ones it blocks. */
function worth(s: BesleState, cell: number, seat: number): number {
  const { size: n, board } = s;
  const x0 = cell % n;
  const y0 = Math.floor(cell / n);
  let sum = 0;
  for (const [dx, dy] of [[1, 0], [0, 1], [1, 1], [1, -1]])
    for (let k = -4; k <= 0; k++) {
      let mine = 0;
      let theirs = 0;
      let fits = true;
      for (let i = k; i < k + 5; i++) {
        const x = x0 + dx * i;
        const y = y0 + dy * i;
        if (x < 0 || y < 0 || x >= n || y >= n) {
          fits = false;
          break;
        }
        const v = board[y * n + x];
        if (v === seat) mine++;
        else if (v >= 0) theirs++;
      }
      if (!fits || (mine && theirs)) continue;
      sum += theirs ? THEIRS[theirs] : mine ? MINE[mine] : 1;
    }
  return sum;
}

export function besleBot({ state: s, me, level, rng }: BotTurn<BesleState>): BesleAction | null {
  if (s.winner !== null || s.draw || s.seats[s.turn] !== me) return null;
  const open = s.board.flatMap((v, i) => (v === -1 ? [i] : []));
  // A move that wins outright (at Efsane six in a row does not).
  const win = open.find((cell) => {
    const board = s.board.slice();
    board[cell] = s.turn;
    return lineAt(board, s.size, cell, s.exact);
  });
  if (win !== undefined) return { cell: win };
  const mid = (s.size - 1) / 2;
  const noise = byLevel(level, [0.5, 0.15, 0.03]);
  const cell = best(rng, open, (i) => worth(s, i, s.turn) * (1 + jitter(rng, noise)) - (Math.abs((i % s.size) - mid) + Math.abs(Math.floor(i / s.size) - mid)) * 0.5);
  return cell === undefined ? null : { cell };
}
