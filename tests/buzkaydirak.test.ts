import { describe, expect, it } from 'vitest';
import { DIRS, LEVELS, distances, puzzle, slide, solvePoints } from '../src/games/buzkaydirak/logic';

describe('Buz Kaydırak', () => {
  it('slides until a rock or the edge', () => {
    const p = { size: 4, rocks: Array(16).fill(false) };
    p.rocks[2] = true;
    expect(slide(p, 0, DIRS[3])).toBe(1); // right, stops before the rock
    expect(slide(p, 0, DIRS[1])).toBe(12); // down to the edge
    expect(slide(p, 0, DIRS[0])).toBe(0); // already at the edge
  });

  it('makes the same solvable puzzle for the same seed, within the level range', () => {
    for (let level = 0; level < 3; level++) {
      for (let n = 0; n < 15; n++) {
        const p = puzzle(1234, level, n);
        expect(puzzle(1234, level, n)).toEqual(p);
        expect(p.rocks[p.start]).toBe(false);
        expect(p.rocks[p.goal]).toBe(false);
        expect(distances(p, p.start).get(p.goal)).toBe(p.par);
        expect(p.par).toBeGreaterThanOrEqual(LEVELS[level].min);
        expect(p.par).toBeLessThanOrEqual(LEVELS[level].max);
      }
    }
    expect(puzzle(1, 1, 0)).not.toEqual(puzzle(2, 1, 0));
  });

  it('scores fewer moves higher', () => {
    expect(solvePoints(5, 5)).toBe(3);
    expect(solvePoints(5, 7)).toBe(2);
    expect(solvePoints(5, 8)).toBe(1);
  });
});
