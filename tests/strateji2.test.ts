import { describe, expect, it } from 'vitest';
import { createRng } from '../src/core/rng';
import * as gol from '../src/games/ortakgol/logic';
import * as secim from '../src/games/secim/logic';
import * as tz from '../src/games/terazi/logic';
import * as bh from '../src/games/bahce/logic';

const rng = () => createRng(7);

describe('Ortak Göl', () => {
  it('regrows what is left and pays what was caught', () => {
    const r = gol.settle(40, { a: 5, b: 5, c: 3 }, 1.5, 48);
    expect(r.total).toBe(13);
    expect(r.got).toEqual({ a: 5, b: 5, c: 3 });
    expect(r.after).toBe(41);
    expect(r.collapsed).toBe(false);
  });
  it('collapses when over-fished, shares the rest and halves everyone', () => {
    const r = gol.settle(10, { a: 8, b: 8 }, 1.5, 48);
    expect(r.collapsed).toBe(true);
    expect(r.got).toEqual({ a: 5, b: 5 });
    let s = gol.init(['a', 'b', 'c'], rng(), 1, 1);
    s = { ...s, fish: 10, scores: { a: 10, b: 4, c: 0 } };
    s = gol.act(s, 'a', { catch: 8 }, 2)!;
    s = gol.act(s, 'b', { catch: 8 }, 2)!;
    s = gol.act(s, 'c', { catch: 0 }, 2)!;
    expect(s.phase).toBe('over');
    expect(s.scores).toEqual({ a: 7, b: 4, c: 0 });
    expect(gol.result(s)!.ranking[0]).toEqual(['a']);
  });
  it('hides picks in the public copy and rejects bad catches', () => {
    const s = gol.init(['a', 'b', 'c'], rng(), 1, 1);
    expect(gol.act(s, 'a', { catch: 9 })).toBeNull();
    const t = gol.act(s, 'a', { catch: 3 })!;
    expect(gol.publicView(t).picks).toBeNull();
    expect(gol.restore(gol.publicView(t)).picks).toEqual({});
  });
});

describe('Seçim Gecesi', () => {
  const cities = [
    { name: 'A', votes: 5 },
    { name: 'B', votes: 3 },
  ];
  it('gives each city to the biggest spender, incumbent wins ties', () => {
    const r = secim.decide(cities, { a: [6, 0], b: [6, 1] }, ['a', null]);
    expect(r.winners).toEqual(['a', 'b']);
    expect(r.points).toEqual({ a: 5, b: 3 });
    expect(secim.decide(cities, { a: [6, 0], b: [6, 0] }, [null, null]).winners).toEqual([null, null]);
  });
  it('refuses plans over budget and carries money at Efsane', () => {
    let s = secim.init(['a', 'b'], rng(), 2, 1);
    const zeros = s.cities.map(() => 0);
    expect(secim.act(s, 'a', { spend: zeros.map((_, i) => (i === 0 ? secim.BUDGET + 1 : 0)) })).toBeNull();
    s = secim.act(s, 'a', { spend: zeros.map((_, i) => (i === 0 ? 4 : 0)) }, 2)!;
    s = secim.act(s, 'b', { spend: zeros }, 2)!;
    expect(s.phase).toBe('reveal');
    expect(s.budget).toEqual({ a: secim.BUDGET * 2 - 4, b: secim.BUDGET * 2 });
    expect(s.holder[0]).toBe('a');
  });
});

describe('Terazi', () => {
  it('tips over the limit and burns the tipper\'s round points', () => {
    let s = tz.init(['a', 'b'], rng(), 1, 1);
    s = tz.act(s, 'a', { w: 2, pos: 4 }, 2)!; // torque 8, a +8
    expect(s.roundPts.a).toBe(8);
    expect(tz.act(s, 'a', { w: 1, pos: 1 })).toBeNull(); // not a's turn
    s = tz.act(s, 'b', { w: 1, pos: 1 }, 3)!; // 9, b +1
    s = tz.act(s, 'a', { w: 5, pos: 3 }, 4)!; // 24 > 10: tipped
    expect(s.tipped).toBe('a');
    expect(s.phase).toBe('pause');
    expect(s.scores).toEqual({ a: 0, b: 1 });
  });
  it('the auto move picks the safest spot and the next round resets hands', () => {
    let s = tz.init(['a', 'b'], rng(), 1, 1);
    s = tz.act(s, 'a', { w: 3, pos: 3 }, 2)!;
    expect(tz.autoMove(s, 'b')).toEqual({ w: 1, pos: -4 });
    s = tz.tick(s, 2 + tz.TURN_MS);
    expect(tz.torque(s.board)).toBe(5);
    let guard = 0;
    while (s.phase !== 'over' && guard++ < 200) s = tz.tick(s, s.phaseEnd);
    expect(s.phase).toBe('over');
    expect(tz.result(s)!.ranking.flat().sort()).toEqual(['a', 'b']);
  });
});

describe('Bahçe Savaşı', () => {
  it('sprouts next to two of your plants and flips plants surrounded by three', () => {
    const E = bh.EMPTY;
    // 3x3: a plants at 1 and 3 -> 0 and 4 sprout for a.
    const g = bh.grow([E, 0, E, 0, E, E, E, E, E], 3);
    expect(g.cells[0]).toBe(0);
    expect(g.cells[4]).toBe(0);
    // b's plant in the middle with three of a's around flips.
    const f = bh.grow([E, 0, E, 0, 1, 0, E, E, E], 3);
    expect(f.cells[4]).toBe(0);
  });
  it('grows after every player planted and ends after the last round', () => {
    let s = bh.init(['a', 'b'], rng(), 0, 1);
    s = bh.act(s, 'a', { cell: 0 }, 2)!;
    expect(bh.act(s, 'a', { cell: 1 })).toBeNull();
    s = bh.act(s, 'b', { cell: 35 }, 3)!;
    expect(s.round).toBe(2);
    let guard = 0;
    while (!s.over && guard++ < 100) s = bh.tick(s, s.phaseEnd);
    expect(s.over).toBe(true);
    expect(bh.result(s)!.ranking.flat().sort()).toEqual(['a', 'b']);
  });
});
