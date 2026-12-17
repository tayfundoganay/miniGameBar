import { describe, expect, it } from 'vitest';
import { createRng } from '../src/core/rng';
import { PICK_MS, REVEAL_MS, act, drop, init, publicView, restore, result, score, tick, type OrtalamaState } from '../src/games/ortalama/logic';

function pick(s: OrtalamaState, picks: Record<string, number>, now = 1000): OrtalamaState {
  for (const [id, n] of Object.entries(picks)) {
    const next = act(s, id, { pick: n }, now);
    if (!next) throw new Error(`bad pick ${id}:${n}`);
    s = next;
  }
  return s;
}

describe('Ortalama Avı', () => {
  it('scores closest to two thirds of the average', () => {
    const r = score({ a: 30, b: 60, c: 90 }, { num: 2, den: 3 }, false);
    expect(r.average).toBe(60);
    expect(r.target).toBe(40);
    expect(r.points).toEqual({ a: 3, b: 1, c: 0 });
  });

  it('gives an exact-hit bonus and shares ties', () => {
    const r = score({ a: 20, b: 20, c: 50 }, { num: 2, den: 3 }, false);
    expect(r.target).toBe(20);
    expect(r.points).toEqual({ a: 5, b: 5, c: 1 });
  });

  it('cancels same numbers with the Efsane rule', () => {
    const r = score({ a: 20, b: 20, c: 50, d: 0 }, { num: 2, den: 3 }, true);
    expect(r.clashed.sort()).toEqual(['a', 'b']);
    expect(r.points.a).toBe(0);
    expect(r.points.d + r.points.c).toBeGreaterThan(0);
  });

  it('caps the target at 100 for multipliers above one', () => {
    expect(score({ a: 100, b: 100, c: 90 }, { num: 5, den: 4 }, false).target).toBe(100);
  });

  it('keeps picks secret until everyone picked, then reveals and moves on', () => {
    let s = init(['a', 'b', 'c'], createRng(1), 1, 1000);
    expect(s.factors).toHaveLength(7);
    expect(s.factors[0]).toEqual({ num: 2, den: 3 });
    s = pick(s, { a: 10, b: 50 });
    expect(publicView(s).picks).toBeNull();
    expect(JSON.stringify(publicView(s))).not.toContain('50');
    expect(s.picked).toEqual(['a', 'b']);
    expect(act(s, 'a', { pick: 101 })).toBeNull();
    expect(act(s, 'zz', { pick: 3 })).toBeNull();
    s = pick(s, { c: 90 }, 2000);
    expect(s.phase).toBe('reveal');
    expect(s.history[0].picks).toEqual({ a: 10, b: 50, c: 90 });
    expect(act(s, 'a', { pick: 3 })).toBeNull();
    s = tick(s, 2000 + REVEAL_MS);
    expect(s.phase).toBe('pick');
    expect(s.round).toBe(2);
  });

  it('reveals with whoever picked when time runs out', () => {
    let s = init(['a', 'b', 'c'], createRng(1), 0, 1000);
    s = pick(s, { a: 10 });
    s = tick(s, 1000 + PICK_MS);
    expect(s.phase).toBe('reveal');
    expect(Object.keys(s.history[0].picks)).toEqual(['a']);
    expect(s.scores.a).toBe(3);
  });

  it('plays to the end and ranks by points', () => {
    let s = init(['a', 'b', 'c'], createRng(1), 0, 1);
    let t = 1;
    while (s.phase !== 'over') {
      s = pick(s, { a: 0, b: 40, c: 80 }, t);
      t += REVEAL_MS;
      s = tick(s, t);
    }
    expect(s.history).toHaveLength(5);
    expect(result(s)!.ranking[0]).toEqual(['b']);
  });

  it('asks for picks again after a host change and handles drop-outs', () => {
    let s = init(['a', 'b', 'c'], createRng(1), 1, 1);
    s = pick(s, { a: 10, b: 20 });
    const r = restore(publicView(s));
    expect(r.picks).toEqual({});
    expect(r.picked).toEqual([]);
    s = drop(s, 'c', 5);
    expect(s.phase).toBe('reveal');
    s = drop(s, 'b', 6);
    expect(s.phase).toBe('over');
  });
});
