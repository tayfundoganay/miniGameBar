import { describe, expect, it } from 'vitest';
import { createRng } from '../src/core/rng';
import { H, HOMES, JAIL_MS, MID, STEP_MS, W, act, drop, initTeams, makeMap, result, rock, tick, type BayrakState } from '../src/games/bayrak/logic';

const T = 1_000_000;
function field(pos: Record<string, [number, number]>, teams: string[][] = [['a', 'b'], ['c', 'd']]): BayrakState {
  const s0 = initTeams(teams, createRng(2), 1, T - 10_000);
  const s = { ...s0, map: '.'.repeat(W * H), stepAt: T + STEP_MS, startAt: T, endAt: T + 180_000 };
  const runners = { ...s.runners };
  for (const [p, [x, y]] of Object.entries(pos)) runners[p] = { ...runners[p], x, y };
  return { ...s, runners };
}
const walk = (s: BayrakState, n: number, from = T) => {
  for (let i = 1; i <= n; i++) s = tick(s, from + i * STEP_MS);
  return s;
};

describe('bayrak kapmaca', () => {
  it('maps are mirrored and keep the flags free', () => {
    for (let seed = 1; seed < 20; seed++) {
      const m = { map: makeMap(createRng(seed)) };
      for (const [x, y] of HOMES) expect(rock(m, x, y)).toBe(false);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) expect(rock(m, x, y)).toBe(rock(m, W - 1 - x, y));
    }
  });

  it('grab the flag and bring it home to score', () => {
    let s = field({ a: [HOMES[1][0] - 1, HOMES[1][1]], b: [0, 0], c: [12, 8], d: [12, 0] });
    s = act(s, 'a', { t: 'dir', d: 'r' }, T)!;
    s = walk(s, 1);
    expect(s.runners.a.flag).toBe(true);
    s = act(s, 'a', { t: 'dir', d: 'l' }, T + STEP_MS)!;
    s = walk(s, 12, T + STEP_MS);
    expect(s.score).toEqual([1, 0]);
    expect(s.runners.a.flag).toBe(false);
  });

  it('a guard catches an opponent in their own half', () => {
    let s = field({ a: [8, 2], b: [0, 0], c: [10, 2], d: [12, 8] });
    s = act(s, 'a', { t: 'dir', d: 'r' }, T)!;
    s = walk(s, 1);
    expect(s.runners.a.x).toBe(0);
    expect(s.runners.a.stunUntil).toBe(T + STEP_MS + JAIL_MS);
    expect(s.runners.c.tags).toBe(1);
  });

  it('the middle column is safe and nobody camps on their own flag', () => {
    let s = field({ a: [MID, 2], b: [0, 0], c: [MID + 1, 2], d: [12, 8] });
    s = walk(s, 1);
    expect(s.runners.a.x).toBe(MID);
    let u = field({ a: [HOMES[0][0], HOMES[0][1] - 1], b: [0, 0], c: [12, 8], d: [12, 0] });
    u = act(u, 'a', { t: 'dir', d: 'd' }, T)!;
    u = walk(u, 1);
    expect(u.runners.a.y).toBe(HOMES[0][1] - 1);
  });

  it('ends on time or when a team leaves', () => {
    const s = tick(field({}), T + 200_000);
    expect(s.done).toBe(true);
    expect(result(s)!.ranking.length).toBe(1);
    const u = drop(drop(field({}), 'c'), 'd');
    expect(result(u)!.ranking[0]).toEqual(['a', 'b']);
  });
});
