import { describe, expect, it } from 'vitest';
import { cardOf } from '../src/games/kartlar/cards';
import * as P from '../src/games/pisti/logic';
import { createRng } from '../src/core/rng';

const rng = createRng(1);

describe('Pişti', () => {
  it('values the scoring cards', () => {
    expect(P.cardValue(cardOf(3, 2))).toBe(2);
    expect(P.cardValue(cardOf(2, 10))).toBe(3);
    expect(P.cardValue(cardOf(0, 14))).toBe(1);
    expect(P.cardValue(cardOf(1, 11))).toBe(1);
    expect(P.cardValue(cardOf(1, 9))).toBe(0);
  });

  it('takes with the same rank or a jack', () => {
    const table = [cardOf(0, 5), cardOf(1, 9)];
    expect(P.takes(table, cardOf(2, 9))).toBe(true);
    expect(P.takes(table, cardOf(2, 11))).toBe(true);
    expect(P.takes(table, cardOf(2, 5))).toBe(false);
    expect(P.takes([], cardOf(2, 11))).toBe(false);
  });

  it('deals 4 on the table and 4 to each, open card not a jack', () => {
    const s = P.init(['a', 'b', 'c'], rng, 0, 0, 7);
    expect(s.table).toHaveLength(4);
    expect(s.hands.a).toHaveLength(4);
    expect(s.deck).toHaveLength(52 - 4 - 12);
    expect(s.top).toBe(s.table[3]);
    expect(s.turn).toBe('b');
  });

  it('scores a pişti and a jack pişti', () => {
    const base = P.init(['a', 'b'], rng, 0, 0, 7);
    const s = { ...base, turn: 'a', table: [cardOf(0, 7)], tableCount: 1, top: cardOf(0, 7), hands: { a: [cardOf(1, 7), cardOf(1, 3)], b: [cardOf(2, 4)] } };
    const t = P.act(s, 'a', { t: 'play', card: cardOf(1, 7) })!;
    expect(t.tally.points.a).toBe(P.PISTI);
    expect(t.tally.pistis.a).toBe(1);
    expect(t.tally.cards.a).toBe(2);
    expect(t.table).toEqual([]);
    const j = { ...s, table: [cardOf(0, 11)], top: cardOf(0, 11), hands: { a: [cardOf(1, 11)], b: [cardOf(2, 4)] } };
    const u = P.act(j, 'a', { t: 'play', card: cardOf(1, 11) })!;
    expect(u.tally.points.a).toBe(P.JACK_PISTI + 2);
  });

  it('only the player whose turn it is may play a card they hold', () => {
    const s = P.init(['a', 'b'], rng, 0, 0, 7);
    expect(P.act(s, 'a', { t: 'play', card: s.hands.a[0] })).toBeNull();
    expect(P.act(s, 'b', { t: 'play', card: s.hands.a[0] })).toBeNull();
    expect(P.act(s, 'b', { t: 'play', card: s.hands.b[0] })).not.toBeNull();
  });

  it('plays a whole game by timeouts; last taker sweeps and the most cards bonus is paid', () => {
    let s = P.init(['a', 'b'], rng, 1, 1, 9);
    let now = 1;
    for (let i = 0; i < 500 && s.phase !== 'over'; i++) {
      now += P.TURN_MS + 1;
      s = P.tick(s, now);
      if (s.phase === 'handEnd') s = P.tick({ ...s, phaseEnd: now - 1 }, now);
    }
    expect(s.phase).toBe('over');
    expect(s.history).toHaveLength(2);
    for (const d of s.history) {
      expect(d.cards.a + d.cards.b).toBe(52);
      const plain = 4 + 2 + 3 + 4; // aces + 2♣ + 10♦ + jacks
      const bonus = d.cards.a === d.cards.b ? 0 : P.MOST_CARDS;
      const pistis = (d.points.a + d.points.b) - plain - bonus;
      expect(pistis).toBeGreaterThanOrEqual(0);
      expect(pistis % 10).toBe(0);
    }
    expect(P.result(s)!.ranking.flat().sort()).toEqual(['a', 'b']);
  });

  it('keeps cards on the host and re-deals after a host change', () => {
    const s = P.init(['a', 'b'], rng, 0, 0, 7);
    const pub = P.publicView(s);
    expect(pub.hands).toEqual({});
    expect(pub.table).toEqual([]);
    expect(P.privateView(s, 'a')!.hand).toHaveLength(4);
    const r = P.restore(pub, 5);
    expect(r.hands.a).toHaveLength(4);
    expect(r.table).toHaveLength(4);
  });
});

import * as T from '../src/games/okey/tiles';
import * as O from '../src/games/okey/logic';

/** Tile id for colour c (0-3), number n (1-13), copy k (0-1). */
const tl = (c: number, n: number, k = 0) => c * 26 + k * 13 + (n - 1);

describe('Okey taşları', () => {
  const okey = { color: 3, num: 13 }; // red 13 is wild
  it('finds the okey from the indicator, 13 wraps to 1', () => {
    expect(T.okeyOf(tl(1, 5))).toEqual({ color: 1, num: 6 });
    expect(T.okeyOf(tl(2, 13))).toEqual({ color: 2, num: 1 });
  });

  it('accepts runs and groups', () => {
    const hand = [tl(0, 1), tl(0, 2), tl(0, 3), tl(0, 4), tl(1, 7), tl(2, 7), tl(3, 7), tl(1, 11), tl(1, 12), tl(1, 13), tl(1, 1), tl(2, 9), tl(2, 10), tl(2, 11)];
    expect(T.finishOf(hand, okey)).toBe('groups');
  });

  it('uses okeys as wild and false jokers as the okey face', () => {
    const hand = [tl(0, 1), tl(3, 13), tl(0, 3), tl(0, 4), tl(1, 7), tl(2, 7), tl(3, 7), tl(1, 11), tl(1, 12), tl(1, 13), 104, tl(3, 11), tl(3, 12), tl(3, 1)];
    // red 13 fills 0-2; false joker is red 13: red 11-12-13-1.
    expect(T.finishOf(hand, okey)).toBe('groups');
  });

  it('rejects a broken hand and wrap-around runs past 1', () => {
    const bad = [tl(0, 1), tl(0, 2), tl(0, 3), tl(0, 4), tl(1, 7), tl(2, 7), tl(3, 7), tl(1, 11), tl(1, 12), tl(1, 13), tl(1, 1), tl(2, 9), tl(2, 10), tl(2, 12)];
    expect(T.finishOf(bad, okey)).toBeNull();
    const wrap = [tl(0, 12), tl(0, 13), tl(0, 1), tl(0, 2), tl(1, 7), tl(2, 7), tl(3, 7), tl(1, 3), tl(1, 4), tl(1, 5), tl(2, 9), tl(2, 10), tl(2, 11), tl(2, 12)];
    expect(T.finishOf(wrap, okey)).toBeNull();
  });

  it('accepts seven pairs, with an okey pairing anything', () => {
    const p = [1, 2, 3, 4, 5, 6].flatMap((n) => [tl(0, n, 0), tl(0, n, 1)]);
    expect(T.finishOf([...p, tl(2, 9), tl(3, 13)], okey)).toBe('pairs');
    expect(T.finishOf([...p, tl(2, 9), tl(2, 8)], okey)).toBeNull();
  });

  it('finds the tile to throw from 15, quickly', () => {
    const hand = [tl(0, 1), tl(0, 2), tl(0, 3), tl(0, 4), tl(1, 7), tl(2, 7), tl(3, 7), tl(1, 11), tl(1, 12), tl(1, 13), tl(1, 1), tl(2, 9), tl(2, 10), tl(2, 11), tl(2, 5)];
    expect(T.finishingTile(hand, okey)).toBe(tl(2, 5));
    const rng = createRng(3);
    const t0 = performance.now();
    for (let i = 0; i < 200; i++) {
      const all = Array.from({ length: 106 }, (_, k) => k).sort(() => rng() - 0.5);
      T.finishingTile(all.slice(0, 15), okey);
    }
    expect(performance.now() - t0).toBeLessThan(2000);
  });
});

describe('Okey', () => {
  it('deals 15 to the starter, 14 to the rest', () => {
    const s = O.init(['a', 'b', 'c', 'd'], rng, 0, 0, 4);
    expect(s.hands.a).toHaveLength(15);
    expect(s.hands.b).toHaveLength(14);
    expect(s.deck).toHaveLength(106 - 1 - 57);
    expect(s.turn).toBe('a');
    expect(s.drawn).toBe(true);
  });

  it('turn: draw from the deck or the left player’s throw, then throw', () => {
    let s = O.init(['a', 'b', 'c'], rng, 0, 0, 4);
    expect(O.act(s, 'a', { t: 'draw', from: 'deck' })).toBeNull();
    const thrown = s.hands.a[0];
    s = O.act(s, 'a', { t: 'throw', tile: thrown })!;
    expect(s.turn).toBe('b');
    expect(O.act(s, 'b', { t: 'throw', tile: s.hands.b[0] })).toBeNull();
    s = O.act(s, 'b', { t: 'draw', from: 'discard' })!;
    expect(s.hands.b).toContain(thrown);
    expect(s.discards.a).toEqual([]);
    s = O.act(s, 'b', { t: 'throw', tile: s.hands.b[0] })!;
    expect(O.act(s, 'c', { t: 'draw', from: 'discard' })!.last).toMatchObject({ did: 'discard' });
  });

  it('finishing scores 2, or 4 with an okey throw; a false finish is refused', () => {
    const base = O.init(['a', 'b'], rng, 0, 0, 4);
    const okey = { color: 3, num: 13 };
    const hand = [tl(0, 1), tl(0, 2), tl(0, 3), tl(0, 4), tl(1, 7), tl(2, 7), tl(3, 7), tl(1, 11), tl(1, 12), tl(1, 13), tl(1, 1), tl(2, 9), tl(2, 10), tl(2, 11)];
    const s = { ...base, okey, hands: { ...base.hands, a: [...hand, tl(2, 5)] } };
    expect(O.act(s, 'a', { t: 'finish', tile: tl(0, 1) })).toBeNull();
    const won = O.act(s, 'a', { t: 'finish', tile: tl(2, 5) })!;
    expect(won.end).toMatchObject({ by: 'a', points: O.WIN, how: 'groups' });
    expect(won.phase).toBe('over');
    expect(O.result(won)!.ranking[0]).toEqual(['a']);
    const big = O.act({ ...s, hands: { ...s.hands, a: [...hand, tl(3, 13, 1)] } }, 'a', { t: 'finish', tile: tl(3, 13, 1) })!;
    expect(big.end!.points).toBe(O.BIG_WIN);
  });

  it('plays out by timeouts until someone finishes or the stack runs out', () => {
    let s = O.init(['a', 'b', 'c'], rng, 1, 1, 11);
    let now = 1;
    for (let i = 0; i < 2000 && s.phase !== 'over'; i++) {
      now += O.TURN_MS + 1;
      s = O.tick(s, now);
      if (s.phase === 'handEnd') s = O.tick({ ...s, phaseEnd: now - 1 }, now);
      if (s.phase === 'play') {
        const total = Object.values(s.hands).reduce((a, h) => a + h.length, 0) + s.deck.length + Object.values(s.discards).reduce((a, d) => a + d.length, 0);
        expect(total).toBe(105);
      }
    }
    expect(s.phase).toBe('over');
    expect(O.result(s)!.ranking.flat().sort()).toEqual(['a', 'b', 'c']);
  });

  it('keeps tiles on the host; Efsane gives no finishing hint', () => {
    const s = O.init(['a', 'b'], rng, 2, 0, 4);
    const pub = O.publicView(s);
    expect(pub.hands).toEqual({});
    expect(pub.deck).toEqual([]);
    expect(O.privateView(s, 'a')!.hand).toHaveLength(15);
    expect(O.privateView(s, 'a')!.win).toBeNull();
    expect(O.restore(pub, 9).hands.a).toHaveLength(15);
  });
});
