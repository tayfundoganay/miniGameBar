import { describe, expect, it } from 'vitest';
import { TRIALS, targets, trialPoints } from '../src/games/icsaat/logic';
import { TASKS, answer, circleError, points, tapError, tasks } from '../src/games/gozkarari/logic';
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
  it('builds the same task list for everyone with two circles', () => {
    expect(tasks(3)).toEqual(tasks(3));
    expect(tasks(3)).toHaveLength(TASKS);
    expect(tasks(3).filter((t) => t.kind === 'circle')).toHaveLength(2);
  });
  it('gives full points for tapping the right spot on every tap task', () => {
    for (let seed = 1; seed < 30; seed++) {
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
