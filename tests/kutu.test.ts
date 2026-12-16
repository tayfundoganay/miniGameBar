import { describe, expect, it } from 'vitest';
import { act, init, isOver, result, type KutuAction, type KutuState } from '../src/games/kutu/logic';

function move(s: KutuState, a: KutuAction): KutuState {
  const next = act(s, s.seats[s.turn], a);
  if (!next) throw new Error(`illegal ${JSON.stringify(a)}`);
  return next;
}

/** Every edge of the board in a fixed order. */
function allEdges(s: KutuState): KutuAction[] {
  const out: KutuAction[] = [];
  for (let r = 0; r <= s.h; r++) for (let c = 0; c < s.w; c++) out.push({ kind: 'h', r, c });
  for (let r = 0; r < s.h; r++) for (let c = 0; c <= s.w; c++) out.push({ kind: 'v', r, c });
  return out;
}

describe('Kutu Kapmaca', () => {
  it('sizes the board by player count', () => {
    expect(init(['a', 'b'])).toMatchObject({ w: 4, h: 4 });
    expect(init(['a', 'b', 'c'])).toMatchObject({ w: 5, h: 5 });
  });

  it('passes the turn unless a box is closed, then the closer moves again', () => {
    let s = init(['a', 'b']);
    s = move(s, { kind: 'h', r: 0, c: 0 }); // a
    expect(s.turn).toBe(1);
    s = move(s, { kind: 'h', r: 1, c: 0 }); // b
    s = move(s, { kind: 'v', r: 0, c: 0 }); // a
    expect(s.turn).toBe(1);
    s = move(s, { kind: 'v', r: 0, c: 1 }); // b closes box 0
    expect(s.boxes[0]).toBe(1);
    expect(s.lastBoxes).toEqual([0]);
    expect(s.turn).toBe(1);
  });

  it('one edge can close two boxes at once', () => {
    let s = init(['a', 'b']);
    // Surround boxes (0,0) and (0,1) except the shared vertical edge.
    for (const a of [
      { kind: 'h', r: 0, c: 0 },
      { kind: 'h', r: 0, c: 1 },
      { kind: 'h', r: 1, c: 0 },
      { kind: 'h', r: 1, c: 1 },
      { kind: 'v', r: 0, c: 0 },
      { kind: 'v', r: 0, c: 2 },
    ] as KutuAction[])
      s = move(s, a);
    const who = s.turn;
    s = move(s, { kind: 'v', r: 0, c: 1 });
    expect(s.boxes.slice(0, 2)).toEqual([who, who]);
    expect(s.lastBoxes).toEqual([0, 1]);
  });

  it('rejects illegal moves', () => {
    const s = move(init(['a', 'b']), { kind: 'h', r: 0, c: 0 });
    expect(act(s, 'a', { kind: 'h', r: 1, c: 0 })).toBeNull(); // not a's turn
    expect(act(s, 'b', { kind: 'h', r: 0, c: 0 })).toBeNull(); // taken
    expect(act(s, 'b', { kind: 'h', r: 5, c: 0 })).toBeNull(); // off board
    expect(act(s, 'b', { kind: 'v', r: 0, c: 5 })).toBeNull();
    expect(act(s, 'b', { kind: 'x' as 'h', r: 0, c: 0 })).toBeNull();
    expect(act(s, 'zz', { kind: 'h', r: 1, c: 0 })).toBeNull();
  });

  it('ends when every box is taken and ranks by boxes', () => {
    let s = init(['a', 'b', 'c']);
    for (const a of allEdges(s)) s = move(s, a);
    expect(isOver(s)).toBe(true);
    const r = result(s)!;
    const total = r.ranking.flat();
    expect(total.sort()).toEqual(['a', 'b', 'c']);
    const owned = (id: string) => s.boxes.filter((b) => s.seats[b] === id).length;
    for (let i = 1; i < r.ranking.length; i++) expect(owned(r.ranking[i - 1][0])).toBeGreaterThan(owned(r.ranking[i][0]));
    expect(act(s, s.seats[s.turn], { kind: 'h', r: 0, c: 0 })).toBeNull();
  });
});
