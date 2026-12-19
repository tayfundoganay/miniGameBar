import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createRng } from '../src/core/rng';
import { KEEP, contentKey, preferFresh, remember, setRecentStore } from '../src/core/recent';
import { COUNT, init, makePlan } from '../src/games/bilgiligi/logic';
import { CATEGORIES, QUESTIONS } from '../src/games/bilgiligi/questions';

function memoryStore() {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), m };
}

describe('recent content memory', () => {
  beforeEach(() => setRecentStore(memoryStore()));
  afterEach(() => setRecentStore(null));

  it('puts unseen items first, then the ones seen longest ago', () => {
    remember('g', ['b']);
    remember('g', ['d', 'a']);
    expect(preferFresh('g', ['a', 'b', 'c', 'd', 'e'], (x) => x)).toEqual(['c', 'e', 'b', 'd', 'a']);
    remember('g', ['b']); // seen again: now the latest
    expect(preferFresh('g', ['a', 'b', 'c'], (x) => x)).toEqual(['c', 'a', 'b']);
  });

  it('keeps games apart and caps its size', () => {
    remember('g', ['a']);
    expect(preferFresh('h', ['a', 'b'], (x) => x)).toEqual(['a', 'b']);
    const store = memoryStore();
    setRecentStore(store);
    remember('g', Array.from({ length: KEEP + 50 }, (_, i) => `x${i}`));
    expect(JSON.parse(store.m.get('mgb.recent.g')!)).toHaveLength(KEEP);
  });

  it('works without storage', () => {
    setRecentStore(null);
    remember('g', ['a']);
    expect(preferFresh('g', ['a', 'b'], (x) => x)).toEqual(['a', 'b']);
    expect(contentKey('a')).not.toBe(contentKey('b'));
  });

  it('bilgi ligi goes many games in a row without repeating a question', () => {
    const atLeast = [25, 40, 10];
    for (let level = 0; level < 3; level++) {
      setRecentStore(memoryStore());
      const seen = new Set<number>();
      let games = 0;
      for (; games < 100; games++) {
        const plan = init(['a', 'b'], createRng(games), level, 1).plan;
        expect(plan).toHaveLength(COUNT[level]);
        if (plan.some((i) => seen.has(i))) break;
        plan.forEach((i) => seen.add(i));
      }
      expect(games).toBeGreaterThanOrEqual(atLeast[level]);
    }
  });

  it('bilgi ligi still spreads categories with memory on', () => {
    remember('bilgiligi', QUESTIONS.filter((q) => q.c === 0).map((q) => q.q));
    const plan = makePlan(1, createRng(3));
    for (let i = 1; i < plan.length; i++) expect(QUESTIONS[plan[i]].c).not.toBe(QUESTIONS[plan[i - 1]].c);
    expect(new Set(QUESTIONS.map((q) => q.c)).size).toBe(CATEGORIES.length);
  });
});
