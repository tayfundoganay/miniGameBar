import { describe, expect, it } from 'vitest';
import { createRng } from '../src/core/rng';
import { REVEAL_MS, TURN_MS, act, countFace, drop, init, isRaise, privateView, publicView, restore, result, tick, type YalanciZarState } from '../src/games/yalancizar/logic';

const T = 1_000_000;
const P = ['a', 'b', 'c'];
const start = (level = 1) => init(P, createRng(1), level, T, 7);
const must = (s: YalanciZarState | null) => {
  expect(s).not.toBeNull();
  return s!;
};
const withDice = (s: YalanciZarState, dice: Record<string, number[]>) => ({ ...s, dice });

describe('yalancı zar', () => {
  it('rolls the level dice and hides them', () => {
    const s = start(2);
    expect(s.dice.a).toHaveLength(4);
    const pub = publicView(s);
    expect(pub.dice).toEqual({});
    expect(pub.seed).toBe(0);
    expect(privateView(s, 'b')).toEqual({ dice: s.dice.b });
  });

  it('bids must go up; ones cannot be bid when they are jokers', () => {
    let s = start(1);
    expect(isRaise(s, 1, 1)).toBe(false);
    expect(act(s, 'b', { t: 'bid', q: 2, f: 3 }, T)).toBeNull(); // not b's turn
    s = must(act(s, 'a', { t: 'bid', q: 2, f: 3 }, T));
    expect(s.turn).toBe('b');
    expect(isRaise(s, 2, 3)).toBe(false);
    expect(isRaise(s, 2, 4)).toBe(true);
    expect(isRaise(s, 3, 2)).toBe(true);
    expect(isRaise(s, 10, 2)).toBe(false); // more than the dice on the table
    expect(act(s, 'b', { t: 'tam' }, T)).toBeNull(); // only at Efsane
  });

  it('counts jokers and takes a die from whoever was wrong', () => {
    expect(countFace({ a: [1, 4], b: [4, 6] }, 4, true)).toBe(3);
    expect(countFace({ a: [1, 4], b: [4, 6] }, 4, false)).toBe(2);
    let s = withDice(start(1), { a: [1, 4, 4], b: [2, 3, 5], c: [6, 6, 2] });
    s = must(act(s, 'a', { t: 'bid', q: 4, f: 4 }, T));
    s = must(act(s, 'b', { t: 'yalan' }, T));
    expect(s.phase).toBe('reveal');
    expect(s.reveal).toMatchObject({ count: 3, loser: 'a' });
    expect(s.counts.a).toBe(2);
    // The loser starts the next round.
    s = tick(s, T + REVEAL_MS);
    expect(s.phase).toBe('bid');
    expect(s.turn).toBe('a');
    expect(s.dice.a).toHaveLength(2);
  });

  it('"at least 2 fours" with a single four on the table is a lie when ones are plain', () => {
    let s = withDice(start(0), { a: [2, 4], b: [3, 5], c: [6, 6] });
    s = must(act(s, 'a', { t: 'bid', q: 2, f: 4 }, T));
    s = must(act(s, 'b', { t: 'yalan' }, T));
    expect(s.reveal).toMatchObject({ count: 1, faces: 1, wild: 0, loser: 'a' });
    expect(s.counts).toMatchObject({ a: 1, b: 2 });
  });

  it('with jokers a one makes up the second four, and the reveal says so', () => {
    let s = withDice(start(1), { a: [2, 4, 6], b: [1, 3, 5], c: [2, 5, 6] });
    s = must(act(s, 'a', { t: 'bid', q: 2, f: 4 }, T));
    s = must(act(s, 'b', { t: 'yalan' }, T));
    expect(s.reveal).toMatchObject({ count: 2, faces: 1, wild: 1, loser: 'b' });
    // No joker: the single four is not enough.
    let t = withDice(start(1), { a: [2, 4, 6], b: [2, 3, 5], c: [2, 5, 6] });
    t = must(act(t, 'a', { t: 'bid', q: 2, f: 4 }, T));
    t = must(act(t, 'b', { t: 'yalan' }, T));
    expect(t.reveal).toMatchObject({ count: 1, faces: 1, wild: 0, loser: 'a' });
  });

  it('counts every player\'s dice, the caller\'s and the bidder\'s included', () => {
    let s = withDice(start(0), { a: [4, 2], b: [4, 3], c: [5, 6] });
    s = must(act(s, 'a', { t: 'bid', q: 2, f: 4 }, T));
    s = must(act(s, 'b', { t: 'yalan' }, T));
    expect(s.reveal).toMatchObject({ count: 2, loser: 'b' });
  });

  it('a correct "Tam!" wins a die back, capped at the start count', () => {
    let s = withDice(start(2), { a: [3, 3, 5, 6], b: [2, 2, 2, 2], c: [3, 4, 4, 6] });
    s = { ...s, counts: { ...s.counts, b: 3 }, dice: { ...s.dice, b: [2, 2, 2] } };
    s = must(act(s, 'a', { t: 'bid', q: 3, f: 3 }, T));
    s = must(act(s, 'b', { t: 'tam' }, T));
    expect(s.reveal).toMatchObject({ gainer: 'b', loser: null });
    expect(s.counts.b).toBe(4);
  });

  it('runs out the clock with an automatic move', () => {
    let s = start(1);
    s = tick(s, T + TURN_MS);
    expect(s.bid).toMatchObject({ by: 'a', q: 1 });
    s = tick(s, T + 2 * TURN_MS);
    expect(s.phase).toBe('reveal');
  });

  it('eliminates players and ends with the last one holding dice', () => {
    let s = withDice(start(0), { a: [5], b: [2, 2], c: [3, 3] });
    s = { ...s, counts: { a: 1, b: 2, c: 2 } };
    s = must(act(s, 'a', { t: 'bid', q: 3, f: 6 }, T));
    s = must(act(s, 'b', { t: 'yalan' }, T));
    expect(s.reveal?.out).toBe('a');
    expect(s.out).toEqual(['a']);
    s = drop(tick(s, T + REVEAL_MS), 'c', T + REVEAL_MS);
    expect(result(s)).toMatchObject({ ranking: [['b'], ['a'], ['c']] });
  });

  it('a new host re-rolls the current round', () => {
    let s = must(act(start(1), 'a', { t: 'bid', q: 2, f: 3 }, T));
    const r = restore(publicView(s), 99);
    expect(r.bid).toBeNull();
    expect(r.dice.a).toHaveLength(3);
    expect(r.turn).toBe('b');
  });
});
