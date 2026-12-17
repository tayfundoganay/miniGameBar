import { describe, expect, it } from 'vitest';
import { act, init, lineAt, result, type BesleState } from '../src/games/besle/logic';

function play(s: BesleState, cells: number[]): BesleState {
  for (const cell of cells) {
    const next = act(s, s.seats[s.turn], { cell });
    if (!next) throw new Error(`illegal move ${cell}`);
    s = next;
  }
  return s;
}

describe('Beşle', () => {
  it('uses the board size of the level', () => {
    expect(init(['a', 'b'], 0).board).toHaveLength(121);
    expect(init(['a', 'b'], 1).board).toHaveLength(225);
    expect(init(['a', 'b'], 2).exact).toBe(true);
  });

  it('rejects moves out of turn, on taken cells and off the board', () => {
    let s = init(['a', 'b'], 1);
    expect(act(s, 'b', { cell: 0 })).toBeNull();
    expect(act(s, 'a', { cell: 225 })).toBeNull();
    expect(act(s, 'a', { cell: 1.5 })).toBeNull();
    s = play(s, [0]);
    expect(act(s, 'b', { cell: 0 })).toBeNull();
  });

  it('wins with five in a row across and diagonally', () => {
    let s = init(['a', 'b'], 1);
    // a: 0..4 across, b: second row.
    s = play(s, [0, 15, 1, 16, 2, 17, 3, 18, 4]);
    expect(s.winner).toBe(0);
    expect(s.line).toEqual([0, 1, 2, 3, 4]);
    expect(result(s)!.ranking).toEqual([['a'], ['b']]);
    expect(act(s, 'b', { cell: 100 })).toBeNull();

    let d = init(['a', 'b'], 1);
    d = play(d, [0, 1, 16, 2, 32, 3, 48, 4, 64]);
    expect(d.winner).toBe(0);
  });

  it('does not count six in a row with the exact-five rule', () => {
    const board = Array(225).fill(-1);
    for (const c of [0, 1, 2, 4, 5]) board[c] = 0;
    board[3] = 0;
    expect(lineAt(board, 15, 3, true)).toBeNull();
    expect(lineAt(board, 15, 3, false)).not.toBeNull();
  });
});
