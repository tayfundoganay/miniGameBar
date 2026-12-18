import { describe, expect, it } from 'vitest';
import { createRng } from '../src/core/rng';
import { READY_MS, ROPE_END, WRONG_LOCK_MS, act, drop, initTeams, question, result, tick } from '../src/games/halat/logic';

const T = 1_000_000;
const go = T + READY_MS;

describe('halat çekme', () => {
  it('questions are the same everywhere and have one right choice', () => {
    for (let lvl = 0; lvl < 3; lvl++)
      for (let i = 0; i < 40; i++) {
        const q = question(42, 'ali', i, lvl);
        expect(question(42, 'ali', i, lvl)).toEqual(q);
        expect(new Set(q.choices).size).toBe(4);
        expect(q.choices).toContain(q.answer);
      }
  });

  it('right answers pull the rope, wrong ones lock for a moment', () => {
    let s = initTeams([['a', 'b'], ['c', 'd']], createRng(1), 1, T);
    const q = question(s.seed, 'a', 0, s.level);
    expect(act(s, 'a', { t: 'ans', i: 0, c: q.answer }, T)).toBeNull(); // not started
    s = act(s, 'a', { t: 'ans', i: 0, c: q.answer }, go)!;
    expect(s.rope).toBeGreaterThan(0);
    expect(s.pulls[0]).toBe(1);
    const q2 = question(s.seed, 'c', 0, s.level);
    const wrong = q2.choices.find((c) => c !== q2.answer)!;
    s = act(s, 'c', { t: 'ans', i: 0, c: wrong }, go)!;
    expect(s.lockUntil.c).toBe(go + WRONG_LOCK_MS);
    expect(act(s, 'c', { t: 'ans', i: 1, c: 0 }, go + 100)).toBeNull();
    // Old question numbers are refused.
    expect(act(s, 'a', { t: 'ans', i: 0, c: q.answer }, go + 200)).toBeNull();
  });

  it('reaching the line wins at once; otherwise the knot side wins at the end', () => {
    let s = initTeams([['a', 'b'], ['c', 'd']], createRng(1), 0, T);
    let t = go;
    while (!s.done) {
      const i = s.qi.a;
      s = act(s, 'a', { t: 'ans', i, c: question(s.seed, 'a', i, 0).answer }, (t += 10))!;
    }
    expect(s.rope).toBe(ROPE_END);
    expect(result(s)!.ranking[0]).toEqual(['a', 'b']);
    let u = initTeams([['a', 'b'], ['c', 'd']], createRng(2), 0, T);
    u = act(u, 'd', { t: 'ans', i: 0, c: question(u.seed, 'd', 0, 0).answer }, go)!;
    u = tick(u, T + 100_000);
    expect(result(u)!.ranking[0]).toEqual(['c', 'd']);
  });

  it('smaller teams pull harder; a team leaving loses', () => {
    let s = initTeams([['a', 'b'], ['c', 'd', 'e']], createRng(1), 1, T);
    const a = act(s, 'a', { t: 'ans', i: 0, c: question(s.seed, 'a', 0, 1).answer }, go)!;
    const c = act(s, 'c', { t: 'ans', i: 0, c: question(s.seed, 'c', 0, 1).answer }, go)!;
    expect(Math.abs(a.rope)).toBeGreaterThan(Math.abs(c.rope));
    s = drop(drop(s, 'a'), 'b');
    expect(s.done).toBe(true);
    expect(result(s)!.ranking[0]).toEqual(['c', 'd', 'e']);
  });
});
