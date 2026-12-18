import { describe, expect, it } from 'vitest';
import { createRng } from '../src/core/rng';
import { SHOCK_COOLDOWN_MS, SIZE, STEP_MS, STUN_MS, WALL_MS, act, drop, init, makeMap, result, rock, tick, type KaosState } from '../src/games/kaos/logic';

const T = 1_000_000;
const must = (s: KaosState | null) => {
  expect(s).not.toBeNull();
  return s!;
};
/** Open board with heroes placed by hand. */
function board(pos: Record<string, [number, number]>, level = 1): KaosState {
  const s0 = init(Object.keys(pos), createRng(3), level, T - 10_000);
  const s = { ...s0, stepAt: T + STEP_MS, startAt: T, endAt: T + 90_000, nextStar: T + 15_000 };
  const heroes = { ...s.heroes };
  for (const [p, [x, y]] of Object.entries(pos)) heroes[p] = { ...heroes[p], x, y };
  return { ...s, map: '.'.repeat(SIZE * SIZE), heroes, gems: [] };
}

describe('kaos meydanı', () => {
  it('maps are symmetric, reachable and keep spawns free', () => {
    for (let seed = 1; seed < 30; seed++) {
      const map = makeMap(createRng(seed));
      const s = { map };
      expect(rock(s, 0, 0)).toBe(false);
      expect(rock(s, 5, 5)).toBe(false);
      for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) expect(rock(s, x, y)).toBe(rock(s, SIZE - 1 - x, SIZE - 1 - y));
    }
  });

  it('starts with gems and players on separate spawns', () => {
    const s = init(['a', 'b', 'c', 'd', 'e'], createRng(1), 1, T);
    const cells = new Set(Object.values(s.heroes).map((h) => `${h.x},${h.y}`));
    expect(cells.size).toBe(5);
    expect(s.gems.length).toBe(8);
    expect(s.endAt).toBe(T + 93_000);
    expect(act(s, s.order[0], { t: "shock" }, T + 100)).toBeNull();
  });

  it('walks every step until blocked and picks up gems', () => {
    let s = board({ a: [0, 0], b: [10, 10] });
    s = { ...s, gems: [{ x: 2, y: 0, v: 1 }] };
    s = must(act(s, 'a', { t: 'dir', d: 'r' }, T));
    s = tick(s, T + STEP_MS);
    expect(s.heroes.a.x).toBe(1);
    s = tick(s, T + 2 * STEP_MS);
    expect(s.heroes.a).toMatchObject({ x: 2, score: 1 });
    // Picked gems are replaced.
    expect(s.gems.length).toBeGreaterThan(0);
    for (let i = 3; i < 15; i++) s = tick(s, T + i * STEP_MS);
    expect(s.heroes.a.x).toBe(10);
    expect(s.heroes.a.dir).toBeNull();
  });

  it('a wall behind you blocks the chaser and then crumbles', () => {
    let s = board({ a: [3, 0], b: [1, 0] });
    s = must(act(s, 'a', { t: 'dir', d: 'r' }, T));
    s = must(act(s, 'a', { t: 'wall' }, T));
    expect(s.walls).toMatchObject([{ x: 2, y: 0, by: 'a' }]);
    // Cooldown.
    expect(act(s, 'a', { t: 'wall' }, T + 100)).toBeNull();
    s = must(act(s, 'b', { t: 'dir', d: 'r' }, T));
    s = tick(s, T + STEP_MS);
    expect(s.heroes.b.x).toBe(1);
    expect(s.heroes.b.dir).toBeNull();
    s = tick(s, T + WALL_MS + 1);
    expect(s.walls).toHaveLength(0);
  });

  it('shock stuns neighbours and makes them drop a gem', () => {
    let s = board({ a: [5, 5], b: [6, 6], c: [8, 5] });
    s = { ...s, heroes: { ...s.heroes, b: { ...s.heroes.b, score: 3, dir: 'r' } } };
    s = must(act(s, 'a', { t: 'shock' }, T));
    expect(s.heroes.b).toMatchObject({ score: 2, dir: null, stunUntil: T + STUN_MS });
    expect(s.heroes.c.stunUntil).toBe(0);
    expect(s.gems).toHaveLength(1);
    expect(Math.max(Math.abs(s.gems[0].x - 6), Math.abs(s.gems[0].y - 6))).toBe(1);
    // Stunned: cannot use abilities, does not move.
    expect(act(s, 'b', { t: 'shock' }, T + 10)).toBeNull();
    s = must(act(s, 'b', { t: 'dir', d: 'd' }, T + 10));
    s = tick(s, T + STEP_MS);
    expect(s.heroes.b.y).toBe(6);
    expect(act(s, 'a', { t: 'shock' }, T + SHOCK_COOLDOWN_MS - 1)).toBeNull();
  });

  it('two heroes walking into the same cell both stay', () => {
    let s = board({ a: [4, 0], b: [6, 0] });
    s = must(act(s, 'a', { t: 'dir', d: 'r' }, T));
    s = must(act(s, 'b', { t: 'dir', d: 'l' }, T));
    s = tick(s, T + STEP_MS);
    expect([s.heroes.a.x, s.heroes.b.x]).toEqual([4, 6]);
  });

  it('ends on time and ranks by gems, with the leaver last', () => {
    let s = board({ a: [0, 0], b: [10, 10], c: [10, 0] });
    s = { ...s, heroes: { ...s.heroes, a: { ...s.heroes.a, score: 4 }, b: { ...s.heroes.b, score: 6 } } };
    s = drop(s, 'c');
    expect(result(s)).toBeNull();
    s = tick(s, s.endAt);
    expect(result(s)).toMatchObject({ ranking: [['b'], ['a'], ['c']], scores: { a: 4, b: 6 } });
  });
});

describe('güç kartları', () => {
  it('appear over time; ters reverses the others, kalkan blocks the shock, hız moves twice', async () => {
    const { POWER_EVERY_MS } = await import('../src/games/kaos/powers');
    let s = board({ a: [0, 0], b: [10, 10], c: [10, 0] });
    s = tick(s, s.nextPower);
    expect(s.powers).toHaveLength(1);
    s = tick(s, s.nextPower + POWER_EVERY_MS);
    expect(s.powers.length).toBeLessThanOrEqual(2);

    // Ters: a picks it up, b's "right" becomes "left".
    s = { ...s, powers: [{ x: 1, y: 0, k: 'ters' }], gems: [] };
    const t0 = s.stepAt;
    s = must(act(s, 'a', { t: 'dir', d: 'r' }, t0 - 10));
    s = tick(s, t0);
    expect(s.heroes.a.x).toBe(1);
    expect(s.heroes.b.confusedUntil).toBeGreaterThan(t0);
    expect(s.heroes.a.confusedUntil).toBe(0);
    s = must(act(s, 'b', { t: 'dir', d: 'r' }, t0 + 1));
    expect(s.heroes.b.dir).toBe('l');

    // Kalkan: shock does nothing.
    s = { ...s, heroes: { ...s.heroes, c: { ...s.heroes.c, x: 2, y: 0, shieldUntil: t0 + 10_000 } } };
    s = must(act(s, 'a', { t: 'dir', d: null }, t0 + 2));
    s = must(act(s, 'a', { t: 'shock' }, t0 + 3));
    expect(s.heroes.c.stunUntil).toBe(0);

    // Hız: two cells per step.
    s = { ...s, heroes: { ...s.heroes, c: { ...s.heroes.c, x: 5, y: 9, dir: 'l', speedUntil: t0 + 10_000 } }, walls: [] };
    const x0 = s.heroes.c.x;
    s = tick(s, s.stepAt);
    expect(s.heroes.c.x).toBe(x0 - 2);
  });
});
