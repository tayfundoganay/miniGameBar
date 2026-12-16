import { describe, expect, it } from 'vitest';
import { COLS, ROWS, act, init, result, type DortleState } from '../src/games/dortle/logic';

function play(state: DortleState, cols: number[]): DortleState {
  for (const col of cols) {
    const next = act(state, state.seats[state.turn], { col });
    if (!next) throw new Error(`illegal move ${col}`);
    state = next;
  }
  return state;
}

describe('Dörtle', () => {
  it('drops discs to the bottom and alternates turns', () => {
    let s = init(['a', 'b']);
    s = play(s, [3, 3]);
    expect(s.board[(ROWS - 1) * COLS + 3]).toBe(0);
    expect(s.board[(ROWS - 2) * COLS + 3]).toBe(1);
    expect(s.turn).toBe(0);
  });

  it('rejects moves out of turn, by spectators and into full columns', () => {
    let s = init(['a', 'b']);
    expect(act(s, 'b', { col: 0 })).toBeNull();
    expect(act(s, 'zz', { col: 0 })).toBeNull();
    expect(act(s, 'a', { col: 7 })).toBeNull();
    expect(act(s, 'a', { col: 1.5 })).toBeNull();
    s = play(s, [0, 0, 0, 0, 0, 0]);
    expect(act(s, 'a', { col: 0 })).toBeNull();
  });

  it('detects horizontal, vertical and both diagonal wins', () => {
    const h = play(init(['a', 'b']), [0, 0, 1, 1, 2, 2, 3]);
    expect(result(h)).toMatchObject({ ranking: [['a'], ['b']] });
    expect(h.line).toHaveLength(4);

    const v = play(init(['a', 'b']), [0, 1, 0, 1, 0, 1, 0]);
    expect(v.winner).toBe(0);

    // a: diagonal up-right from (5,0)
    const d1 = play(init(['a', 'b']), [0, 1, 1, 2, 2, 3, 2, 3, 3, 6, 3]);
    expect(d1.winner).toBe(0);

    // a: diagonal up-left from (5,6)
    const d2 = play(init(['a', 'b']), [6, 5, 5, 4, 4, 3, 4, 3, 3, 0, 3]);
    expect(d2.winner).toBe(0);
  });

  it('stops accepting moves after a win', () => {
    const s = play(init(['a', 'b']), [0, 1, 0, 1, 0, 1, 0]);
    expect(act(s, 'b', { col: 2 })).toBeNull();
  });

  it('declares a draw when the board fills without four in a row', () => {
    // Column order that fills the board with no line of four.
    const order = [0, 1, 0, 1, 0, 1, 1, 0, 1, 0, 1, 0, 2, 3, 2, 3, 2, 3, 3, 2, 3, 2, 3, 2, 4, 5, 4, 5, 4, 5, 5, 4, 5, 4, 5, 4, 6, 6, 6, 6, 6, 6];
    const s = play(init(['a', 'b']), order);
    expect(s.draw).toBe(true);
    expect(result(s)).toMatchObject({ ranking: [['a', 'b']] });
  });
});
