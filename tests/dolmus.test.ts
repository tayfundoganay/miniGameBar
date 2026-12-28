import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRng } from '../src/core/rng';
import * as dm from '../src/games/dolmus/logic';
import { idleRound } from './helpers/oda';

const P = ['a', 'b', 'c'];
const start = (level = 1, now = 1000) => dm.init(P, createRng(1), level, now);
/** A state where the players hold exactly these cards. */
const rig = (buses: number[][], cards: Record<string, number[]>) => ({ ...start(), buses, cards, left: 1 });
const settle = (s: dm.DolmusState) => {
  for (let i = 0; i < 20 && s.phase === 'board'; i++) s = dm.tick(s, s.phaseEnd);
  return s;
};

describe('Dolmuş', () => {
  it('fares', () => {
    expect([1, 5, 10, 11, 55, 100].map(dm.fare)).toEqual([1, 2, 3, 5, 7, 3]);
  });

  it('deals ten different cards each and four buses', () => {
    for (const level of [0, 1, 2]) {
      const s = start(level);
      const all = [...P.flatMap((p) => s.cards![p]), ...s.buses.flat()];
      expect(new Set(all).size).toBe(34);
      expect(Math.max(...all)).toBeLessThanOrEqual(level === 2 ? 34 : 104);
    }
  });

  it('waits only a moment for a player who missed the last pick', () => {
    let s = start();
    const choose = (p: string, now: number) => (s = dm.act(s, p, { t: 'pick', card: s.cards![p][0] }, now)!);
    choose('a', 2000);
    choose('b', 2000);
    expect(s.phaseEnd).toBe(1000 + dm.PICK_MS);
    s = dm.tick(s, s.phaseEnd);
    expect(s.asleep).toEqual(['c']);
    for (let i = 0; i < 40 && s.phase !== 'pick'; i++) s = dm.tick(s, s.phaseEnd);
    const now = s.phaseEnd - dm.PICK_MS + 1000;
    choose('a', now);
    choose('b', now);
    expect(s).toMatchObject({ phase: 'pick', phaseEnd: now + 4000 });
    choose('c', now);
    expect(s.asleep).toEqual([]);
  });

  it('boards lowest first behind the closest lower number', () => {
    let s: dm.DolmusState = rig([[10], [20], [30], [40]], { a: [45], b: [21], c: [44] });
    for (const p of P) s = dm.act(s, p, { t: 'pick', card: s.cards![p][0] }, 1)!;
    expect(s.queue.map((q) => q.p)).toEqual(['b', 'c', 'a']);
    s = settle(s);
    expect(s.buses).toEqual([[10], [20, 21], [30], [40, 44, 45]]);
    expect(s.money).toEqual({ a: 60, b: 60, c: 60 });
    expect(s.phase).toBe('summary');
  });

  it('the sixth passenger pays the bus, a too low one chooses', () => {
    let s: dm.DolmusState = rig([[10, 11, 12, 13, 14], [20], [30], [40]], { a: [15], b: [2], c: [41] });
    for (const p of P) s = dm.act(s, p, { t: 'pick', card: s.cards![p][0] }, 1)!;
    s = settle(s);
    expect(s.phase).toBe('choose');
    expect(dm.act(s, 'a', { t: 'bus', bus: 1 }, 5)).toBeNull();
    s = settle(dm.act(s, 'b', { t: 'bus', bus: 1 }, 5)!);
    // 10+11+12+13+14 = 3+5+1+1+1
    expect(s.money).toEqual({ a: 60 - 11, b: 60 - 3, c: 60 });
    expect(s.buses).toEqual([[15], [2], [30], [40, 41]]);
  });

  it('refuses cards you do not hold and hides everything', () => {
    const s = start();
    expect(dm.act(s, 'a', { t: 'pick', card: s.cards!.b[0] }, 1)).toBeNull();
    expect(dm.act(s, 'x', { t: 'pick', card: 1 }, 1)).toBeNull();
    expect(dm.publicView(s)).toMatchObject({ cards: null, picks: null });
    expect(dm.privateView(s, 'a')!.cards).toEqual(s.cards!.a);
  });

  it('a new host deals the hand again and gives its fares back', () => {
    const s = { ...start(), money: { a: 50, b: 60, c: 40 }, paid: { a: 10, b: 0, c: 5 } };
    const r = dm.restore(dm.publicView(s));
    expect(r.money).toEqual({ a: 60, b: 60, c: 45 });
    expect(r.cards!.a).toHaveLength(10);
  });

  it('a leaving chooser does not block the table', () => {
    let s: dm.DolmusState = rig([[10], [20], [30], [40]], { a: [15], b: [2], c: [41] });
    for (const p of P) s = dm.act(s, p, { t: 'pick', card: s.cards![p][0] }, 1)!;
    s = settle(s);
    s = settle(dm.drop(s, 'b', 10));
    expect(s.phase).toBe('summary');
  });

  it('timers alone finish every level', () => {
    for (const level of [0, 1, 2]) {
      let s = start(level);
      for (let i = 0; i < 2000 && s.phase !== 'over'; i++) s = dm.tick(s, s.phaseEnd);
      expect(dm.result(s)!.ranking.flat().sort()).toEqual(P);
    }
  });
});

describe('Dolmuş odada', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());
  it('survives the host leaving and keeps the hands secret', () => idleRound('dolmus', { secret: (g) => g.cards === null && g.picks === null }), 60_000);
});
