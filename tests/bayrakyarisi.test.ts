import { describe, expect, it } from 'vitest';
import { createRng } from '../src/core/rng';
import { GRACE_MS, INTRO_MS, LEGS, LEG_GAMES, RESULT_MS, act, drop, initTeams, result, tick } from '../src/games/bayrakyarisi/logic';
import { findGame } from '../src/games/registry';

const T = 1_000_000;

describe('takım bayrak yarışı', () => {
  it('uses real race games and rotates runners', () => {
    for (const g of LEG_GAMES) expect(findGame(g.id)?.kind).toBe('race');
    const s = initTeams([['a', 'b'], ['c', 'd']], createRng(1), 1, T);
    expect(s.legs.length).toBe(LEGS[1]);
    expect(s.legs.map((l) => l.runners)).toEqual([
      ['a', 'c'],
      ['b', 'd'],
      ['a', 'c'],
      ['b', 'd'],
    ]);
  });

  it('the better score wins the leg; only runners may report', () => {
    let s = initTeams([['a', 'b'], ['c', 'd']], createRng(1), 0, T);
    s = tick(s, T + INTRO_MS);
    expect(s.phase).toBe('run');
    expect(act(s, 'b', { t: 'score', leg: 0, score: 5, done: true }, T)).toBeNull();
    s = act(s, 'a', { t: 'score', leg: 0, score: 7, done: false }, T)!;
    s = act(s, 'a', { t: 'score', leg: 0, score: 9, done: true }, T)!;
    s = act(s, 'c', { t: 'score', leg: 0, score: 4, done: true }, T)!;
    expect(s.phase).toBe('result');
    expect(s.won).toEqual([1, 0]);
    let t = T + INTRO_MS;
    while (s.phase !== 'over') s = tick(s, (t += RESULT_MS + INTRO_MS + 60_000 + GRACE_MS));
    const r = result(s)!;
    expect(r.ranking[0]).toEqual(['a', 'b']);
  });

  it('a runner leaving mid-leg keeps their score; a team leaving loses', () => {
    let s = initTeams([['a', 'b'], ['c', 'd']], createRng(1), 0, T);
    s = tick(s, T + INTRO_MS);
    s = act(s, 'a', { t: 'score', leg: 0, score: 3, done: false }, T)!;
    s = drop(s, 'a', T);
    expect(s.legs[0].done[0]).toBe(true);
    expect(s.legs[1].runners[0]).toBe('b');
    s = drop(s, 'b', T);
    expect(s.phase).toBe('over');
    expect(result(s)!.ranking[0]).toEqual(['c', 'd']);
  });
});
