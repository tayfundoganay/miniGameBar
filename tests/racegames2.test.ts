import { describe, expect, it } from 'vitest';
import { TRIALS, targets, trialPoints } from '../src/games/icsaat/logic';
import { TAP_KINDS, TASKS, answer, circleError, points, straightError, tapError, tasks } from '../src/games/gozkarari/logic';
import { PATTERNS, attemptPoints, patterns } from '../src/games/ritim/logic';

describe('İç Saat', () => {
  it('gives everyone the same targets within the level range', () => {
    expect(targets(5, 1)).toEqual(targets(5, 1));
    expect(targets(5, 0)).toHaveLength(TRIALS);
    for (const t of targets(77, 2)) {
      expect(t).toBeGreaterThanOrEqual(5000);
      expect(t).toBeLessThanOrEqual(12000);
    }
  });
  it('pays 100 for exact and nothing beyond the window', () => {
    expect(trialPoints(5000, 5000)).toBe(100);
    expect(trialPoints(5000, 5450, 1)).toBe(50);
    expect(trialPoints(5000, 3000)).toBe(0);
    expect(trialPoints(5000, 5600, 0)).toBeGreaterThan(trialPoints(5000, 5600, 2));
  });
});

describe('Göz Kararı', () => {
  it('builds the same varied task list for everyone: one line, one circle, different tap tasks', () => {
    expect(tasks(3)).toEqual(tasks(3));
    expect(tasks(3)).toHaveLength(TASKS);
    for (let seed = 1; seed < 40; seed++) {
      const list = tasks(seed);
      expect(list.filter((t) => t.kind === 'circle')).toHaveLength(1);
      expect(list.filter((t) => t.kind === 'straight')).toHaveLength(1);
      const taps = list.filter((t) => t.kind !== 'circle' && t.kind !== 'straight').map((t) => t.kind);
      expect(new Set(taps).size).toBe(taps.length);
    }
    // Different seeds give different mixes, and every kind shows up.
    expect(tasks(1).map((t) => t.kind)).not.toEqual(tasks(2).map((t) => t.kind));
    const seen = new Set(Array.from({ length: 30 }, (_, i) => tasks(i).map((t) => t.kind)).flat());
    for (const k of TAP_KINDS) expect(seen.has(k), k).toBe(true);
    // Longer games (team mode) still work.
    expect(tasks(5, 12)).toHaveLength(12);
  });
  it('gives full points for tapping the right spot on every tap task', () => {
    for (let seed = 1; seed < 200; seed++) {
      for (const t of tasks(seed)) {
        const a = answer(t);
        if (!a) continue;
        expect(points(t.kind, tapError(t, a)), t.kind).toBe(100);
        expect(a.x).toBeGreaterThanOrEqual(0);
        expect(a.x).toBeLessThanOrEqual(100);
        expect(a.y).toBeGreaterThanOrEqual(0);
        expect(a.y).toBeLessThanOrEqual(75);
      }
    }
  });
  it('scores a round circle high, an ellipse lower and a scribble zero', () => {
    const ring = (rx: number, ry: number, turn = 1) =>
      Array.from({ length: 60 }, (_, i) => {
        const a = (i / 60) * Math.PI * 2 * turn;
        return { x: 50 + Math.cos(a) * rx, y: 37 + Math.sin(a) * ry };
      });
    expect(points('circle', circleError(ring(20, 20)))).toBeGreaterThan(90);
    const oval = points('circle', circleError(ring(25, 14)));
    expect(oval).toBeLessThan(60);
    expect(points('circle', circleError(ring(20, 20, 0.5)))).toBe(0);
    expect(points('circle', circleError([{ x: 1, y: 1 }]))).toBe(0);
  });
  it('scores a straight line high, a wobbly one lower and one that misses the dots zero', () => {
    const a = { x: 20, y: 30 };
    const b = { x: 80, y: 50 };
    const line = (wobble: number, from = a, to = b) =>
      Array.from({ length: 40 }, (_, i) => {
        const t = i / 39;
        return { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t + Math.sin(t * Math.PI) * wobble };
      });
    expect(points('straight', straightError(line(0), a, b))).toBe(100);
    expect(points('straight', straightError(line(0, b, a), a, b))).toBe(100);
    const bent = points('straight', straightError(line(6), a, b));
    expect(bent).toBeLessThan(80);
    expect(bent).toBeGreaterThan(0);
    expect(points('straight', straightError(line(0, a, { x: 50, y: 40 }), a, b))).toBe(0);
  });
  it('knows the new tasks: square corner, mirror image and centroid', () => {
    expect(answer({ kind: 'square', a: { x: 10, y: 60 }, b: { x: 30, y: 60 } })).toEqual({ x: 30, y: 40 });
    const m = answer({ kind: 'mirror', p: { x: 40, y: 30 }, m: { x: 50, y: 30 }, ang: 90 })!;
    expect(m.x).toBeCloseTo(60);
    expect(m.y).toBeCloseTo(30);
    expect(answer({ kind: 'centroid', p: [{ x: 0, y: 0 }, { x: 30, y: 0 }, { x: 0, y: 30 }] })).toEqual({ x: 10, y: 10 });
    const sq = { kind: 'square' as const, a: { x: 10, y: 60 }, b: { x: 30, y: 60 } };
    expect(points('square', tapError(sq, { x: 30, y: 45 }))).toBeLessThan(points('square', tapError(sq, { x: 30, y: 41 })));
  });
});

describe('Ritim Taklidi', () => {
  it('makes uneven patterns that grow', () => {
    const p = patterns(9, 1);
    expect(p).toHaveLength(PATTERNS);
    expect(p.at(-1)!.length).toBeGreaterThanOrEqual(p[0].length);
    for (const g of p) expect(new Set(g).size).toBeGreaterThan(1);
  });
  it('scores only the gaps, wherever you start', () => {
    const gaps = [500, 1000, 500];
    expect(attemptPoints(gaps, [10_000, 10_500, 11_500, 12_000])).toBe(100);
    expect(attemptPoints(gaps, [0, 500])).toBeLessThan(40);
    expect(attemptPoints(gaps, [0, 1000, 1500, 2500])).toBeLessThan(attemptPoints(gaps, [0, 550, 1500, 2000]));
    expect(attemptPoints(gaps, [])).toBe(0);
  });
});
