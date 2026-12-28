import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRng } from '../src/core/rng';
import * as al from '../src/games/almayayim/logic';
import { idleRound } from './helpers/oda';

const start = (level = 1) => al.init(['a', 'b', 'c'], createRng(3), level, 1000);

describe('Yok, Almayayım', () => {
  it('counts only the lowest plate of a row', () => {
    expect(al.calories([14, 12, 13, 20])).toBe(32);
    expect(al.calories([])).toBe(0);
  });

  it('gives a short turn to a player who missed the last one', () => {
    let s = start();
    const [x] = s.players;
    s = al.tick(s, s.phaseEnd);
    expect(s.asleep).toEqual([x]);
    for (let i = 0; i < 2; i++) s = al.act(s, s.turn, { t: 'pass', m: s.move }, 5000)!;
    expect(s).toMatchObject({ turn: x, phaseEnd: 5000 + al.NAP_TURN_MS });
    s = al.act(s, x, { t: 'pass', m: s.move }, 6000)!;
    expect(s.asleep).toEqual([]);
  });

  it('passing pays an excuse, taking collects them and keeps the turn', () => {
    let s = start();
    const [x, y] = s.players;
    const plate = s.plate;
    expect(s.turn).toBe(x);
    expect(al.act(s, y, { t: 'take', m: s.move }, 1)).toBeNull();
    s = al.act(s, x, { t: 'pass', m: s.move }, 1)!;
    expect(s).toMatchObject({ pot: 1, turn: y });
    s = al.act(s, y, { t: 'take', m: s.move }, 1)!;
    expect(s.taken[y]).toEqual([plate]);
    expect(s.excuses).toMatchObject({ [x]: 10, [y]: 12 });
    expect(s).toMatchObject({ turn: y, pot: 0 });
  });

  it('a late tap cannot play the next turn, and no excuses means taking', () => {
    let s = start();
    const old = s.move;
    s = al.act(s, s.turn, { t: 'take', m: old }, 1)!;
    expect(al.act(s, s.turn, { t: 'take', m: old }, 1)).toBeNull();
    s = { ...s, excuses: { ...s.excuses, [s.turn]: 0 } };
    expect(al.act(s, s.turn, { t: 'pass', m: s.move }, 1)).toBeNull();
    expect(al.tick(s, s.phaseEnd).taken[s.turn]).toHaveLength(2);
  });

  it('excuses are never lost', () => {
    let s = start();
    for (let i = 0; i < 60 && s.phase === 'turn'; i++) {
      expect(s.pot + Object.values(s.excuses).reduce((a, b) => a + b, 0)).toBe(33);
      s = al.act(s, s.turn, { t: i % 3 && s.excuses[s.turn] ? 'pass' : 'take', m: s.move }, 1)!;
    }
  });

  it('hides the kitchen and refills it from unseen plates', () => {
    const s = start();
    const pub = al.publicView(s);
    expect(pub.deck).toBeNull();
    const r = al.restore(pub);
    expect(r.deck).toHaveLength(s.left);
    expect(r.deck).not.toContain(s.plate);
  });

  it('timers alone finish every level', () => {
    for (const level of [0, 1, 2]) {
      let s = start(level);
      for (let i = 0; i < 3000 && s.phase !== 'over'; i++) s = al.tick(s, s.phaseEnd);
      expect(al.result(s)!.ranking.flat().sort()).toEqual(['a', 'b', 'c']);
    }
  });
});

describe('Yok, Almayayım odada', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());
  it('survives the host leaving and keeps the kitchen secret', () => idleRound('almayayim', { secret: (g) => g.deck === null, steps: 800 }), 60_000);
});
