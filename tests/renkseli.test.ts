import { describe, expect, it } from 'vitest';
import { createRng } from '../src/core/rng';
import { COLORS, act, allowedColors, corners, counts, currentColor, init, preview, result, type SelState } from '../src/games/renkseli/logic';

describe('Renk Seli', () => {
  it('starts every player in a corner with distinct colors', () => {
    for (const players of [2, 3, 4]) {
      const ids = ['a', 'b', 'c', 'd'].slice(0, players);
      const s = init(ids, createRng(players), 0);
      expect(s.n).toBe(10);
      const start = corners(s.n, players);
      start.forEach((cell, seat) => expect(s.owner[cell]).toBe(seat));
      expect(new Set(ids.map((_, k) => currentColor(s, k))).size).toBe(players);
    }
    expect(init(['a', 'b'], createRng(1), 2).n).toBe(16);
  });

  it('only allows colors nobody currently holds, and only on your turn', () => {
    const s = init(['a', 'b'], createRng(3), 1);
    const allowed = allowedColors(s);
    expect(allowed).toHaveLength(COLORS - 2);
    expect(act(s, 'a', { color: currentColor(s, 1) })).toBeNull();
    expect(act(s, 'b', { color: allowed[0] })).toBeNull();
    expect(act(s, 'a', { color: 99 })).toBeNull();
  });

  it('floods into matching neighbours exactly as previewed', () => {
    const s = init(['a', 'b'], createRng(5), 1);
    const c = allowedColors(s)[0];
    const expected = preview(s, 0, c);
    const before = counts(s)[0];
    const next = act(s, 'a', { color: c })!;
    expect(counts(next)[0]).toBe(before + expected);
    expect(next.gained).toHaveLength(expected);
    expect(next.owner.every((o, i) => o !== 0 || next.colors[i] === c)).toBe(true);
    expect(next.turn).toBe(1);
  });

  it('a greedy playout ends with a full or stuck board and a valid ranking', () => {
    for (const seed of [1, 2, 3]) {
      let s: SelState = init(['a', 'b', 'c'], createRng(seed), 0);
      let guard = 0;
      while (!s.over && guard++ < 500) {
        const seat = s.turn;
        const best = allowedColors(s).sort((x, y) => preview(s, seat, y) - preview(s, seat, x))[0];
        s = act(s, s.seats[seat], { color: best })!;
      }
      expect(s.over).toBe(true);
      const r = result(s)!;
      expect(r.ranking.flat().sort()).toEqual(['a', 'b', 'c']);
      const n = counts(s);
      expect(n.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(s.n * s.n);
    }
  });
});
