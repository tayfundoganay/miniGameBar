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
