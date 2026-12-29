import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRng } from '../src/core/rng';
import { walk } from '../src/games/arena/walk';
import * as k from '../src/games/kalabalik/logic';
import { idleRound } from './helpers/oda';

const ids = ['a', 'b', 'c', 'd'];
const start = (level = 1) => {
  const s = k.init(ids, createRng(3), level, 1000, 77);
  return k.tick(s, s.startAt);
};
const steps = (s: k.KalabalikState, n: number) => {
  for (let i = 0; i < n; i++) s = k.tick(s, s.stepAt);
  return s;
};
const body = (s: k.KalabalikState, p: string) => s.secret!.owner[p];
/** Puts characters somewhere by hand. */
const put = (s: k.KalabalikState, at: Record<number, number>) => ({ ...s, pos: s.pos.map((c, i) => at[i] ?? c) });

describe('walk', () => {
  it('goes around obstacles and gives up when there is no way', () => {
    const wall = new Set([1, 4]);
    expect(walk(3, 3, (c) => !wall.has(c), 0, (c) => c === 2)).toEqual([0, 3, 6, 7, 8, 5, 2]);
    expect(walk(3, 3, (c) => !new Set([1, 4, 7]).has(c), 0, (c) => c === 2)).toBeNull();
  });
});

describe('Kalabalıkta Saklan', () => {
  it('starts everybody on a free cell with a character of their own', () => {
    for (let l = 0; l < 3; l++) {
      const s = start(l);
      expect(s.pos).toHaveLength(k.LEVELS[l].extras + 4);
      expect(new Set(s.pos).size).toBe(s.pos.length);
      expect(s.pos.every((c) => k.isOpen(s, c))).toBe(true);
      expect(new Set(ids.map((p) => body(s, p))).size).toBe(4);
    }
  });

  it('keeps who is who out of the shared state', () => {
    const s = start();
    expect(k.publicView(s).secret).toBeNull();
    expect(k.publicView(s).reveal).toBeNull();
    expect(k.privateView(s, 'a')).toEqual({ c: body(s, 'a'), tasks: s.secret!.tasks.a, busy: null });
    expect(k.privateView(s, 'izleyici')).toBeNull();
  });

  it('extras wander one cell at a time and never walk through places', () => {
    let s = start();
    const visited = new Set<number>();
    for (let i = 0; i < 120; i++) {
      const before = s.pos;
      s = steps(s, 1);
      s.pos.forEach((c, j) => {
        expect(Math.abs((c % k.W) - (before[j] % k.W)) + Math.abs(Math.floor(c / k.W) - Math.floor(before[j] / k.W))).toBeLessThanOrEqual(1);
        expect(k.isOpen(s, c)).toBe(true);
        visited.add(c);
      });
    }
    expect(visited.size).toBeGreaterThan(60);
    // Players only move when they ask to.
    expect(s.pos[body(s, 'a')]).toBe(start().pos[body(s, 'a')]);
  });

  it('standing beside a place on the list pays, and a new errand comes', () => {
    let s = start();
    const task = s.secret!.tasks.a[0];
    s = k.act(s, 'a', { t: 'go', cell: s.places[task] }, s.startAt)!;
    let guard = 0;
    while (s.scores.a === 0 && guard++ < 60) s = steps(s, 1);
    expect(s.scores.a).toBe(k.TASK_POINTS);
    expect(s.secret!.tasks.a).toHaveLength(k.TASKS);
    expect(new Set(s.secret!.tasks.a).size).toBe(k.TASKS);
    expect(s.news.at(-1)).toMatchObject({ kind: 'gorev', place: task });
    expect(s.news.at(-1)).not.toHaveProperty('by');
  });

  it('a right grab pays and gives both a new body', () => {
    let s = start();
    const [a, b] = [body(s, 'a'), body(s, 'b')];
    s = put({ ...s, scores: { ...s.scores, b: 5 } }, { [a]: 3 * k.W + 5, [b]: 3 * k.W + 6 });
    const t = k.act(s, 'a', { t: 'catch', c: b }, s.startAt)!;
    expect(t.scores).toMatchObject({ a: k.CATCH_POINTS, b: 5 - k.CAUGHT_LOSS });
    expect(body(t, 'a')).not.toBe(a);
    expect(body(t, 'b')).not.toBe(b);
    expect(new Set(ids.map((p) => body(t, p))).size).toBe(4);
    expect(k.act(t, 'a', { t: 'catch', c: 0 }, s.startAt + 100)).toBeNull();
  });

  it('a wrong grab costs a point and shows who did it', () => {
    let s = start();
    const a = body(s, 'a');
    const extra = s.pos.findIndex((_, i) => !Object.values(s.secret!.owner).includes(i));
    s = put({ ...s, scores: { ...s.scores, a: 4 } }, { [a]: 3 * k.W + 5, [extra]: 3 * k.W + 6 });
    const t = k.act(s, 'a', { t: 'catch', c: extra }, s.startAt)!;
    expect(t.scores.a).toBe(4 - k.WRONG_LOSS);
    expect(t.news.at(-1)).toMatchObject({ kind: 'yanlis', by: 'a', c: a });
    expect(body(t, 'a')).toBe(a);
    // Too far away, yourself, or nonsense: nothing happens.
    const far = put(s, { [extra]: 10 * k.W + 10 });
    expect(k.act(far, 'a', { t: 'catch', c: extra }, s.startAt)).toBeNull();
    expect(k.act(s, 'a', { t: 'catch', c: a }, s.startAt)).toBeNull();
    expect(k.act(s, 'a', { t: 'catch', c: 999 }, s.startAt)).toBeNull();
    expect(k.act(s, 'a', { t: 'go', cell: -4 }, s.startAt)).toBeNull();
  });

  it('a new host deals new bodies, a leaver becomes an extra, and the end reveals everyone', () => {
    const s = start();
    const r = k.restore(k.publicView(s));
    expect(Object.keys(r.secret!.owner).sort()).toEqual(ids);
    expect(r.scores).toEqual(s.scores);
    const d = k.drop(s, 'c');
    expect(d.pos).toHaveLength(s.pos.length);
    expect(d.secret!.owner).not.toHaveProperty('c');
    const e = k.tick(d, d.endAt);
    expect(e.reveal).toEqual(d.secret!.owner);
    expect(k.result(e)!.ranking.at(-1)).toEqual(['c']);
  });

  describe('in a room', () => {
    beforeEach(() => void vi.useFakeTimers());
    afterEach(() => void vi.useRealTimers());
    it('finishes with only timers, survives the host leaving and keeps secrets', () => idleRound('kalabalik', { secret: (g) => g.secret === null }), 60_000);
  });
});
