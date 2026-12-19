import { describe, expect, it } from 'vitest';
import { BOARD_BONUS, SIDES, board, reshuffle, scoreOf } from '../src/games/sayiavi/logic';
import { HOLES, addPoints, bestScore, schedule, upAt } from '../src/games/tokmak/logic';
import { SIZES, deal, scoreOf as pairScore } from '../src/games/esinibul/logic';
import { BIRD_X, GAPS, H, LIVES, STEP, crash, gapY, hitsPipe, init, maxPipes, pipeX, step } from '../src/games/kanat/logic';
import { findGame } from '../src/games/registry';
import { maxPlausible } from '../src/core/records';

describe('Sayı Avı', () => {
  it('deals every number once, the same for everyone', () => {
    for (const level of [0, 1, 2]) {
      const b = board(9, 3, level);
      expect(b).toEqual(board(9, 3, level));
      expect([...b].sort((x, y) => x - y)).toEqual(Array.from({ length: SIDES[level] ** 2 }, (_, i) => i + 1));
    }
    expect(board(9, 0)).not.toEqual(board(9, 1));
  });
  it('reshuffles only the numbers still to find', () => {
    const b = board(4, 0, 2);
    const r = reshuffle(b, 10, 4, 1);
    b.forEach((n, i) => n <= 10 && expect(r[i]).toBe(n));
    expect([...r].sort((x, y) => x - y)).toEqual([...b].sort((x, y) => x - y));
  });
  it('counts numbers plus a bonus per board', () => {
    expect(scoreOf(0, 7, 1)).toBe(7);
    expect(scoreOf(2, 3, 0)).toBe(2 * (16 + BOARD_BONUS) + 3);
  });
});

describe('Tokmak', () => {
  it('builds the same speeding schedule for everyone, never two moles in one hole', () => {
    for (const level of [0, 1, 2]) {
      const s = schedule(21, 45_000, level);
      expect(s).toEqual(schedule(21, 45_000, level));
      for (let t = 0; t < 45_000; t += 50) {
        const up = upAt(s, t);
        expect(new Set(up.map((p) => p.hole)).size).toBe(up.length);
        for (const p of up) expect(p.hole).toBeLessThan(HOLES);
      }
      const early = s.filter((p) => p.at < 10_000).length;
      const late = s.filter((p) => p.at > 35_000).length;
      expect(late).toBeGreaterThan(early);
      expect(s.some((p) => p.kind === 'bomb')).toBe(true);
    }
  });
  it('fits the record cap on every seed, and bombs never push below zero', () => {
    const cap = maxPlausible(findGame('tokmak')!, 2);
    for (let seed = 1; seed < 300; seed++) expect(bestScore(schedule(seed, 45_000, 2))).toBeLessThanOrEqual(cap);
    expect(addPoints(1, 'bomb')).toBe(0);
    expect(addPoints(5, 'gold')).toBe(8);
  });
});

describe('Eşini Bul', () => {
  it('deals exactly two of each card, the same for everyone', () => {
    for (const level of [0, 1, 2]) {
      const d = deal(3, 1, level);
      expect(d).toEqual(deal(3, 1, level));
      expect(d).toHaveLength(SIZES[level][0] * SIZES[level][1]);
      const counts = new Map<string, number>();
      for (const c of d) counts.set(c, (counts.get(c) ?? 0) + 1);
      for (const n of counts.values()) expect(n).toBe(2);
    }
  });
  it('scores 2 a pair and a bonus per board', () => {
    expect(pairScore(0, 3, 1)).toBe(6);
    expect(pairScore(1, 0, 0)).toBe(6 * 2 + 5);
  });
});

describe('Kanat Çırp', () => {
  it('waits for the first flap, then falls without flapping', () => {
    let b = init();
    b = step(b, 1, 1, false);
    expect(b.started).toBe(false);
    b = step(b, 1, 1, true);
    expect(b.started).toBe(true);
    expect(b.vy).toBeLessThan(0);
    for (let i = 0; i < 2000 && !b.dead && b.lives === LIVES; i++) b = step(b, 1, 1, false);
    expect(b.lives).toBe(LIVES - 1);
    expect(b.ghost).toBeGreaterThan(0);
  });
  it('keeps gaps inside the screen and hits pipes outside the gap', () => {
    for (let i = 0; i < 200; i++) {
      const c = gapY(5, i, 2);
      expect(c - GAPS[2] / 2).toBeGreaterThan(0);
      expect(c + GAPS[2] / 2).toBeLessThan(H);
    }
    const dist = pipeX(0, 0) - BIRD_X + 2; // pipe 0 under the bird
    expect(hitsPipe(5, 0, gapY(5, 0, 1), dist, 1)).toBe(false);
    expect(hitsPipe(5, 0, 2, dist, 1)).toBe(true);
  });
  it('a perfect pilot passes pipes, and three crashes end the run', () => {
    // Autopilot: flap when below the gap center of the next pipe.
    let b = step(init(), 8, 0, true);
    for (let i = 0; i < 60 / STEP && !b.dead; i++) b = step(b, 8, 0, b.vy > 0 && b.y > gapY(8, b.passed, 0) + 6);
    expect(b.passed).toBeGreaterThan(20);
    expect(b.passed).toBeLessThanOrEqual(maxPipes(60, 0));
    let c = init();
    for (let k = 0; k < LIVES; k++) c = crash(c, 1, 1);
    expect(c.dead).toBe(true);
  });
});
