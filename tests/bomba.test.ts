import { describe, expect, it } from 'vitest';
import { createRng } from '../src/core/rng';
import { SIZE } from '../src/games/kaos/logic';
import { BLAST_MS, NO_RETURN_MS, READY_MS, STEP_MS, act, alive, drop, init, publicView, restore, result, tick, type BombaState } from '../src/games/bomba/logic';

const T = 1_000_000;
const must = (s: BombaState | null) => {
  expect(s).not.toBeNull();
  return s!;
};
function board(pos: Record<string, [number, number]>, carrier: string): BombaState {
  const s = init(Object.keys(pos), createRng(2), 1, T - 10_000, 5);
  const runners = { ...s.runners };
  for (const [p, [x, y]] of Object.entries(pos)) runners[p] = { ...runners[p], x, y };
  return { ...s, map: '.'.repeat(SIZE * SIZE), runners, carrier, goAt: T, litAt: T, stepAt: T + STEP_MS, fuseAt: T + 20_000 };
}

describe('sıcak bomba', () => {
  it('seats ten players apart and hands one of them the bomb', () => {
    const ids = 'abcdefghij'.split('');
    const s = init(ids, createRng(1), 1, T, 9);
    expect(new Set(ids.map((p) => `${s.runners[p].x},${s.runners[p].y}`)).size).toBe(10);
    expect(ids).toContain(s.carrier);
    expect(s.goAt).toBe(T + READY_MS);
    expect(s.fuseAt).toBeGreaterThan(s.goAt);
    expect(publicView(s)).toMatchObject({ fuseAt: 0, seed: 0 });
  });

  it('bumping passes the bomb, and it cannot come straight back', () => {
    let s = board({ a: [3, 3], b: [4, 3], c: [9, 9] }, 'a');
    s = must(act(s, 'a', { t: 'dir', d: 'r' }, T));
    s = tick(s, T + STEP_MS);
    expect(s.carrier).toBe('b');
    expect(s.runners.a.x).toBe(3);
    s = must(act(s, 'b', { t: 'dir', d: 'l' }, T + STEP_MS));
    s = tick(s, T + 2 * STEP_MS);
    expect(s.carrier).toBe('b');
    for (let t = T + 3 * STEP_MS; t <= T + STEP_MS + NO_RETURN_MS + STEP_MS; t += STEP_MS) s = tick(s, t);
    expect(s.carrier).toBe('a');
  });

  it('a runner walking into the carrier takes the bomb', () => {
    let s = board({ a: [3, 3], b: [3, 5], c: [9, 9] }, 'a');
    s = must(act(s, 'b', { t: 'dir', d: 'u' }, T));
    s = tick(s, T + STEP_MS);
    s = tick(s, T + 2 * STEP_MS);
    expect(s.carrier).toBe('b');
  });

  it('the fuse blows up the carrier and lights a new bomb', () => {
    let s = board({ a: [0, 0], b: [10, 10], c: [10, 0] }, 'a');
    s = tick(s, s.fuseAt);
    expect(s.out).toEqual(['a']);
    expect(['b', 'c']).toContain(s.carrier);
    expect(s.goAt).toBe(T + 20_000 + BLAST_MS);
    s = tick(s, s.fuseAt);
    expect(s.done).toBe(true);
    const r = result(s)!;
    expect(r.ranking[2]).toEqual(['a']);
    expect(r.ranking).toHaveLength(3);
  });

  it('a leaving carrier takes the bomb with them; a new host draws a new fuse', () => {
    let s = board({ a: [0, 0], b: [10, 10], c: [10, 0], d: [0, 10] }, 'a');
    s = drop(s, 'a', T);
    expect(alive(s)).toEqual(['b', 'c', 'd']);
    expect(['b', 'c', 'd']).toContain(s.carrier);
    const r = tick(restore(publicView(s), 77), T + 5_000);
    expect(r.fuseAt).toBeGreaterThan(T + 5_000);
  });
});

describe('sıcak bomba güç kartları', () => {
  it('a shield keeps the bomb away', () => {
    let s = board({ a: [3, 3], b: [4, 3], c: [9, 9] }, 'a');
    s = { ...s, runners: { ...s.runners, b: { ...s.runners.b, shieldUntil: T + 5_000 } } };
    s = must(act(s, 'a', { t: 'dir', d: 'r' }, T));
    s = tick(s, T + STEP_MS);
    expect(s.carrier).toBe('a');
  });
});
