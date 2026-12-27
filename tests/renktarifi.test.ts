import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRng } from '../src/core/rng';
import * as rt from '../src/games/renktarifi/logic';
import { idleRound } from './helpers/oda';

const start = (level = 1, ids = ['a', 'b', 'c']): rt.RenkState => ({ ...rt.init(ids, createRng(1), level, 1000), target: 50 });

describe('Renk Tarifi', () => {
  it('refuses colour names, numbers and long clues', () => {
    for (const bad of ['Mavi', 'yeşilimsi', 'KIRMIZI', 'açık', '7', '', 'mor']) expect(rt.clueProblem(bad, 0), bad).not.toBeNull();
    expect(rt.clueProblem('gece denizi', 0)).not.toBeNull();
    for (const ok of ['limon', 'gece', 'morg', 'Trabzonspor']) expect(rt.clueProblem(ok, 0), ok).toBeNull();
    expect(rt.clueProblem('eski kot pantolon', 1)).toBeNull();
    expect(rt.clueProblem('çok eski kot pantolon', 1)).not.toBeNull();
  });

  it('plays two clues and pays by distance, the teller by the average', () => {
    let s = start();
    const t = rt.teller(s);
    const [x, y] = rt.guessers(s);
    const mark = (p: string, c: number) => (s = rt.act(s, p, { t: 'mark', c, n: rt.askNo(s) }, 1)!);
    const ready = (p: string) => (s = rt.act(s, p, { t: 'ready', n: rt.askNo(s) }, 1)!);
    expect(rt.act(s, x, { t: 'clue', text: 'limon' }, 1)).toBeNull();
    s = rt.act(s, t, { t: 'clue', text: 'limon' }, 1)!;
    expect(rt.act(s, t, { t: 'mark', c: 50, n: rt.askNo(s) }, 1)).toBeNull();
    mark(x, 50);
    expect(rt.publicView(s)).toMatchObject({ target: null, marks: null, marked: [x] });
    expect(rt.privateView(s, y)).toBeNull();
    expect(rt.privateView(s, t)!.target).toBe(50);
    const late = rt.askNo(s);
    ready(x);
    mark(y, 53);
    ready(y);
    expect(s).toMatchObject({ phase: 'clue', stage: 1 });
    s = rt.act(s, t, { t: 'clue', text: 'eski limon' }, 1)!;
    expect(rt.act(s, x, { t: 'mark', c: 1, n: late }, 1)).toBeNull();
    mark(x, 50);
    ready(x);
    mark(y, 51);
    ready(y);
    expect(s.phase).toBe('reveal');
    expect(s.last!.gained).toEqual({ [x]: 10, [y]: 4, [t]: 7 });
  });

  it('a silent teller gets nothing and the marks of the first clue still count', () => {
    const s = rt.tick(start(), 999_999);
    expect(s).toMatchObject({ phase: 'reveal' });
    expect(Object.values(s.scores)).toEqual([0, 0, 0]);
  });

  it('skips tellers who left', () => {
    const s = start(1, ['a', 'b', 'c', 'd']);
    const t = rt.teller(s);
    const n = rt.drop(s, t, 5);
    expect(n.turn).toBe(1);
    expect(n.phase).toBe('clue');
  });
});

describe('Renk Tarifi odada', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());
  it('survives the host leaving and keeps the colour secret', () => idleRound('renktarifi', { level: 1, secret: (g) => g.target === null && g.marks === null }), 60_000);
});
