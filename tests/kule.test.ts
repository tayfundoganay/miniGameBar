import { describe, expect, it } from 'vitest';
import { AREA, PERFECT, START_W, drop, points, regrow, slidePos } from '../src/games/kule/logic';

describe('Kule', () => {
  it('slides between the walls and back', () => {
    expect(slidePos(0, 40, 60, true)).toBe(0);
    expect(slidePos(1, 40, 60, true)).toBeCloseTo(60);
    expect(slidePos(1.5, 40, 60, true)).toBeCloseTo(30); // bounced
    expect(slidePos(0, 40, 60, false)).toBe(AREA - 40);
    for (let t = 0; t < 10; t += 0.37) {
      const p = slidePos(t, 30, 77, true);
      expect(p).toBeGreaterThanOrEqual(0);
      expect(p).toBeLessThanOrEqual(AREA - 30);
    }
  });

  it('keeps only the overlap, snaps near-perfect drops and detects misses', () => {
    const below = { x: 20, w: 40 };
    expect(drop(below, { x: 30, w: 40 })).toEqual({ block: { x: 30, w: 30 }, perfect: false });
    expect(drop(below, { x: 10, w: 40 })).toEqual({ block: { x: 20, w: 30 }, perfect: false });
    expect(drop(below, { x: 20 + PERFECT / 2, w: 40 })).toEqual({ block: below, perfect: true });
    expect(drop(below, { x: 61, w: 40 })).toBeNull();
  });

  it('rewards perfect combos and regrows a narrowed block', () => {
    expect(points(false, 3)).toBe(1);
    expect(points(true, 0)).toBe(1);
    expect(points(true, 2)).toBe(3);
    expect(points(true, 99)).toBe(5);
    const b = regrow({ x: 40, w: 20 }, 3);
    expect(b.w).toBe(23);
    expect(regrow({ x: 0, w: START_W }, 5).w).toBe(START_W);
    expect(regrow({ x: 0, w: 10 }, 1).w).toBe(10);
  });
});
