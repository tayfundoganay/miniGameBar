import { describe, expect, it } from 'vitest';
import { createRng } from '../src/core/rng';
import {
  HAND_SIZE,
  LAST_BID_MS,
  LAST_REVEAL_MS,
  POWERS_BY_LEVEL,
  PRIZES,
  PRIZES_BY_LEVEL,
  act,
  highlights,
  init,
  publicView,
  restore,
  revealMs,
  takerOf,
  result,
  tick,
  type GizliTeklifState,
  type Power,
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
    expect(takerOf({ a: 9, b: 9, c: 4, d: 2 }, {}, 5)).toBe('c');
    expect(takerOf({ a: 5, b: 5 }, {}, 5)).toBeNull();
    expect(takerOf({ a: 1, b: 10 }, {}, 5)).toBe('b');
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
    expect(s).toMatchObject({ turn: HAND_SIZE, done: false, deck: [], until: 1000 + revealMs(3) + LAST_BID_MS });
    expect(s.prize).not.toBeNull();
    expect(s.history).toHaveLength(HAND_SIZE - 1);
    expect(s.hands).toEqual({ a: [10], b: [1], c: [10] });
    expect(result(s)).toBeNull();
    // The last cards can be played by hand; the reveal then stays up before the results.
    s = bid(s, { a: 10, b: 1, c: 10 }, 3000);
    expect(s).toMatchObject({ turn: HAND_SIZE, prize: null, done: false, until: 3000 + revealMs(3) + LAST_REVEAL_MS });
    expect(s.history).toHaveLength(HAND_SIZE);
    expect(result(s)).toBeNull();
    expect(act(s, 'a', { card: 10 }, 3000)).toBeNull();
    expect(tick(s, 2999 + revealMs(3) + LAST_REVEAL_MS)).toBe(s);
    s = tick(s, 3000 + revealMs(3) + LAST_REVEAL_MS);
    expect(s.done).toBe(true);
    expect(result(s)!.ranking[0]).toEqual(['b']);
    expect(tick(s, 99_999)).toBe(s);
  });

  it('plays the last cards itself when someone does not', () => {
    let s = bid(toLastTurn(), { a: 10 });
    expect(tick(s, revealMs(3) + LAST_BID_MS - 1)).toBe(s);
    s = tick(s, revealMs(3) + LAST_BID_MS);
    expect(s.history[HAND_SIZE - 1].bids).toEqual({ a: 10, b: 1, c: 10 });
    for (const id of ['a', 'b', 'c']) expect(s.hands[id]).toEqual([]);
    expect(Object.values(s.scores).reduce((x, y) => x + y, 0)).toBe(55);
  });

  it('finishes the last turn after a host change, even when the clocks differ', () => {
    let s = restore(publicView(bid(toLastTurn(1_000_000), { a: 10 }, 1_000_000)));
    s = tick(s, 0);
    const bidEnd = revealMs(3) + LAST_BID_MS;
    expect(s.until).toBe(bidEnd);
    s = tick(tick(s, bidEnd), bidEnd + revealMs(3) + LAST_REVEAL_MS);
    expect(s.done).toBe(true);
    expect(s.history).toHaveLength(HAND_SIZE);
  });

  it('ties players with equal scores in the result', () => {
    let s = init(['a', 'b'], createRng(5));
    for (let t = 1; t <= HAND_SIZE; t++) s = bid(s, { a: t, b: t });
    s = tick(s, revealMs(2) + LAST_REVEAL_MS);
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

  describe('curses and powers', () => {
    /** A game at a level whose first prize is `prize`. */
    function start(players: string[], level: number, prize: number): GizliTeklifState {
      for (let seed = 1; ; seed++) {
        const s = init(players, createRng(seed), level);
        if (s.prize === prize) return s;
      }
    }
    const play = (s: GizliTeklifState, id: string, card: number, power?: Power) => act(s, id, { card, power }, 0);

    it('has as many prizes as cards at every level, and keeps Çaylak classic', () => {
      for (const p of PRIZES_BY_LEVEL) expect(p).toHaveLength(HAND_SIZE);
      expect(PRIZES_BY_LEVEL[0]).toEqual(PRIZES);
      expect(POWERS_BY_LEVEL[0]).toEqual([]);
      expect(play(init(['a', 'b'], createRng(1), 0), 'a', 3, 'cifte')).toBeNull();
    });

    it('gives a curse to the lowest unique bid', () => {
      const s = bid(start(['a', 'b', 'c', 'd'], 1, -5), { a: 1, b: 1, c: 2, d: 9 });
      expect(s.history[0]).toMatchObject({ winner: 'c', gain: -5 });
      expect(s.scores).toEqual({ a: 0, b: 0, c: -5, d: 0 });
    });

    it('carries a curse over and lets the total decide who takes it', () => {
      let s = bid(start(['a', 'b'], 1, -3), { a: 4, b: 4 });
      expect(s.pot).toBe(-3);
      const value = s.prize! - 3;
      s = bid(s, { a: 2, b: 8 });
      expect(s.scores[value < 0 ? 'a' : 'b']).toBe(value);
    });

    it('doubles the prize once, never a curse', () => {
      let s = play(start(['a', 'b'], 1, 9), 'a', 10, 'cifte')!;
      const pub = publicView(s);
      expect(pub.armed).toBeNull();
      expect(pub.powers.a).toEqual(['cifte']);
      s = play(s, 'b', 3)!;
      expect(s.history[0]).toMatchObject({ winner: 'a', value: 9, gain: 18, powers: { a: 'cifte' } });
      expect(s.scores.a).toBe(18);
      expect(s.powers).toEqual({ a: [], b: ['cifte'] });
      expect(play(s, 'a', 4, 'cifte')).toBeNull();
      expect(play(start(['a', 'b'], 1, -5), 'a', 4, 'cifte')).toBeNull();
    });

    it('lets a player add or take back a power before the reveal', () => {
      let s = play(start(['a', 'b'], 1, 9), 'a', 10, 'cifte')!;
      expect(play(s, 'a', 10, 'cifte')).toBeNull();
      s = play(s, 'a', 10)!;
      s = play(s, 'b', 3)!;
      expect(s.scores.a).toBe(9);
      expect(s.powers.a).toEqual(['cifte']);
    });

    it('shields a bid from clashes and from curses', () => {
      expect(takerOf({ a: 9, b: 9, c: 4 }, { a: 'kalkan' }, 8)).toBe('a');
      expect(takerOf({ a: 9, b: 9, c: 4 }, { a: 'kalkan', b: 'kalkan' }, 8)).toBe('c');
      expect(takerOf({ a: 1, b: 3, c: 4 }, { a: 'kalkan' }, -4)).toBe('b');
    });

    it('waits for the opening cards before the last turn plays itself, with its sealed power', () => {
      let s = init(['a', 'b'], createRng(9), 0);
      s = { ...s, prize: 8, deck: [], hands: { a: [7], b: [2] }, powers: { a: ['cifte'], b: [] }, until: 100 };
      s = play(s, 'a', 7, 'cifte')!;
      s = tick(s, 100);
      expect(s.scores.a).toBe(16);
      expect(s.until).toBe(100 + revealMs(2) + LAST_REVEAL_MS);
    });

    it('picks the highlights of a game', () => {
      let s = play(start(['a', 'b', 'c'], 1, 9), 'a', 10, 'cifte')!;
      s = bid(s, { b: 4, c: 4 });
      const list = highlights(s);
      expect(list[0]).toMatchObject({ title: 'En büyük vurgun', players: ['a'], text: '10 kartıyla +18' });
      expect(list.some((h) => h.title === 'Lanet mıknatısı')).toBe(false);
    });
  });
});
