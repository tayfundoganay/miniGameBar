import { describe, expect, it } from 'vitest';
import { act, canSwap, init, neighbors, result, winningPath, type KopruState } from '../src/games/kopru/logic';

const play = (s: KopruState, cells: number[]) => {
  for (const cell of cells) {
    const next = act(s, s.seats[s.turn], { cell });
    if (!next) throw new Error(`illegal ${cell}`);
    s = next;
  }
  return s;
};

describe('köprü kur', () => {
  it('board size follows the level', () => {
    expect(init(['a', 'b'], 0).n).toBe(7);
    expect(init(['a', 'b'], 1).n).toBe(9);
    expect(init(['a', 'b'], 2).n).toBe(11);
  });

  it('hex neighbors', () => {
    expect(neighbors(7, 0).sort((a, b) => a - b)).toEqual([1, 7]);
    expect(neighbors(7, 8).sort((a, b) => a - b)).toEqual([1, 2, 7, 9, 14, 15]);
  });

  it('seat 0 wins by joining top and bottom', () => {
    const n = 7;
    // Seat 0 plays column 0 straight down; seat 1 plays column 3 (not a left-right link).
    const moves: number[] = [];
    for (let r = 0; r < n; r++) {
      moves.push(r * n);
      if (r < n - 1) moves.push(r * n + 3);
    }
    const s = play(init(['a', 'b'], 0), moves);
    expect(s.winner).toBe(0);
    expect(s.path).toHaveLength(n);
    expect(result(s)!.ranking).toEqual([['a'], ['b']]);
    expect(act(s, 'b', { cell: 5 })).toBeNull();
  });

  it('seat 1 wins by joining left and right along a row', () => {
    const n = 7;
    const moves: number[] = [];
    for (let c = 0; c < n; c++) {
      moves.push(c); // seat 0: top row cells, never a top-bottom link
      moves.push(3 * n + c); // seat 1: row 3
    }
    const s = play(init(['a', 'b'], 0), moves);
    expect(s.winner).toBe(1);
    expect(winningPath(s.board, n, 1)).toHaveLength(n);
  });

  it('a row is not a top-bottom link and a column is not left-right', () => {
    const n = 5;
    const row = Array(n * n).fill(-1);
    for (let c = 0; c < n; c++) row[2 * n + c] = 0;
    expect(winningPath(row, n, 0)).toBeNull();
    const col = Array(n * n).fill(-1);
    for (let r = 0; r < n; r++) col[r * n + 2] = 1;
    expect(winningPath(col, n, 1)).toBeNull();
  });

  it('swap: only on move two, mirrors the opening stone and gives the turn back', () => {
    let s = init(['a', 'b'], 0);
    expect(act(s, 'a', { swap: true })).toBeNull();
    s = play(s, [1 * 7 + 4]); // row 1, col 4
    expect(canSwap(s, 1)).toBe(true);
    const sw = act(s, 'b', { swap: true })!;
    expect(sw.board[1 * 7 + 4]).toBe(-1);
    expect(sw.board[4 * 7 + 1]).toBe(1);
    expect(sw.turn).toBe(0);
    expect(sw.swapped).toBe(true);
    expect(act(sw, 'a', { swap: true })).toBeNull();
    const later = play(s, [0]);
    expect(act(later, 'a', { swap: true })).toBeNull();
  });

  it('rejects occupied cells, wrong turn and bad input', () => {
    const s = play(init(['a', 'b'], 0), [10]);
    expect(act(s, 'b', { cell: 10 })).toBeNull();
    expect(act(s, 'a', { cell: 11 })).toBeNull();
    expect(act(s, 'b', { cell: 49 })).toBeNull();
    expect(act(s, 'b', { cell: -1 })).toBeNull();
    expect(act(s, 'b', null as any)).toBeNull();
  });

  it('a random full game always has a winner before the board fills', () => {
    let s = init(['a', 'b'], 0);
    let k = 0;
    while (s.winner === null) {
      const empty = s.board.map((v, i) => (v < 0 ? i : -1)).filter((i) => i >= 0);
      expect(empty.length).toBeGreaterThan(0);
      s = act(s, s.seats[s.turn], { cell: empty[(k++ * 13) % empty.length] })!;
    }
    expect(result(s)).not.toBeNull();
  });
});
