import type { BotTurn } from '../../core/types';
import { best, byLevel, jitter } from '../botkit';
import { canSwap, neighbors, type KopruAction, type KopruState } from './logic';

/** Two cells joined by a bridge: the rival cannot cut both cells in between at once. */
const BRIDGES: [jump: [number, number], via: [number, number], via2: [number, number]][] = [
  [[-2, 1], [-1, 0], [-1, 1]],
  [[-1, 2], [-1, 1], [0, 1]],
  [[1, 1], [0, 1], [1, 0]],
  [[2, -1], [1, 0], [1, -1]],
  [[1, -2], [1, -1], [0, -1]],
  [[-1, -1], [0, -1], [-1, 0]],
];

/** Stones `seat` still needs to join its two edges, counting bridges as joined. */
function distance(board: number[], n: number, seat: number): number {
  const INF = 1e6;
  const dist = Array<number>(n * n).fill(INF);
  const cost = (i: number) => (board[i] === seat ? 0 : board[i] === -1 ? 1 : INF);
  const buckets: number[][] = [[]];
  const reach = (i: number, d: number) => {
    if (d >= dist[i]) return;
    dist[i] = d;
    (buckets[d] ??= []).push(i);
  };
  for (let k = 0; k < n; k++) {
    const i = seat === 0 ? k : k * n;
    if (cost(i) < INF) reach(i, cost(i));
  }
  for (let d = 0; d < buckets.length; d++) {
    const bucket = (buckets[d] ??= []);
    for (let q = 0; q < bucket.length; q++) {
      const i = bucket[q];
      if (dist[i] !== d) continue;
      const r = Math.floor(i / n);
      const c = i % n;
      if ((seat === 0 ? r : c) === n - 1) return d;
      for (const j of neighbors(n, i)) if (cost(j) < INF) reach(j, d + cost(j));
      for (const [[jr, jc], [ar, ac], [br, bc]] of BRIDGES) {
        const tr = r + jr;
        const tc = c + jc;
        if (tr < 0 || tc < 0 || tr >= n || tc >= n) continue;
        const j = tr * n + tc;
        if (board[(r + ar) * n + c + ac] === -1 && board[(r + br) * n + c + bc] === -1 && cost(j) < INF) reach(j, d + cost(j));
      }
    }
  }
  return n * n;
}

export function kopruBot({ state: s, me, level, rng }: BotTurn<KopruState>): KopruAction | null {
  if (s.winner !== null || s.seats[s.turn] !== me) return null;
  const { n } = s;
  const mid = (n - 1) / 2;
  const off = (i: number) => Math.abs(Math.floor(i / n) - mid) + Math.abs((i % n) - mid);
  // An opening stone near the middle is worth taking over.
  if (canSwap(s, s.turn) && s.last !== null && off(s.last) <= 2) return { swap: true };
  const seat = s.turn;
  const open = s.board.flatMap((v, i) => (v === -1 ? [i] : []));
  // The first stone: not too strong, or the rival swaps.
  if (s.moves === 0) return { cell: best(rng, open, (i) => -Math.abs(off(i) - 3) + jitter(rng, 0.3))! };
  const near = (i: number) => neighbors(n, i).filter((j) => s.board[j] >= 0).length;
  const cell = best(rng, open, (i) => {
    const board = s.board.slice();
    board[i] = seat;
    const gap = distance(board, n, 1 - seat) * 1.1 - distance(board, n, seat);
    return gap * 10 + near(i) * 0.6 - off(i) * 0.4 + jitter(rng, byLevel(level, [8, 2, 0.3]));
  });
  return cell === undefined ? null : { cell };
}
