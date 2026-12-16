import { describe, expect, it } from 'vitest';
import { STORE, act, init, result, type MangalaState } from '../src/games/mangala/logic';

const total = (s: MangalaState) => s.board.reduce((a, b) => a + b, 0);
function play(s: MangalaState, pit: number): MangalaState {
  const n = act(s, s.seats[s.turn], { pit });
  if (!n) throw new Error(`illegal pit ${pit}`);
  return n;
}

describe('Mangala', () => {
  it('puts the first stone back and sows the rest counter-clockwise', () => {
    const s = play(init(['a', 'b']), 0); // 4 stones: pits 0,1,2,3
    expect(s.board.slice(0, 6)).toEqual([1, 5, 5, 5, 4, 4]);
    expect(s.turn).toBe(1);
  });

  it('gives another turn when the last stone lands in your store', () => {
    const s = play(init(['a', 'b']), 3); // 4 stones: 3,4,5,store
    expect(s.board[STORE[0]]).toBe(1);
    expect(s.turn).toBe(0);
  });

  it('moves a single stone to the next pit', () => {
    let s = init(['a', 'b']);
    s = { ...s, board: s.board.map((v, i) => (i === 2 ? 1 : v)) };
    s = play(s, 2);
    expect(s.board[2]).toBe(0);
    expect(s.board[3]).toBe(5);
  });

  it('captures an opponent pit that becomes even', () => {
    let s = play(init(['a', 'b']), 5); // a: 5->(5,store,7,8): last at 8 -> 5 stones (odd)
    expect(s.board[8]).toBe(5);
    s = { ...s, turn: 0, board: s.board.map((v, i) => (i === 4 ? 4 : v)) };
    // a plays pit 4 with 4 stones: 4,5,store,7 -> pit 7 had 5, now 6 (even) -> captured.
    const before = s.board[STORE[0]];
    s = play(s, 4);
    expect(s.board[7]).toBe(0);
    expect(s.board[STORE[0]]).toBe(before + 1 + 6);
    expect(s.note).toMatch(/çift/);
  });

  it('captures from the opposite pit when landing in your own empty pit', () => {
    const s0 = init(['a', 'b']);
    const board = s0.board.slice();
    board[0] = 3; // sow 0,1,2 -> last in pit 2
    board[2] = 0;
    let s = { ...s0, board };
    const opp = s.board[10];
    s = play(s, 0);
    expect(s.board[2]).toBe(0);
    expect(s.board[10]).toBe(0);
    expect(s.board[STORE[0]]).toBe(opp + 1);
  });

  it('never skips into the opponent store and conserves stones', () => {
    let s = init(['a', 'b']);
    let guard = 0;
    while (!s.over && guard++ < 500) {
      const seat = s.turn;
      const pits = [0, 1, 2, 3, 4, 5].filter((p) => s.board[seat * 7 + p] > 0);
      const before = s.board[STORE[1 - seat]];
      s = play(s, pits[guard % pits.length]);
      if (!s.over) expect(s.board[STORE[1 - seat]]).toBeGreaterThanOrEqual(before);
      expect(total(s)).toBe(48);
    }
    expect(s.over).toBe(true);
    const r = result(s)!;
    expect(r.ranking.flat().sort()).toEqual(['a', 'b']);
    expect(s.board[STORE[0]] + s.board[STORE[1]]).toBe(48);
  });

  it('rejects illegal moves', () => {
    const s = init(['a', 'b']);
    expect(act(s, 'b', { pit: 0 })).toBeNull();
    expect(act(s, 'a', { pit: 6 })).toBeNull();
    expect(act(s, 'a', { pit: -1 })).toBeNull();
    const empty = { ...s, board: s.board.map((v, i) => (i === 1 ? 0 : v)) };
    expect(act(empty, 'a', { pit: 1 })).toBeNull();
  });
});
