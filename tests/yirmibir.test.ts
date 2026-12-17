import { describe, expect, it } from 'vitest';
import { createRng } from '../src/core/rng';
import { cardOf, type Card } from '../src/games/kartlar/cards';
import {
  BET_MS,
  PLAY_MS,
  REVEAL_MS,
  START_CHIPS,
  act,
  advice,
  drop,
  handValue,
  init,
  publicView,
  restore,
  result,
  tick,
  type YirmiBirState,
} from '../src/games/yirmibir/logic';

const T = 1_000_000;
const P = ['a', 'b', 'c'];
const start = (level = 1, seed = 5) => init(P, createRng(1), level, T, seed);
const must = (s: YirmiBirState | null) => {
  expect(s).not.toBeNull();
  return s!;
};
const C = (suit: number, rank: number) => cardOf(suit as 0, rank);

/** Rigs the next cards of the shoe (host state) for a deterministic deal. */
const rig = (s: YirmiBirState, cards: Card[]) => ({ ...s, shoe: [...cards, ...s.shoe] });

describe('yirmi bir hand values', () => {
  it('counts faces as 10 and aces as 1 or 11', () => {
    expect(handValue([C(0, 14), C(1, 13)])).toEqual({ total: 21, soft: true });
    expect(handValue([C(0, 14), C(1, 14), C(2, 9)])).toEqual({ total: 21, soft: true });
    expect(handValue([C(0, 14), C(1, 9), C(2, 5)])).toEqual({ total: 15, soft: false });
    expect(handValue([C(0, 10), C(1, 12), C(2, 2)])).toEqual({ total: 22, soft: false });
  });

  it('gives sensible beginner advice', () => {
    expect(advice([C(0, 10), C(1, 10)], C(2, 6), true)).toBe('stand');
    expect(advice([C(0, 10), C(1, 6)], C(2, 10), true)).toBe('hit');
    expect(advice([C(0, 6), C(1, 5)], C(2, 6), true)).toBe('double');
    expect(advice([C(0, 6), C(1, 5)], C(2, 6), false)).toBe('hit');
  });
});

describe('yirmi bir', () => {
  it('starts with chips and a betting phase', () => {
    const s = start();
    expect(s.phase).toBe('bet');
    expect(s.chips).toEqual({ a: START_CHIPS, b: START_CHIPS, c: START_CHIPS });
    expect(act(s, 'a', { t: 'bet', amount: 5 }, T)).toBeNull();
    expect(act(s, 'a', { t: 'bet', amount: 101 }, T)).toBeNull();
  });

  it('deals when everyone bet and hides the closed card and the shoe', () => {
    let s = start();
    s = must(act(s, 'a', { t: 'bet', amount: 20 }, T));
    s = must(act(s, 'b', { t: 'bet', amount: 10 }, T));
    expect(s.phase).toBe('bet');
    // Order of the deal: a, b, c, dealer, a, b, c, dealer.
    s = rig(s, [C(0, 10), C(0, 9), C(0, 5), C(1, 10), C(0, 8), C(0, 14), C(0, 6), C(1, 7)]);
    s = must(act(s, 'c', { t: 'bet', amount: 50 }, T));
    expect(s.phase).toBe('play');
    expect(s.hands.a).toEqual([C(0, 10), C(0, 8)]);
    expect(s.status.b).toBe('play'); // 9 + A = 20
    const pub = publicView(s);
    expect(pub.dealer).toEqual([C(1, 10)]);
    expect(pub.shoe).toEqual([]);
    expect(pub.seed).toBe(0);
    expect(pub.shoeCount).toBe(s.shoe.length);
  });

  it('settles: bust loses, higher wins, equal pushes', () => {
    let s = start();
    s = must(act(s, 'a', { t: 'bet', amount: 20 }, T));
    s = must(act(s, 'b', { t: 'bet', amount: 10 }, T));
    s = rig(s, [C(0, 10), C(0, 9), C(0, 5), C(1, 10), C(0, 8), C(1, 8), C(0, 6), C(1, 7), C(2, 13), C(2, 2)]);
    s = must(act(s, 'c', { t: 'bet', amount: 50 }, T));
    // a: 18 stands, b: 17 stands, c: 11 hits K -> 21.
    s = must(act(s, 'a', { t: 'stand' }, T));
    s = must(act(s, 'b', { t: 'stand' }, T));
    expect(act(s, 'b', { t: 'hit' }, T)).toBeNull(); // already stood
    s = must(act(s, 'c', { t: 'hit' }, T));
    // c reached 21: stands automatically, dealer (17) stands.
    expect(s.phase).toBe('reveal');
    expect(s.dealer).toEqual([C(1, 10), C(1, 7)]);
    expect(s.outcomes).toEqual({
      a: { delta: 20, kind: 'win' },
      b: { delta: 0, kind: 'push' },
      c: { delta: 50, kind: 'win' },
    });
    expect(s.chips).toEqual({ a: 120, b: 100, c: 150 });
  });

  it('blackjack pays 3:2, doubling takes one card, dealer draws to 17', () => {
    let s = start();
    s = must(act(s, 'a', { t: 'bet', amount: 20 }, T));
    s = must(act(s, 'b', { t: 'bet', amount: 20 }, T));
    // a: A K (blackjack), b: 6 5 then doubles, c: 10 Q; dealer 6 + 10, then draws.
    s = rig(s, [C(0, 14), C(0, 6), C(1, 10), C(1, 6), C(0, 13), C(0, 5), C(1, 12), C(2, 10), C(3, 9), C(3, 2)]);
    s = must(act(s, 'c', { t: 'bet', amount: 10 }, T));
    expect(s.status.a).toBe('bj');
    s = must(act(s, 'b', { t: 'double' }, T)); // 11 + 9 = 20
    expect(s.bets.b).toBe(40);
    expect(s.status.b).toBe('stand');
    s = must(act(s, 'c', { t: 'stand' }, T));
    expect(s.phase).toBe('reveal');
    expect(handValue(s.dealer).total).toBe(18); // 6 + 10 + 2
    expect(s.outcomes!.a).toEqual({ delta: 30, kind: 'bj' });
    expect(s.outcomes!.b).toEqual({ delta: 40, kind: 'win' });
    expect(s.outcomes!.c).toEqual({ delta: 10, kind: 'win' });
  });

  it('timeouts: missing bets become the minimum, undecided hands stand, rounds advance to the end', () => {
    let s = start(0);
    expect(s.rounds).toBe(6);
    s = must(act(s, 'a', { t: 'bet', amount: 50 }, T));
    s = tick(s, T + BET_MS);
    expect(s.phase === 'play' || s.phase === 'reveal').toBe(true);
    expect(s.bets.b).toBe(10);
    let now = T + BET_MS;
    for (let i = 0; i < 100 && s.phase !== 'over'; i++) {
      now += Math.max(PLAY_MS, REVEAL_MS, BET_MS);
      s = tick(s, now);
    }
    expect(s.phase).toBe('over');
    const r = result(s)!;
    expect(r.ranking.flat().sort()).toEqual(P);
    expect(Object.keys(r.scores!).sort()).toEqual(P);
  });

  it('a player who leaves stops betting and ranks last', () => {
    let s = start();
    s = must(act(s, 'a', { t: 'bet', amount: 10 }, T));
    s = must(act(s, 'b', { t: 'bet', amount: 10 }, T));
    s = rig(s, [C(0, 10), C(0, 9), C(1, 10), C(0, 8), C(1, 8), C(1, 7)]);
    s = drop(s, 'c', T);
    expect(s.phase).toBe('play'); // the others had bet: cards are dealt
    expect(s.status.c).toBe('out');
    expect(act(s, 'c', { t: 'hit' }, T)).toBeNull();
    s = { ...s, phase: 'over' };
    expect(result(s)!.ranking[result(s)!.ranking.length - 1]).toEqual(['c']);
  });

  it('a broke player sits out; the game ends when nobody has chips', () => {
    let s = start();
    s = { ...s, chips: { a: 0, b: 0, c: 15 } };
    s = must(act(s, 'c', { t: 'bet', amount: 15 }, T));
    expect(s.phase).not.toBe('bet');
    expect(s.status.a).toBe('out');
  });

  it('a new host redraws the closed card from a new shoe', () => {
    let s = start();
    s = rig(s, [C(0, 10), C(0, 9), C(0, 5), C(1, 10), C(0, 8), C(1, 8), C(0, 6), C(1, 7)]);
    for (const p of P) s = must(act(s, p, { t: 'bet', amount: 10 }, T));
    expect(s.phase).toBe('play');
    const r = restore(publicView(s), 99);
    expect(r.dealer).toHaveLength(2);
    expect(r.dealer[0]).toBe(s.dealer[0]);
    expect(r.shoe.length).toBeGreaterThan(30);
    expect(r.note).toMatch(/kapalı kart/);
  });
});
