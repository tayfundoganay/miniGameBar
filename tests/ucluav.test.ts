import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRng } from '../src/core/rng';
import * as uc from '../src/games/ucluav/logic';
import { idleRound } from './helpers/oda';

const play = (level = 1) => {
  const s = uc.init(['a', 'b'], createRng(1), level, 1000);
  return uc.tick(s, s.phaseEnd);
};
const T0 = 1000 + uc.READY_MS;
const wrongOf = (s: uc.UcluState) => {
  for (const x of s.board) for (const y of s.board) for (const z of s.board) if (new Set([x, y, z]).size === 3 && !uc.isTrio(x, y, z)) return [x, y, z];
  throw new Error('no wrong trio');
};

describe('Üçlü Av', () => {
  it('knows a trio: every trait the same or all different', () => {
    expect(uc.isTrio(0, 1, 2)).toBe(true);
    expect(uc.isTrio(0, 40, 80)).toBe(true);
    expect(uc.isTrio(0, 1, 3)).toBe(false);
    expect(uc.isTrio(0, 0, 0)).toBe(false);
    // Any two cards have exactly one partner.
    for (const [a, b] of [[0, 1], [5, 77], [30, 31]]) expect(Array.from({ length: 81 }, (_, c) => c).filter((c) => uc.isTrio(a, b, c))).toHaveLength(1);
  });

  it('the table always holds a trio and never the same card twice', () => {
    for (const level of [0, 1, 2]) {
      let s = play(level);
      let now = T0;
      for (let i = 0; i < 60; i++) {
        expect(new Set(s.board).size).toBe(uc.LEVELS[level].size);
        const trio = uc.findTrio(s.board)!;
        expect(trio).not.toBeNull();
        if (level === 0) expect(Math.max(...s.board)).toBeLessThan(27);
        s = uc.act(s, 'a', { t: 'claim', cards: trio }, now)!;
        expect(s.phase).toBe('flash');
        now = s.phaseEnd;
        s = uc.tick(s, now);
        for (const c of trio) expect(s.board).not.toContain(c);
      }
      expect(s.scores.a).toBe(180);
    }
  });

  it('a wrong trio costs a point and a pause, a taken one nothing', () => {
    let s = play();
    const trio = uc.findTrio(s.board)!;
    s = uc.act({ ...s, scores: { a: 3, b: 0 } }, 'a', { t: 'claim', cards: wrongOf(s) }, T0)!;
    expect(s).toMatchObject({ phase: 'play', scores: { a: 2 } });
    expect(uc.act(s, 'a', { t: 'claim', cards: trio }, T0 + 1000)).toBeNull();
    s = uc.act(s, 'b', { t: 'claim', cards: trio }, T0 + 1000)!;
    expect(s.scores.b).toBe(3);
    s = uc.tick(s, s.phaseEnd);
    expect(uc.act(s, 'a', { t: 'claim', cards: trio }, T0 + 60_000)).toBeNull();
    expect(uc.act(s, 'a', { t: 'claim', cards: [trio[0], trio[0], trio[0]] }, T0 + 60_000)).toBeNull();
  });

  it('gives hints after a while, not at Efsane, and ends on time', () => {
    let s = uc.tick(play(), T0 + uc.HINT_MS[0]);
    expect(s.hint).toHaveLength(1);
    s = uc.tick(s, T0 + uc.HINT_MS[1]);
    expect(s.hint).toHaveLength(2);
    expect(uc.tick(play(2), T0 + 60_000).hint).toHaveLength(0);
    expect(uc.act(s, 'a', { t: 'claim', cards: uc.findTrio(s.board)! }, s.endAt)).toBeNull();
    expect(uc.tick(s, s.endAt).phase).toBe('over');
  });
});

describe('Üçlü Av odada', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());
  it('survives the host leaving', () => idleRound('ucluav'), 60_000);
});
