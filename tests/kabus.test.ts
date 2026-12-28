import { describe, expect, it } from 'vitest';
import { createRng } from '../src/core/rng';
import { levelFor, NIGHTMARE } from '../src/core/types';
import { weightOf } from '../src/core/scoring';
import { maxPlausible } from '../src/core/records';
import { GAMES, findGame } from '../src/games/registry';
import { runningTarget, target } from '../src/games/hedef/logic';
import { bestScore, schedule } from '../src/games/tokmak/logic';
import { question } from '../src/games/hizhesap/logic';
import { chain, initialProgress, tap } from '../src/games/hafizazinciri/logic';
import { MAX_RINGS, READY_MS, SHRINK_EVERY_MS, SIZE, inRings, init, makeShrinkingMap, rock, tick } from '../src/games/kaos/logic';

const WITH = ['gozkarari', 'hafizazinciri', 'hedef', 'hizhesap', 'kaos', 'tokmak'];

describe('kâbus level', () => {
  it('exists in the chosen games only; elsewhere it means Efsane', () => {
    expect(GAMES.filter((g) => g.levels?.length === 4).map((g) => g.id).sort()).toEqual(WITH);
    expect(levelFor(findGame('hedef')!, 3)).toBe(3);
    expect(levelFor(findGame('kule')!, 3)).toBe(2);
    expect(levelFor(findGame('dortle')!, 3)).toBe(1);
    expect(weightOf(findGame('hedef')!, 3).level).toBeGreaterThan(weightOf(findGame('hedef')!, 2).level);
  });

  it('hedef avı: targets run but never leave the board', () => {
    for (let i = 0; i < 80; i++) {
      const a = runningTarget(4, i, NIGHTMARE, 0);
      const t = target(4, i, NIGHTMARE);
      expect(a.x).toBeCloseTo(t.x);
      expect(a.y).toBeCloseTo(t.y);
      const b = runningTarget(4, i, NIGHTMARE, 400);
      expect(Math.hypot(b.x - a.x, b.y - a.y)).toBeGreaterThan(0.01);
      for (let ms = 0; ms < 9000; ms += 170) {
        const p = runningTarget(4, i, NIGHTMARE, ms);
        for (const v of [p.x, p.y]) {
          expect(v).toBeGreaterThanOrEqual(p.r);
          expect(v).toBeLessThanOrEqual(1 - p.r);
        }
      }
    }
  });

  it('tokmak: more bombs, scores stay believable', () => {
    const bombs = (l: number) => schedule(3, 45_000, l).filter((p) => p.kind === 'bomb').length;
    expect(bombs(3)).toBeGreaterThan(bombs(2));
    for (let s = 1; s < 20; s++) expect(bestScore(schedule(s, 45_000, 3))).toBeLessThanOrEqual(maxPlausible(findGame('tokmak')!, 3));
  });

  it('hız hesap: the hidden number solves the equation', () => {
    for (let i = 0; i < 200; i++) {
      const q = question(11, i, NIGHTMARE);
      const m = q.text.replace('?', String(q.answer)).match(/^(\d+) ([+−×÷]) (\d+) = (\d+)$/)!;
      const [a, b, r] = [Number(m[1]), Number(m[3]), Number(m[4])];
      expect({ '+': a + b, '−': a - b, '×': a * b, '÷': a / b }[m[2]]).toBe(r);
    }
  });

  it('hafıza zinciri: the chain is entered backwards', () => {
    const c = chain(9, 3);
    let p = initialProgress();
    for (const tile of c.slice().reverse()) p = tap(9, p, tile, NIGHTMARE).progress;
    expect(p).toMatchObject({ length: 4, banked: 3, lives: 3 });
    if (c[0] !== c[2]) expect(tap(9, initialProgress(), c[0], NIGHTMARE).outcome).toBe('wrong');
  });

  it('kaos: the arena shrinks and everybody lands on a free cell inside', () => {
    for (let seed = 1; seed < 15; seed++) {
      const map = makeShrinkingMap(createRng(seed));
      expect(rock({ map }, 5, 5)).toBe(false);
      let s = init(['a', 'b', 'c', 'd', 'e', 'f'], createRng(seed), NIGHTMARE, 1000);
      s = { ...s, heroes: { ...s.heroes, a: { ...s.heroes.a, score: 2 } } };
      for (let r = 1; r <= MAX_RINGS; r++) {
        s = tick(s, 1000 + READY_MS + SHRINK_EVERY_MS * r);
        expect(s.ring).toBe(r);
        const at = Object.values(s.heroes);
        expect(new Set(at.map((h) => `${h.x},${h.y}`)).size).toBe(6);
        for (const h of at) expect(inRings(h.x, h.y, r) || rock(s, h.x, h.y)).toBe(false);
        for (const g of s.gems) expect(rock(s, g.x, g.y)).toBe(false);
      }
      expect(s.heroes.a.score).toBeLessThan(2 + 3);
      expect(s.nextShrink).toBe(0);
      expect(s.map.split('').filter((c) => c === '.').length).toBeLessThanOrEqual((SIZE - 2 * MAX_RINGS) ** 2);
    }
    expect(init(['a', 'b'], createRng(1), 2, 1000).nextShrink).toBe(0);
  });
});
