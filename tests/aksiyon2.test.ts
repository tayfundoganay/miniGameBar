import { describe, expect, it } from 'vitest';
import { createRng } from '../src/core/rng';
import * as mk from '../src/games/miknatis/logic';
import * as gc from '../src/games/gecmis/logic';
import * as kl from '../src/games/karanlik/logic';

const rng = () => createRng(5);

describe('Mıknatıs Arenası', () => {
  const magnet = (x: number, y: number, pole: 0 | 1): mk.Magnet => ({ x, y, pole, dir: null, flipReady: 0, outUntil: 0, kos: 0, falls: 0, lastPush: null });
  it('same poles push apart, opposite poles pull together and stick', () => {
    const same = mk.forces({ a: magnet(5, 5, 0), b: magnet(6, 5, 0) }, ['a', 'b']);
    expect(same.get('a')).toMatchObject({ dx: -1, dy: 0, by: 'b' });
    expect(same.get('b')).toMatchObject({ dx: 1, dy: 0, by: 'a' });
    const pull = mk.forces({ a: magnet(5, 5, 0), b: magnet(7, 5, 1) }, ['a', 'b']);
    expect(pull.get('a')).toMatchObject({ dx: 1 });
    expect(mk.forces({ a: magnet(5, 5, 0), b: magnet(6, 5, 1) }, ['a', 'b']).size).toBe(0);
    expect(mk.forces({ a: magnet(1, 1, 0), b: magnet(9, 9, 0) }, ['a', 'b']).size).toBe(0);
  });
  it('pushing someone into the water scores a knock-out', () => {
    let s = mk.init(['a', 'b'], rng(), 0, 1);
    // b stands on the shore, a right next to it with the same pole.
    s = { ...s, heroes: { a: { ...s.heroes.a, x: 1, y: 5, pole: 0 }, b: { ...s.heroes.b, x: 0, y: 5, pole: 0 } } };
    let guard = 0;
    while (!s.heroes.b.outUntil && guard++ < 20) s = mk.tick(s, s.stepAt);
    expect(s.heroes.b.falls).toBe(1);
    expect(s.heroes.a.kos).toBe(1);
    expect(mk.points(s.heroes.a)).toBe(mk.KO_POINTS);
  });
  it('flips only after the cooldown and ends on time', () => {
    let s = mk.init(['a', 'b'], rng(), 1, 1);
    s = mk.tick(s, s.startAt);
    const f = mk.act(s, 'a', { t: 'flip' }, s.startAt)!;
    expect(f.heroes.a.pole).not.toBe(s.heroes.a.pole);
    expect(mk.act(f, 'a', { t: 'flip' }, s.startAt + 10)).toBeNull();
    const end = mk.tick(s, s.endAt);
    expect(end.done).toBe(true);
    expect(mk.result(end)!.ranking.flat().sort()).toEqual(['a', 'b']);
  });
});

describe('Geçmişin Peşinde', () => {
  it('ghosts walk the old path and knock coins out', () => {
    let s = gc.init(['a', 'b'], rng(), 0, 1);
    s = { ...s, rocks: [], coins: [] };
    s = gc.tick(s, s.startAt);
    s = gc.act(s, 'a', { t: 'dir', d: 'r' })!;
    s = { ...s, heroes: { ...s.heroes, a: { ...s.heroes.a, x: 0, y: 6, coins: 5, trail: [0, 6] } } };
    // Walk right for a while, then turn back into the ghost.
    for (let i = 0; i < 8; i++) s = gc.tick(s, s.stepAt);
    expect(gc.ghosts(s, 'a')).toEqual([]);
    s = gc.act(s, 'a', { t: 'dir', d: 'l' })!;
    let guard = 0;
    while (s.heroes.a.coins === 5 && guard++ < 60) s = gc.tick(s, s.stepAt);
    expect(s.heroes.a.coins).toBe(5 - gc.LOSS);
    expect(s.coins.length).toBeGreaterThanOrEqual(gc.LOSS);
  });
});

describe('Karanlık Labirent', () => {
  it('builds a maze where spawns are open floor', () => {
    const m = kl.makeMaze(createRng(9));
    expect(m).toHaveLength(kl.SIZE * kl.SIZE);
    expect(m[1 * kl.SIZE + 1]).toBe('.');
    expect(m[0]).toBe('#');
  });
  it('the torch drains the battery and turns itself off', () => {
    let s = kl.init(['a', 'b'], rng(), 1, 1);
    s = kl.tick(s, s.startAt);
    s = kl.act(s, 'a', { t: 'light', on: true }, s.startAt)!;
    expect(kl.sight(s, s.heroes.a)).toBe(kl.LEVELS[1].lit);
    for (let i = 0; i < kl.BATTERY; i++) s = kl.tick(s, s.stepAt);
    expect(s.heroes.a.lit).toBe(false);
    expect(s.heroes.a.battery).toBe(0);
    expect(kl.act(s, 'a', { t: 'light', on: true }, s.stepAt)).toBeNull();
  });
  it('walking into someone snatches a gem', () => {
    let s = kl.init(['a', 'b'], rng(), 0, 1);
    s = kl.tick(s, s.startAt);
    s = { ...s, maze: '.'.repeat(kl.SIZE * kl.SIZE), gems: [] };
    s = { ...s, heroes: { a: { ...s.heroes.a, x: 3, y: 3, dir: 'r' }, b: { ...s.heroes.b, x: 4, y: 3, gems: 2 } } };
    s = kl.tick(s, s.stepAt);
    expect(s.heroes.a.gems).toBe(1);
    expect(s.heroes.b.gems).toBe(1);
    expect(s.heroes.b.stunUntil).toBeGreaterThan(0);
  });
});
