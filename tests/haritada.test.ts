import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRng } from '../src/core/rng';
import * as hr from '../src/games/haritada/logic';
import { ALL, BIG, REST } from '../src/games/haritada/places';
import { OUTLINE } from '../src/games/haritada/shape';
import { idleRound } from './helpers/oda';

const start = (level = 1) => hr.init(['a', 'b', 'c'], createRng(1), level, 1000);
const rings = OUTLINE.map((r) => r.split(' ').map((p) => p.split(',').map(Number)));
const inside = (x: number, y: number) =>
  rings.some((r) => r.reduce((c, [ax, ay], i) => ((([bx, by]) => (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax ? !c : c))(r[(i + 1) % r.length])), false));

describe('Haritada Bul', () => {
  it('has all 81 provinces once and every place on or beside the land', () => {
    expect(BIG.length + REST.length).toBe(81);
    expect(new Set(ALL.map((p) => p[0])).size).toBe(ALL.length);
    for (const [name, lon, lat] of ALL) {
      const near = [0, 0.06, -0.06].some((dx) => [0, 0.06, -0.06].some((dy) => inside(lon + dx, lat + dy)));
      expect(near, name).toBe(true);
    }
  });

  it('measures distances', () => {
    expect(hr.distanceKm([28.98, 41.01], [32.85, 39.93])).toBeGreaterThan(340);
    expect(hr.distanceKm([28.98, 41.01], [32.85, 39.93])).toBeLessThan(360);
    expect(hr.pointsFor(3)).toBe(100);
    expect(hr.pointsFor(120)).toBe(50);
    expect(hr.pointsFor(900)).toBe(0);
  });

  it('waits only a moment for a player without a pin last time', () => {
    let s = start();
    for (const p of ['a', 'b']) s = hr.act(s, p, { t: 'pin', r: 0, at: [30, 39] }, 1)!;
    s = hr.tick(s, s.phaseEnd);
    expect(s).toMatchObject({ phase: 'reveal', asleep: ['c'] });
    const full = s.phaseEnd;
    for (const p of ['a', 'b']) s = hr.act(s, p, { t: 'ready', r: 0 }, full - 7000)!;
    expect(s.phaseEnd).toBe(full - 3000);
  });

  it('scores the round and gives the closest a bonus', () => {
    let s = start();
    const [, lon, lat] = s.plan![0];
    s = hr.act(s, 'a', { t: 'pin', r: 0, at: [lon, lat] }, 1)!;
    s = hr.act(s, 'b', { t: 'pin', r: 0, at: [30, 39] }, 1)!;
    expect(hr.act(s, 'c', { t: 'ready', r: 0 }, 1)).toBeNull();
    expect(hr.act(s, 'c', { t: 'pin', r: 0, at: [NaN, 39] }, 1)).toBeNull();
    expect(hr.act(s, 'c', { t: 'pin', r: 0, at: [10, 39] }, 1)).toBeNull();
    s = hr.act(s, 'a', { t: 'ready', r: 0 }, 1)!;
    expect(hr.act(s, 'a', { t: 'pin', r: 0, at: [30, 39] }, 1)).toBeNull();
    s = hr.tick(s, s.phaseEnd);
    expect(s.phase).toBe('reveal');
    expect(s.scores.a).toBe(115);
    expect(s.scores.c).toBe(0);
    expect(s.last!.closest).toContain('a');
  });

  it('a round nobody plays gives nothing', () => {
    const s = hr.tick(start(), 99_999);
    expect(s.last).toMatchObject({ closest: [], pins: {} });
    expect(s.best).toBeNull();
  });

  it('keeps pins and coming places secret', () => {
    const s = hr.act(start(), 'a', { t: 'pin', r: 0, at: [30, 39] }, 1)!;
    expect(hr.publicView(s)).toMatchObject({ plan: null, pins: null, placed: ['a'] });
    expect(hr.privateView(s, 'a')).toEqual([30, 39]);
    expect(hr.privateView(s, 'b')).toBeNull();
    expect(hr.restore(hr.publicView(s)).plan).toHaveLength(10);
  });
});

describe('Haritada Bul odada', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());
  it('survives the host leaving', () => idleRound('haritada', { secret: (g) => g.plan === null && g.pins === null }), 60_000);
});
