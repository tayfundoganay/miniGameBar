import { describe, expect, it } from 'vitest';
import { COLORS, INK_ONLY_CARDS, answer, answerOf, card, optionCount, pointsFor } from '../src/games/renktuzagi/logic';

describe('Renk Tuzağı', () => {
  it('gives every player the same cards for the same seed', () => {
    const a = Array.from({ length: 60 }, (_, i) => card(77, i));
    const b = Array.from({ length: 60 }, (_, i) => card(77, i));
    expect(a).toEqual(b);
    const differs = Array.from({ length: 10 }, (_, i) => card(1, i)).some((c, i) => JSON.stringify(c) !== JSON.stringify(card(2, i)));
    expect(differs).toBe(true);
  });

  it('always offers the right answer among distinct, valid options', () => {
    for (let seed = 0; seed < 200; seed++) {
      for (let i = 0; i < 60; i++) {
        const c = card(seed, i);
        expect(c.options).toHaveLength(optionCount(i));
        expect(new Set(c.options).size).toBe(c.options.length);
        for (const o of c.options) expect(COLORS[o]).toBeDefined();
        expect(c.options).toContain(c.ink);
        expect(c.options).toContain(c.word);
        expect(c.options).toContain(answerOf(c));
      }
    }
  });

  it('mostly sets a trap and only switches rules after the warm-up', () => {
    let congruent = 0;
    let wordRules = 0;
    let total = 0;
    for (let seed = 0; seed < 100; seed++) {
      for (let i = 0; i < 40; i++) {
        const c = card(seed, i);
        total++;
        if (c.word === c.ink) congruent++;
        if (i < 4) expect(c.word).not.toBe(c.ink);
        if (i < INK_ONLY_CARDS) expect(c.rule).toBe('ink');
        else if (c.rule === 'word') wordRules++;
      }
    }
    expect(congruent / total).toBeLessThan(0.2);
    expect(wordRules).toBeGreaterThan(0);
  });

  it('answers by ink or by word depending on the rule', () => {
    expect(answerOf({ word: 0, ink: 1, rule: 'ink', options: [0, 1, 2, 3] })).toBe(1);
    expect(answerOf({ word: 0, ink: 1, rule: 'word', options: [0, 1, 2, 3] })).toBe(0);
  });

  it('rewards streaks and punishes mistakes without going negative', () => {
    expect(pointsFor(0)).toBe(1);
    expect(pointsFor(3)).toBe(1);
    expect(pointsFor(4)).toBe(2);
    expect(pointsFor(9)).toBe(3);
    expect(pointsFor(100)).toBe(4);
    let t = { score: 0, streak: 0 };
    for (let i = 0; i < 5; i++) t = answer(t, true);
    expect(t).toEqual({ score: 6, streak: 5 });
    t = answer(t, false);
    expect(t).toEqual({ score: 5, streak: 0 });
    expect(answer({ score: 0, streak: 3 }, false)).toEqual({ score: 0, streak: 0 });
  });
});
