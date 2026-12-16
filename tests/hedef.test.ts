import { describe, expect, it } from 'vitest';
import { hitPoints, isHit, target } from '../src/games/hedef/logic';

describe('Hedef Avı', () => {
  it('gives everyone the same targets, fully inside the area and shrinking', () => {
    expect(target(5, 3)).toEqual(target(5, 3));
    expect(target(5, 3)).not.toEqual(target(6, 3));
    for (let i = 0; i < 100; i++) {
      const t = target(77, i);
      expect(t.x - t.r).toBeGreaterThan(0);
      expect(t.x + t.r).toBeLessThan(1);
      expect(t.y - t.r).toBeGreaterThan(0);
      expect(t.y + t.r).toBeLessThan(1);
    }
    expect(target(1, 30).r).toBeLessThan(target(1, 0).r);
  });

  it('detects hits by distance in pixels', () => {
    const t = { x: 0.5, y: 0.5, r: 0.1 };
    expect(isHit(t, 0.5, 0.5, 400, 300)).toBe(true);
    expect(isHit(t, 0.5 + 25 / 400, 0.5, 400, 300)).toBe(true);
    expect(isHit(t, 0.5 + 40 / 400, 0.5, 400, 300)).toBe(false);
  });

  it('rewards fast hits', () => {
    expect(hitPoints(300)).toBe(3);
    expect(hitPoints(900)).toBe(2);
    expect(hitPoints(2000)).toBe(1);
  });
});
