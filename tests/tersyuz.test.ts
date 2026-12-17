import { describe, expect, it } from 'vitest';
import { act, counts, flipsFor, init, legalMoves, result, type TersYuzState } from '../src/games/tersyuz/logic';

describe('ters yüz', () => {
  it('starts with four discs in the middle, sized by level', () => {
    for (const [lvl, n] of [[0, 6], [1, 8], [2, 10]]) {
      const s = init(['a', 'b'], lvl);
      expect(s.n).toBe(n);
      expect(counts(s)).toEqual([2, 2]);
      expect(legalMoves(s.board, n, 0)).toHaveLength(4);
    }
  });

  it('flips sandwiched discs and passes the turn', () => {
    let s = init(['a', 'b'], 1);
    const move = legalMoves(s.board, 8, 0)[0];
    const flips = flipsFor(s.board, 8, 0, move);
    expect(flips).toHaveLength(1);
    s = act(s, 'a', { cell: move })!;
    expect(s.board[move]).toBe(0);
    expect(s.board[flips[0]]).toBe(0);
    expect(counts(s)).toEqual([4, 1]);
    expect(s.turn).toBe(1);
  });

  it('rejects illegal moves, wrong turn and bad input', () => {
    const s = init(['a', 'b'], 1);
    expect(act(s, 'b', { cell: legalMoves(s.board, 8, 1)[0] })).toBeNull();
    expect(act(s, 'a', { cell: 0 })).toBeNull();
    expect(act(s, 'a', { cell: 27 })).toBeNull(); // occupied
    expect(act(s, 'a', { cell: 1.5 } as any)).toBeNull();
    expect(act(s, 'a', null as any)).toBeNull();
    expect(act(s, 'x', { cell: legalMoves(s.board, 8, 0)[0] })).toBeNull();
  });

  it('skips a player with no move and ends when nobody can move', () => {
    // 6x6: seat 1 has a single disc that seat 0 can capture; afterwards nobody can move.
    const n = 6;
    const board = Array(n * n).fill(-1);
    board[0] = 0;
    board[1] = 1;
    let s: TersYuzState = { ...init(['a', 'b'], 0), board };
    expect(legalMoves(board, n, 0)).toEqual([2]);
    s = act(s, 'a', { cell: 2 })!;
    expect(s.over).toBe(true);
    expect(result(s)).toEqual({ ranking: [['a'], ['b']], scores: { a: 3, b: 0 }, summary: 'Taşlar: 3 - 0' });

    // Seat 1 cannot answer, so seat 0 moves again.
    const b2 = Array(n * n).fill(-1);
    b2[0] = 0;
    b2[1] = 1;
    b2[12] = 0;
    b2[13] = 1;
    s = { ...init(['a', 'b'], 0), board: b2 };
    s = act(s, 'a', { cell: 2 })!;
    expect(s.over).toBe(false);
    expect(legalMoves(s.board, n, 1).length).toBe(0);
    expect(s.turn).toBe(0);
    expect(s.passed).toBe(1);
  });

  it('random full games always end with a valid result', () => {
    for (const lvl of [0, 1]) {
      let s = init(['a', 'b'], lvl);
      let guard = 0;
      while (!s.over && guard++ < 200) {
        const moves = legalMoves(s.board, s.n, s.turn);
        s = act(s, s.seats[s.turn], { cell: moves[(guard * 7) % moves.length] })!;
        expect(s).not.toBeNull();
      }
      const r = result(s)!;
      expect(r).not.toBeNull();
      expect(r.ranking.flat().sort()).toEqual(['a', 'b']);
    }
  });
});
