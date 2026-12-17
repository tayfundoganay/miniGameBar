import { describe, expect, it } from 'vitest';
import { createRng } from '../src/core/rng';
import { cardOf, suitOf, type Card } from '../src/games/kartlar/cards';
import {
  BOT_MS,
  HAND_END_MS,
  PLAY_MS,
  TRICK_MS,
  act,
  autoAction,
  drop,
  init,
  legalCards,
  privateView,
  publicView,
  restore,
  result,
  tick,
  trickWinner,
  type BatakState,
} from '../src/games/batak/logic';

const T = 1_000_000;
const P = ['a', 'b', 'c', 'd'];
const start = (level = 1, players = P, seed = 42) => init(players, createRng(1), level, T, seed);
const must = (s: BatakState | null) => {
  expect(s).not.toBeNull();
  return s!;
};

/** Plays the current deal to its end with legal moves (auto moves), stepping the clock. */
function playDeal(s: BatakState): BatakState {
  let now = T;
  for (let guard = 0; guard < 500 && s.phase !== 'handEnd' && s.phase !== 'over'; guard++) {
    if (s.pauseEnd) {
      now = s.pauseEnd;
      s = tick(s, now);
      continue;
    }
    const id = s.turn!;
    s = must(act(s, id, autoAction(s, id)!, now));
  }
  return s;
}

describe('batak rules', () => {
  const S = (suit: number, rank: number) => cardOf(suit as 0, rank);
  it('must follow suit and beat the highest card when possible', () => {
    const hand = [S(1, 3), S(1, 12), S(0, 14)];
    const trick = [{ by: 'x', card: S(1, 10) }];
    expect(legalCards(hand, trick, 0, true)).toEqual([S(1, 12)]);
    // Çaylak: any card of the suit.
    expect(legalCards(hand, trick, 0, true, false).sort()).toEqual([S(1, 3), S(1, 12)].sort());
    // Cannot beat: any card of the suit.
    expect(legalCards([S(1, 3), S(1, 5)], [{ by: 'x', card: S(1, 13) }], 0, true).length).toBe(2);
  });

  it('must trump when void, and over-trump when possible', () => {
    const hand = [S(0, 4), S(0, 11), S(2, 9)];
    expect(legalCards(hand, [{ by: 'x', card: S(1, 10) }], 0, true).sort()).toEqual([S(0, 4), S(0, 11)].sort());
    const trumped = [
      { by: 'x', card: S(1, 10) },
      { by: 'y', card: S(0, 8) },
    ];
    expect(legalCards(hand, trumped, 0, true)).toEqual([S(0, 11)]);
    // No suit and no trump: anything.
    expect(legalCards([S(2, 9), S(3, 2)], [{ by: 'x', card: S(1, 10) }], 0, true)).toHaveLength(2);
  });

  it('cannot lead trumps before they are broken unless only trumps are left', () => {
    expect(legalCards([S(0, 14), S(1, 2)], [], 0, false)).toEqual([S(1, 2)]);
    expect(legalCards([S(0, 14), S(1, 2)], [], 0, true)).toHaveLength(2);
    expect(legalCards([S(0, 14), S(0, 2)], [], 0, false)).toHaveLength(2);
  });

  it('the highest trump, else the highest card of the led suit, takes the trick', () => {
    expect(trickWinner([{ by: 'a', card: S(1, 10) }, { by: 'b', card: S(1, 14) }, { by: 'c', card: S(2, 14) }], 0)).toBe('b');
    expect(trickWinner([{ by: 'a', card: S(1, 10) }, { by: 'b', card: S(0, 2) }, { by: 'c', card: S(1, 14) }], 0)).toBe('b');
  });
});

describe('batak', () => {
  it('deals 13 cards each (17 with three players, without the 2 of clubs)', () => {
    const s = start();
    const all = P.flatMap((p) => s.hands[p]);
    expect(new Set(all).size).toBe(52);
    for (const p of P) expect(s.hands[p]).toHaveLength(13);
    const t = start(1, ['a', 'b', 'c']);
    for (const p of ['a', 'b', 'c']) expect(t.hands[p]).toHaveLength(17);
    expect(['a', 'b', 'c'].flatMap((p) => t.hands[p])).not.toContain(cardOf(3, 2));
  });

  it('keeps hands and the seed private', () => {
    const s = start();
    const pub = publicView(s);
    expect(pub.hands).toEqual({});
    expect(pub.seed).toBe(0);
    expect(pub.counts).toEqual({ a: 13, b: 13, c: 13, d: 13 });
    expect((privateView(s, 'b') as { hand: Card[] }).hand.slice().sort()).toEqual(s.hands.b.slice().sort());
    expect(privateView(s, 'spectator')).toBeNull();
  });

  it('runs the bidding: the first after the dealer starts, higher bids only, last bidder picks trumps', () => {
    let s = start();
    expect(s.turn).toBe('b'); // a deals first
    expect(act(s, 'c', { t: 'pass' }, T)).toBeNull(); // not your turn
    expect(act(s, 'b', { t: 'bid', n: 4 }, T)).toBeNull(); // below the minimum
    s = must(act(s, 'b', { t: 'bid', n: 5 }, T));
    expect(act(s, 'c', { t: 'bid', n: 5 }, T)).toBeNull(); // must go higher
    s = must(act(s, 'c', { t: 'bid', n: 7 }, T));
    s = must(act(s, 'd', { t: 'pass' }, T));
    s = must(act(s, 'a', { t: 'pass' }, T));
    s = must(act(s, 'b', { t: 'pass' }, T));
    expect(s.phase).toBe('trump');
    expect(s.turn).toBe('c');
    s = must(act(s, 'c', { t: 'trump', suit: 2 }, T));
    expect(s.phase).toBe('play');
    expect(s.trump).toBe(2);
    expect(s.turn).toBe('c');
  });

  it('the last player cannot pass when everybody else passed', () => {
    let s = start();
    for (const p of ['b', 'c', 'd']) s = must(act(s, p, { t: 'pass' }, T));
    expect(s.turn).toBe('a');
    expect(act(s, 'a', { t: 'pass' }, T)).toBeNull();
    s = must(act(s, 'a', { t: 'bid', n: 5 }, T));
    expect(s.phase).toBe('trump');
  });

  it('rejects illegal cards and plays a full deal with correct scoring', () => {
    let s = start();
    s = must(act(s, 'b', { t: 'bid', n: 5 }, T));
    for (const p of ['c', 'd', 'a']) s = must(act(s, p, { t: 'pass' }, T));
    s = must(act(s, 'b', { t: 'trump', suit: 0 }, T));
    const illegal = s.hands.b.find((c) => !legalCards(s.hands.b, [], 0, false).includes(c));
    if (illegal !== undefined) expect(act(s, 'b', { t: 'play', card: illegal }, T)).toBeNull();
    expect(act(s, 'b', { t: 'play', card: s.hands.c[0] }, T)).toBeNull(); // not in hand
    s = playDeal(s);
    expect(s.phase).toBe('handEnd');
    const r = s.history[0];
    expect(Object.values(r.tricks).reduce((x, y) => x + y, 0)).toBe(13);
    expect(r.gains.b).toBe(r.tricks.b >= 5 ? r.tricks.b : -5);
    for (const p of ['a', 'c', 'd']) expect(r.gains[p]).toBe(r.tricks[p]);
    expect(s.scores).toEqual(r.gains);
    // Next deal after the pause: b deals, so c bids first.
    s = tick(s, s.phaseEnd + 1);
    expect(s.phase).toBe('bid');
    expect(s.deal).toBe(1);
    expect(s.turn).toBe('c');
  });

  it('a full trick waits on the table before it is collected', () => {
    let s = start();
    s = must(act(s, 'b', { t: 'bid', n: 5 }, T));
    for (const p of ['c', 'd', 'a']) s = must(act(s, p, { t: 'pass' }, T));
    s = must(act(s, 'b', { t: 'trump', suit: 0 }, T));
    for (let i = 0; i < 4; i++) s = must(act(s, s.turn!, autoAction(s, s.turn!)!, T));
    expect(s.trick).toHaveLength(4);
    expect(s.turn).toBeNull();
    expect(tick(s, T + TRICK_MS - 1)).toBe(s);
    s = tick(s, T + TRICK_MS);
    expect(s.trick).toHaveLength(0);
    expect(s.turn).toBe(s.lastTrick!.winner);
  });

  it('Efsane: a player who takes no trick loses the bid', () => {
    let s = start(2);
    s = must(act(s, 'b', { t: 'bid', n: 5 }, T));
    for (const p of ['c', 'd', 'a']) s = must(act(s, p, { t: 'pass' }, T));
    s = must(act(s, 'b', { t: 'trump', suit: 0 }, T));
    s = playDeal(s);
    const r = s.history[0];
    for (const p of ['a', 'c', 'd']) expect(r.gains[p]).toBe(r.tricks[p] === 0 ? -5 : r.tricks[p]);
  });

  it('plays for a timed-out player and for one who left; ends with a ranking', () => {
    let s = start(0);
    expect(s.deals).toBe(2);
    s = tick(s, T + PLAY_MS + 1); // b times out: passes
    expect(s.bids.b).toBe('pas');
    s = drop(s, 'c', T);
    expect(s.gone).toEqual(['c']);
    s = tick(s, s.turnAt + BOT_MS); // c is played automatically
    expect(s.bids.c).toBe('pas');
    let now = s.turnAt;
    for (let i = 0; i < 2000 && s.phase !== 'over'; i++) {
      now += PLAY_MS + HAND_END_MS;
      s = tick(s, now);
    }
    expect(s.phase).toBe('over');
    const r = result(s)!;
    expect(r.ranking.flat().sort()).toEqual(P.slice().sort());
    expect(r.ranking[r.ranking.length - 1]).toEqual(['c']);
    expect(r.scores).not.toHaveProperty('c');
  });

  it('ends when fewer than two players are left', () => {
    let s = start();
    s = drop(s, 'a', T);
    s = drop(s, 'b', T);
    expect(s.phase).not.toBe('over');
    s = drop(s, 'c', T);
    expect(s.phase).toBe('over');
    expect(result(s)!.ranking[0]).toEqual(['d']);
  });

  it('everyone pressing next skips the deal summary', () => {
    let s = start();
    s = must(act(s, 'b', { t: 'bid', n: 5 }, T));
    for (const p of ['c', 'd', 'a']) s = must(act(s, p, { t: 'pass' }, T));
    s = must(act(s, 'b', { t: 'trump', suit: 1 }, T));
    s = playDeal(s);
    for (const p of P.slice(0, 3)) s = must(act(s, p, { t: 'next' }, T));
    expect(s.phase).toBe('handEnd');
    s = must(act(s, 'd', { t: 'next' }, T));
    expect(s.phase).toBe('bid');
  });

  it('a new host deals the current hand again and keeps the scores', () => {
    let s = start();
    s = { ...s, scores: { a: 3, b: -5, c: 2, d: 1 } };
    const r = restore(publicView(s), 7);
    expect(r.scores).toEqual(s.scores);
    expect(r.deal).toBe(s.deal);
    expect(r.phase).toBe('bid');
    for (const p of P) expect(r.hands[p]).toHaveLength(13);
    expect(r.note).toMatch(/yeniden/);
    // The new turn clock starts on the first tick.
    const t = tick(r, T);
    expect(t.turnEnd).toBe(T + 30_000);
    expect(suitOf(r.hands.a[0])).toBeGreaterThanOrEqual(0);
  });
});
