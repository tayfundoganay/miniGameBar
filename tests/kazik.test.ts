import { describe, expect, it } from 'vitest';
import { createRng } from '../src/core/rng';
import * as kz from '../src/games/kazik/logic';

const rng = () => createRng(7);
const P = ['a', 'b', 'c', 'd'];
const gold = (n = 5) => Object.fromEntries(P.map((p) => [p, n]));

describe('Dost Kazığı: settle', () => {
  it('splits the chest among sharers and carries the remainder', () => {
    const r = kz.settle(P, gold(), { a: { t: 'share' }, b: { t: 'share' }, c: { t: 'share' }, d: { t: 'shield' } }, [], 10, 1);
    expect(r.gold).toEqual({ a: 8, b: 8, c: 8, d: 5 });
    expect(r.carry).toBe(1);
  });
  it('burns the whole chest into the next round when nobody shares', () => {
    const r = kz.settle(P, gold(), { a: { t: 'shield' }, b: { t: 'shield' }, c: { t: 'shield' }, d: { t: 'shield' } }, [], 9, 1);
    expect(r.carry).toBe(9);
    expect(r.events[0].k).toBe('burn');
  });
  it('pays loyal partners and lets a betrayal steal more', () => {
    const loyal = kz.settle(P, gold(), { a: { t: 'share' }, b: { t: 'share' }, c: { t: 'share' }, d: { t: 'share' } }, [['a', 'b']], 8, 1);
    expect(loyal.gold).toEqual({ a: 9, b: 9, c: 7, d: 7 });
    const betray = kz.settle(P, gold(), { a: { t: 'stab', target: 'b' }, b: { t: 'share' }, c: { t: 'share' }, d: { t: 'share' } }, [['a', 'b']], 9, 1);
    // b gets 3 from the chest, then a takes 6 (Usta betrayal).
    expect(betray.gold).toEqual({ a: 11, b: 2, c: 8, d: 8 });
    expect(betray.events.find((e) => e.k === 'stab')).toMatchObject({ betrayal: true, amount: 6 });
  });
  it('bounces a dagger off a shield and clashes mutual stabs', () => {
    const r = kz.settle(
      P,
      gold(),
      { a: { t: 'stab', target: 'b' }, b: { t: 'shield' }, c: { t: 'stab', target: 'd' }, d: { t: 'stab', target: 'c' } },
      [],
      10,
      1,
    );
    expect(r.gold).toEqual({ a: 3, b: 7, c: 5, d: 5 });
    expect(r.events.map((e) => e.k)).toEqual(['burn', 'clash', 'block']);
  });
  it('never steals more than the target has', () => {
    const r = kz.settle(P, { a: 0, b: 1, c: 0, d: 0 }, { a: { t: 'stab', target: 'b' }, b: { t: 'shield' }, c: { t: 'stab', target: 'a' }, d: { t: 'shield' } }, [], 4, 1);
    expect(Object.values(r.gold).every((g) => g >= 0)).toBe(true);
  });
});

describe('Dost Kazığı: rounds', () => {
  it('forms partners from mutual hands and plays a full round', () => {
    let s = kz.init(['a', 'b', 'c'], rng(), 1, 1);
    for (const p of ['a', 'b', 'c']) s = kz.act(s, p, { t: 'ready' }, 2)!;
    expect(s.phase).toBe('deal');
    expect(kz.act(s, 'a', { t: 'hand', to: 'a' }, 3)).toBeNull();
    s = kz.act(s, 'a', { t: 'hand', to: 'b' }, 3)!;
    s = kz.act(s, 'b', { t: 'hand', to: 'a' }, 3)!;
    for (const p of ['a', 'b', 'c']) s = kz.act(s, p, { t: 'ready' }, 4)!;
    expect(s.phase).toBe('move');
    expect(s.pacts).toEqual([['a', 'b']]);
    s = kz.act(s, 'a', { t: 'move', move: { t: 'stab', target: 'b' } }, 5)!;
    expect(kz.publicView(s).moves).toBeNull();
    expect(kz.privateView(s, 'a')).toEqual({ t: 'stab', target: 'b' });
    expect(kz.restore(kz.publicView(s)).moves).toEqual({});
    s = kz.act(s, 'b', { t: 'move', move: { t: 'share' } }, 5)!;
    s = kz.act(s, 'c', { t: 'move', move: { t: 'shield' } }, 5)!;
    expect(s.phase).toBe('reveal');
    expect(s.snakes.a).toBe(1);
    expect(s.shields.c).toBe(kz.LEVELS[1].shields - 1);
    expect(s.last!.events.some((e) => e.k === 'stab' && e.betrayal)).toBe(true);
  });
  it('refuses a shield when none are left and runs to the end on timers', () => {
    let s = kz.init(['a', 'b', 'c'], rng(), 2, 1);
    s = kz.tick(s, 1 + kz.INTRO_MS);
    s = kz.tick(s, s.phaseEnd);
    s = kz.act(s, 'a', { t: 'move', move: { t: 'shield' } }, s.phaseEnd - 1)!;
    s = kz.tick(s, s.phaseEnd);
    s = kz.tick(s, s.phaseEnd);
    s = kz.tick(s, s.phaseEnd);
    expect(s.phase).toBe('move');
    expect(kz.act(s, 'a', { t: 'move', move: { t: 'shield' } }, s.phaseEnd - 1)).toBeNull();
    for (let i = 0; i < 100 && s.phase !== 'over'; i++) s = kz.tick(s, s.phaseEnd);
    const r = kz.result(s)!;
    expect(r.ranking.flat().sort()).toEqual(['a', 'b', 'c']);
  });
  it('ends when only one player is left', () => {
    let s = kz.init(['a', 'b', 'c'], rng(), 0, 1);
    s = kz.drop(s, 'b', 2);
    s = kz.drop(s, 'c', 2);
    expect(s.phase).toBe('over');
  });
});
