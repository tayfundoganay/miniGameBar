import { describe, expect, it } from 'vitest';
import { act, init, result, type XoxState } from '../src/games/superxox/logic';

function play(s: XoxState, moves: [number, number][]): XoxState {
  for (const [board, cell] of moves) {
    const n = act(s, s.seats[s.turn], { board, cell });
    if (!n) throw new Error(`illegal ${board}/${cell}`);
    s = n;
  }
  return s;
}

describe('Süper XOX', () => {
  it('sends the opponent to the board matching the played cell', () => {
    const s = play(init(['a', 'b']), [[4, 2]]);
    expect(s.forced).toBe(2);
    expect(act(s, 'b', { board: 3, cell: 0 })).toBeNull();
    expect(act(s, 'b', { board: 2, cell: 0 })).not.toBeNull();
    expect(act(s, 'a', { board: 2, cell: 0 })).toBeNull();
  });

  it('claims a small board and frees the choice when sent to a closed board', () => {
    let s = play(init(['a', 'b']), [[4, 0], [0, 4], [4, 1], [1, 4], [4, 2]]);
    expect(s.boards[4]).toBe(0);
    expect(s.forced).toBe(2);
    // b plays cell 4 -> a would be sent to board 4, which is closed -> free choice.
    s = play(s, [[2, 4]]);
    expect(s.forced).toBe(-1);
  });

  it('wins with three small boards in a row', () => {
    const s0 = init(['a', 'b']);
    const boards = s0.boards.slice();
    boards[0] = 0;
    boards[1] = 0;
    const cells = s0.cells.slice();
    cells[2 * 9 + 0] = 0;
    cells[2 * 9 + 1] = 0;
    const s = play({ ...s0, boards, cells }, [[2, 2]]);
    expect(s.over).toBe(true);
    expect(s.line).toEqual([0, 1, 2]);
    expect(result(s)).toMatchObject({ ranking: [['a'], ['b']] });
  });

  it('a full playout always ends with a valid result', () => {
    let s = init(['a', 'b']);
    let guard = 0;
    while (!s.over && guard++ < 100) {
      let next: XoxState | null = null;
      for (let k = 0; k < 81 && !next; k++) {
        const i = (k * 7 + guard * 13) % 81;
        next = act(s, s.seats[s.turn], { board: Math.floor(i / 9), cell: i % 9 });
      }
      expect(next).not.toBeNull();
      s = next!;
    }
    expect(s.over).toBe(true);
    expect(result(s)!.ranking.flat().sort()).toEqual(['a', 'b']);
  });

  it('rejects moves after the game ends and out-of-range moves', () => {
    const s = init(['a', 'b']);
    expect(act(s, 'a', { board: 9, cell: 0 })).toBeNull();
    expect(act(s, 'a', { board: 0, cell: -1 })).toBeNull();
    expect(act({ ...s, over: true }, 'a', { board: 0, cell: 0 })).toBeNull();
  });
});
