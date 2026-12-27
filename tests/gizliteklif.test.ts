import { describe, expect, it } from 'vitest';
import { createRng } from '../src/core/rng';
import {
  HAND_SIZE,
  LAST_BID_MS,
  LAST_REVEAL_MS,
  PRIZES,
  act,
  highestUnique,
  init,
  publicView,
  restore,
  result,
  tick,
  type GizliTeklifState,
} from '../src/games/gizliteklif/logic';

function bid(state: GizliTeklifState, bids: Record<string, number>, now = 0): GizliTeklifState {
  for (const [id, card] of Object.entries(bids)) {
    const next = act(state, id, { card }, now);
    if (!next) throw new Error(`illegal bid ${id}:${card}`);
    state = next;
  }
  return state;
}

describe('Gizli Teklif', () => {
  it('deals the same hand to everyone and a seeded prize order', () => {
    const s = init(['a', 'b', 'c'], createRng(7));
    expect(s.hands.a).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect([s.prize, ...s.deck].sort((x, y) => x! - y!)).toEqual(PRIZES);
    expect(init(['a', 'b', 'c'], createRng(7))).toEqual(s);
    expect(s.turn).toBe(1);
  });

  it('finds the highest unique bid', () => {
    expect(highestUnique({ a: 9, b: 9, c: 4, d: 2 })).toBe('c');
    expect(highestUnique({ a: 5, b: 5 })).toBeNull();
    expect(highestUnique({ a: 1, b: 10 })).toBe('b');
  });

  it('keeps bids sealed until everyone has bid, then awards the prize', () => {
    let s = init(['a', 'b', 'c'], createRng(1));
    const prize = s.prize!;
    s = bid(s, { a: 9, b: 9 });
    expect(s.ready).toEqual(['a', 'b']);
    expect(s.history).toHaveLength(0);
    const pub = publicView(s);
    expect(pub.bids).toBeNull();
    expect(JSON.stringify(pub)).not.toContain('"a":9');
    s = bid(s, { c: 2 });
    expect(s.history[0]).toMatchObject({ turn: 1, prize, value: prize, winner: 'c', bids: { a: 9, b: 9, c: 2 } });
    expect(s.scores).toEqual({ a: 0, b: 0, c: prize });
    expect(s.hands.a).not.toContain(9);
    expect(s.hands.c).not.toContain(2);
    expect(s.turn).toBe(2);
    expect(s.ready).toEqual([]);
  });

  it('lets a player change a sealed bid before the reveal', () => {
    let s = init(['a', 'b'], createRng(1));
    s = bid(s, { a: 3 });
    s = bid(s, { a: 8 });
    expect(s.ready).toEqual(['a']);
    s = bid(s, { b: 5 });
    expect(s.history[0].bids).toEqual({ a: 8, b: 5 });
    expect(s.hands.a).toContain(3);
  });

  it('carries the prize over when every bid ties', () => {
    let s = init(['a', 'b'], createRng(2));
    const p1 = s.prize!;
    s = bid(s, { a: 4, b: 4 });
    expect(s.history[0].winner).toBeNull();
    expect(s.pot).toBe(p1);
    const p2 = s.prize!;
    s = bid(s, { a: 7, b: 1 });
    expect(s.scores.a).toBe(p1 + p2);
    expect(s.pot).toBe(0);
  });

  it('rejects spent cards, unknown players, bad input and moves after the end', () => {
    let s = init(['a', 'b'], createRng(3));
    expect(act(s, 'zz', { card: 3 }, 0)).toBeNull();
    expect(act(s, 'a', { card: 11 }, 0)).toBeNull();
    expect(act(s, 'a', { card: 2.5 }, 0)).toBeNull();
    expect(act(s, 'a', null as any, 0)).toBeNull();
    s = bid(s, { a: 5, b: 6 });
    expect(act(s, 'a', { card: 5 }, 0)).toBeNull();
    expect(act(publicView(s), 'a', { card: 1 }, 0)).toBeNull();
  });

  /** Nine turns where a and c always tie and b takes every prize; everyone has one card left. */
  function toLastTurn(now = 0) {
    let s = init(['a', 'b', 'c'], createRng(4));
    for (let t = 1; t < HAND_SIZE; t++) s = bid(s, { a: t, b: t + 1, c: t }, now);
    return s;
  }

  it('shows the last turn before the game ends', () => {
    let s = toLastTurn(1000);
    expect(s).toMatchObject({ turn: HAND_SIZE, done: false, deck: [], until: 1000 + LAST_BID_MS });
    expect(s.prize).not.toBeNull();
    expect(s.history).toHaveLength(HAND_SIZE - 1);
    expect(s.hands).toEqual({ a: [10], b: [1], c: [10] });
    expect(result(s)).toBeNull();
    // The last cards can be played by hand; the reveal then stays up before the results.
    s = bid(s, { a: 10, b: 1, c: 10 }, 3000);
    expect(s).toMatchObject({ turn: HAND_SIZE, prize: null, done: false, until: 3000 + LAST_REVEAL_MS });
    expect(s.history).toHaveLength(HAND_SIZE);
    expect(result(s)).toBeNull();
    expect(act(s, 'a', { card: 10 }, 3000)).toBeNull();
    expect(tick(s, 2999 + LAST_REVEAL_MS)).toBe(s);
    s = tick(s, 3000 + LAST_REVEAL_MS);
    expect(s.done).toBe(true);
    expect(result(s)!.ranking[0]).toEqual(['b']);
    expect(tick(s, 99_999)).toBe(s);
  });

  it('plays the last cards itself when someone does not', () => {
    let s = bid(toLastTurn(), { a: 10 });
    expect(tick(s, LAST_BID_MS - 1)).toBe(s);
    s = tick(s, LAST_BID_MS);
    expect(s.history[HAND_SIZE - 1].bids).toEqual({ a: 10, b: 1, c: 10 });
    for (const id of ['a', 'b', 'c']) expect(s.hands[id]).toEqual([]);
    expect(Object.values(s.scores).reduce((x, y) => x + y, 0)).toBe(55);
  });

  it('finishes the last turn after a host change, even when the clocks differ', () => {
    let s = restore(publicView(bid(toLastTurn(1_000_000), { a: 10 }, 1_000_000)));
    s = tick(s, 0);
    expect(s.until).toBe(LAST_BID_MS);
    s = tick(tick(s, LAST_BID_MS), LAST_BID_MS + LAST_REVEAL_MS);
    expect(s.done).toBe(true);
    expect(s.history).toHaveLength(HAND_SIZE);
  });

  it('ties players with equal scores in the result', () => {
    let s = init(['a', 'b'], createRng(5));
    for (let t = 1; t <= HAND_SIZE; t++) s = bid(s, { a: t, b: t });
    s = tick(s, LAST_REVEAL_MS);
    expect(s.done).toBe(true);
    expect(result(s)!.ranking).toEqual([['a', 'b']]);
  });

  it('restores a public copy so everyone bids again', () => {
    let s = init(['a', 'b', 'c'], createRng(6));
    s = bid(s, { a: 10 });
    const r = restore(publicView(s));
    expect(r.bids).toEqual({});
    expect(r.ready).toEqual([]);
    expect(r.epoch).toBe(1);
    expect(r.deck.slice().sort((x, y) => x - y)).toEqual(s.deck.slice().sort((x, y) => x - y));
    expect(restore(s)).toBe(s);
    expect(bid(r, { a: 1, b: 2, c: 3 }).turn).toBe(2);
  });
});
