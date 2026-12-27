import { describe, expect, it } from 'vitest';
import { createRng } from '../src/core/rng';
import { cardOf, rankOf } from '../src/games/kartlar/cards';
import { HAND_END_MS, TURN_MS, act, autoAction, cardPoints, drop, init, playable, privateView, publicView, restore, result, tick, type PisState } from '../src/games/pisyedili/logic';

const T = 1_000_000;
const P = ['a', 'b', 'c'];
const C = (suit: number, rank: number) => cardOf(suit as 0, rank);
const start = (level = 1) => init(P, createRng(1), level, T, 11);
const must = (s: PisState | null) => {
  expect(s).not.toBeNull();
  return s!;
};
/** Fixed table: top 5♠, hands given, a's turn. */
function table(hands: Record<string, number[]>): PisState {
  const s = start();
  return { ...s, hands, counts: Object.fromEntries(Object.entries(hands).map(([p, h]) => [p, h.length])), top: C(0, 5), suit: 0, turn: 'a', turnEnd: T + TURN_MS, pending: 0, dir: 1, drew: false };
}

describe('pis yedili', () => {
  it('deals 7 cards each, opens a plain card and hides hands', () => {
    const s = start();
    for (const p of P) expect(s.hands[p]).toHaveLength(7);
    expect([7, 8, 10, 11]).not.toContain(rankOf(s.top));
    expect(s.pileCount).toBe(52 - 21 - 1);
    const pub = publicView(s);
    expect(pub.hands).toEqual({});
    expect(pub.pile).toEqual([]);
    expect(pub.counts.a).toBe(7);
    expect(privateView(s, 'a')?.hand).toHaveLength(7);
  });

  it('matches suit or rank; a jack goes on anything', () => {
    const s = { top: C(0, 5), suit: 0 as const, pending: 0 };
    expect(playable([C(0, 2), C(1, 5), C(2, 9), C(3, 11)], s).sort()).toEqual([C(0, 2), C(1, 5), C(3, 11)].sort());
    expect(playable([C(0, 2), C(1, 7)], { ...s, pending: 3 })).toEqual([C(1, 7)]);
  });

  it('7 makes the next player draw, and 7s stack', () => {
    let s = table({ a: [C(0, 7), C(1, 2)], b: [C(1, 7), C(2, 3)], c: [C(2, 4), C(3, 4)] });
    s = must(act(s, 'a', { t: 'play', card: C(0, 7) }, T));
    expect(s).toMatchObject({ pending: 3, turn: 'b' });
    s = must(act(s, 'b', { t: 'play', card: C(1, 7) }, T));
    expect(s).toMatchObject({ pending: 6, turn: 'c' });
    expect(act(s, 'c', { t: 'play', card: C(2, 4) }, T)).toBeNull();
    s = must(act(s, 'c', { t: 'draw' }, T));
    expect(s.hands.c).toHaveLength(8);
    expect(s).toMatchObject({ pending: 0, turn: 'a' });
  });

  it('8 skips, 10 turns the direction, a jack names the suit', () => {
    let s = table({ a: [C(0, 8), C(0, 10), C(1, 11), C(2, 2)], b: [C(2, 3)], c: [C(2, 4), C(3, 4)] });
    s = must(act(s, 'a', { t: 'play', card: C(0, 8) }, T));
    expect(s.turn).toBe('c');
    s = { ...s, turn: 'a' };
    s = must(act(s, 'a', { t: 'play', card: C(0, 10) }, T));
    expect(s).toMatchObject({ dir: -1, turn: 'c' });
    s = { ...s, turn: 'a', dir: 1 };
    expect(act(s, 'a', { t: 'play', card: C(1, 11) }, T)).toBeNull(); // needs a suit
    s = must(act(s, 'a', { t: 'play', card: C(1, 11), suit: 2 }, T));
    expect(s.suit).toBe(2);
  });

  it('draw then pass; nothing to play on time out draws and passes', () => {
    let s = table({ a: [C(2, 2)], b: [C(2, 3)], c: [C(2, 4)] });
    s = { ...s, pile: [C(3, 3)] };
    expect(act(s, 'a', { t: 'pass' }, T)).toBeNull();
    expect(autoAction(s, 'a')).toEqual({ t: 'draw' });
    s = tick(s, T + TURN_MS);
    expect(s.hands.a).toHaveLength(2);
    expect(s.turn).toBe('b');
  });

  it('first empty hand ends the deal; others get penalty points; least penalty wins', () => {
    expect(cardPoints(C(0, 11))).toBe(20);
    expect(cardPoints(C(0, 14))).toBe(11);
    let s = { ...table({ a: [C(0, 3)], b: [C(1, 11), C(1, 14)], c: [C(2, 4)] }), deals: 1 };
    s = must(act(s, 'a', { t: 'play', card: C(0, 3) }, T));
    expect(s.phase).toBe('handEnd');
    expect(s.penalty).toEqual({ a: 0, b: 31, c: 4 });
    s = tick(s, T + HAND_END_MS);
    expect(result(s)).toMatchObject({ ranking: [['a'], ['c'], ['b']], scores: { a: 100, c: 96, b: 69 } });
  });

  it('a player who leaves is skipped; a new host deals again', () => {
    let s = table({ a: [C(0, 3), C(1, 3)], b: [C(1, 4)], c: [C(2, 4)] });
    s = drop(s, 'a', T);
    expect(s.turn).toBe('b');
    expect(s.counts.a).toBe(0);
    const r = restore(publicView(start()), 5);
    expect(r.hands.b).toHaveLength(7);
  });
});
