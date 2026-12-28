import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRng } from '../src/core/rng';
import * as sm from '../src/games/sifremasasi/logic';
import { WORDS } from '../src/games/sifremasasi/words';
import { idleRound } from './helpers/oda';

const T = [['a', 'b', 'c'], ['x', 'y', 'z']];
const start = (level = 1): sm.MasaState => {
  const s = sm.initTeams(T, createRng(4), level, 1000);
  const words = s.words.map((_, i) => `kelime${'abcdefghijklmnopqrstuvwxyz'[i]}`);
  // Team 0 starts, a and x are captains, words 0-8 are red, 9-16 blue, the bomb is last.
  return { ...s, words, captains: ['a', 'x'], turn: 0, goal: [9, 8], left: [9, 8], key: [...Array(9).fill(0), ...Array(8).fill(1), ...Array(7).fill(2), 3] as sm.Kind[] };
};
const act = (s: sm.MasaState, p: string, a: any) => sm.act(s, p, { ...a, s: s.step }, 1)!;
const both = (s: sm.MasaState, i: number, p = ['b', 'c']) => p.reduce((t, x) => act(t, x, { t: 'point', i }), s);

describe('Şifre Masası', () => {
  it('has different words and a fair key', () => {
    expect(new Set(WORDS).size).toBe(WORDS.length);
    expect(WORDS.length).toBeGreaterThan(250);
    for (const level of [0, 1, 2]) {
      const s = sm.initTeams(T, createRng(4), level, 1000);
      const { size, first, bombs } = sm.LEVELS[level];
      expect(new Set(s.words).size).toBe(size);
      const n = (k: number) => s.key!.filter((x) => x === k).length;
      expect([n(0), n(1)].sort()).toEqual([first - 1, first]);
      expect(n(s.turn)).toBe(first);
      expect([n(0), n(1)]).toEqual(s.left);
      expect(n(3)).toBe(bombs);
    }
  });

  it('refuses clues that give a word away', () => {
    expect(sm.clueProblem('Balıkçı', ['balık'])).not.toBeNull();
    expect(sm.clueProblem('kale', ['kalem'])).not.toBeNull();
    expect(sm.clueProblem('iki kelime', [])).not.toBeNull();
    expect(sm.clueProblem('saray', ['ay'])).toBeNull();
    expect(sm.clueProblem('uydu', ['ay', 'deniz'])).toBeNull();
  });

  it('a word opens when most guessers agree, and right words keep the turn', () => {
    let s = start();
    expect(sm.act(s, 'b', { t: 'clue', word: 'uydu', n: 2, s: s.step }, 1)).toBeNull();
    s = act(s, 'a', { t: 'clue', word: 'uydu', n: 1 });
    expect(sm.act(s, 'a', { t: 'point', i: 0, s: s.step }, 1)).toBeNull();
    expect(sm.act(s, 'y', { t: 'point', i: 0, s: s.step }, 1)).toBeNull();
    expect(sm.act(s, 'b', { t: 'point', i: -1, s: s.step }, 1)).toBeNull();
    s = act(act(s, 'b', { t: 'point', i: 0 }), 'c', { t: 'point', i: 1 });
    expect(s.open[0]).toBeNull();
    s = act(s, 'c', { t: 'point', i: 0 });
    expect(s).toMatchObject({ turn: 0, left: [8, 8], tries: 1, points: {} });
    s = both(s, 1);
    expect(s).toMatchObject({ turn: 1, phase: 'clue', left: [7, 8] });
  });

  it('wrong words pass the turn, "yeter" too, and the bomb loses', () => {
    const told = act(start(), 'a', { t: 'clue', word: 'uydu', n: 3 });
    expect(both(told, 9)).toMatchObject({ turn: 1, left: [9, 7] });
    expect(both(told, 20)).toMatchObject({ turn: 1, left: [9, 8] });
    expect(both(both(told, 0), sm.STOP)).toMatchObject({ turn: 1, left: [8, 8] });
    const boom = both(both(both(told, 0), 1), 24);
    expect(boom).toMatchObject({ phase: 'over', winner: 1, why: 'bomba' });
    const r = sm.result(boom)!;
    expect(r.ranking[0].sort()).toEqual(['x', 'y', 'z']);
    expect(r.scores!.x).toBeGreaterThan(r.scores!.a);
  });

  it('goes on without a guesser who is asleep', () => {
    let s = act(start(), 'a', { t: 'clue', word: 'limon', n: 2 });
    s = act(s, 'b', { t: 'point', i: 0 });
    expect(s.open[0]).toBeNull();
    s = sm.tick(s, s.phaseEnd);
    expect(s).toMatchObject({ phase: 'guess', turn: 0, asleep: ['c'], left: [8, 8] });
    s = act(s, 'b', { t: 'point', i: 1 });
    expect(s.left[0]).toBe(7);
    // Back again: both have to agree.
    s = act(s, 'c', { t: 'point', i: 2 });
    expect(s).toMatchObject({ asleep: [], left: [7, 8] });
  });

  it('a captain who misses two clues in a row hands over the key', () => {
    let s = sm.tick(start(), 1000 + sm.LEVELS[1].clueMs);
    expect(s).toMatchObject({ turn: 1, captains: ['a', 'x'], asleep: ['a'] });
    s = sm.tick({ ...s, turn: 0, phaseEnd: 5000 }, 5000);
    expect(s.captains[0]).toBe('b');
    expect(sm.privateView(s, 'a')).toBeNull();
  });

  it('the last word wins, also when the other team opens it', () => {
    const s = { ...start(), left: [1, 1] as [number, number] };
    const told = act(s, 'a', { t: 'clue', word: 'uydu', n: 1 });
    expect(both(told, 0)).toMatchObject({ winner: 0, why: 'hepsi' });
    expect(both(told, 9)).toMatchObject({ winner: 1, why: 'hepsi' });
  });

  it('only captains see the key, and a new host keeps the counts', () => {
    let s = both(act(start(), 'a', { t: 'clue', word: 'uydu', n: 2 }), 0);
    expect(sm.publicView(s).key).toBeNull();
    expect(sm.privateView(s, 'x')).toEqual(s.key);
    expect(sm.privateView(s, 'b')).toBeNull();
    s = sm.restore(sm.publicView(s));
    expect(s).toMatchObject({ phase: 'clue', turn: 0, clues: [] });
    expect(s.key![0]).toBe(0);
    expect(s.key!.filter((k) => k === 0)).toHaveLength(9);
    expect(s.key!.filter((k) => k === 1)).toHaveLength(8);
    expect(s.key!.filter((k) => k === 3)).toHaveLength(1);
  });

  it('replaces a captain who leaves; a team of one cannot go on', () => {
    const s = sm.drop(start(), 'a', 5);
    expect(s.captains[0]).toBe('b');
    expect(sm.guessers(s)).toEqual(['c']);
    expect(sm.drop(s, 'c', 6)).toMatchObject({ phase: 'over', winner: 1 });
  });
});

describe('Şifre Masası odada', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());
  it('survives the host leaving and keeps the key secret', () => idleRound('sifremasasi', { players: 6, level: 1, secret: (g) => g.phase === 'over' || g.key === null }), 60_000);
});
