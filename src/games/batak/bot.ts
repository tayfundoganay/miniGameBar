import type { BotTurn } from '../../core/types';
import { best, byLevel, jitter } from '../botkit';
import { rankOf, suitOf, type Card, type Suit } from '../kartlar/cards';
import { canPass, legalCards, minBidOf, trickWinner, tricksPerDeal, type BatakAction, type BatakSecret, type BatakState } from './logic';

const SUITS: Suit[] = [0, 1, 2, 3];

/** Tricks this hand should take with `trump` as trumps. */
export function estimate(hand: Card[], trump: Suit, players: number): number {
  let n = 0;
  for (const suit of SUITS) {
    const ranks = hand.filter((c) => suitOf(c) === suit).map(rankOf);
    const len = ranks.length;
    const has = (r: number) => ranks.includes(r);
    if (suit === trump) n += (has(14) ? 1 : 0) + (has(13) ? 0.9 : 0) + (has(12) ? 0.6 : 0) + Math.max(0, len - 3) * 0.9;
    else n += (has(14) ? 0.95 : 0) + (has(13) && len > 1 ? 0.65 : 0) + (has(12) && len > 2 ? 0.25 : 0) + (len < 2 ? (2 - len) * 0.5 : 0);
  }
  return players === 3 ? n * 1.15 : n;
}

const trumpFor = (hand: Card[], players: number): Suit => SUITS.reduce((a, b) => (estimate(hand, b, players) > estimate(hand, a, players) ? b : a));

export function batakBot({ state: s, secret, me, level, rng }: BotTurn<BatakState>): BatakAction | null {
  if (s.phase === 'handEnd') return s.gone.includes(me) || s.ready.includes(me) ? null : { t: 'next' };
  const hand = (secret as BatakSecret | null)?.hand;
  if (s.turn !== me || !hand?.length || s.pauseEnd) return null;
  const players = s.order.length;
  if (s.phase === 'bid') {
    const need = Math.max(minBidOf(s), s.bid + 1);
    const hope = estimate(hand, trumpFor(hand, players), players) + jitter(rng, byLevel(level, [1.5, 0.7, 0.4]));
    if (canPass(s, me) && (hope < need || need > tricksPerDeal(players))) return { t: 'pass' };
    return { t: 'bid', n: need };
  }
  if (s.phase === 'trump') return { t: 'trump', suit: trumpFor(hand, players) };
  if (s.phase !== 'play') return null;

  const legal = legalCards(hand, s.trick, s.trump, s.trumpBroken, s.level > 0);
  const isTrump = (c: Card) => suitOf(c) === s.trump;
  /** What it costs to part with a card. */
  const price = (c: Card) => rankOf(c) + (isTrump(c) ? 15 : 0);
  if (!s.trick.length) {
    const card = best(rng, legal, (c) => {
      const len = hand.filter((x) => suitOf(x) === suitOf(c)).length;
      if (rankOf(c) === 14) return 40 - len;
      // The bidder draws the others' trumps.
      if (isTrump(c)) return s.bidder === me && rankOf(c) >= 12 ? 30 : -10 - rankOf(c);
      return 14 - rankOf(c) + len * 0.5 + jitter(rng, 1);
    })!;
    return { t: 'play', card };
  }
  const wins = legal.filter((c) => trickWinner([...s.trick, { by: me, card: c }], s.trump) === me);
  const last = s.trick.length === players - 1;
  // Last to play: win as cheaply as possible. Before that only with a card that should hold.
  const sure = last ? wins : wins.filter((c) => isTrump(c) || rankOf(c) >= 13);
  const card = last || !sure.length || sure.every(isTrump) ? best(rng, sure.length ? sure : legal, (c) => -price(c))! : best(rng, sure, price)!;
  return { t: 'play', card };
}
