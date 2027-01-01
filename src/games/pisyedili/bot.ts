import type { BotTurn } from '../../core/types';
import { best, byLevel, jitter } from '../botkit';
import { rankOf, suitOf, type Card, type Suit } from '../kartlar/cards';
import { active, cardPoints, playable, type PisAction, type PisSecret, type PisState } from './logic';

/** The suit it holds most of. */
const favourite = (hand: Card[]): Suit => {
  const count = [0, 1, 2, 3].map((x) => hand.filter((c) => suitOf(c) === x).length);
  return count.indexOf(Math.max(...count)) as Suit;
};

export function pisYediliBot({ state: s, secret, me, level, rng }: BotTurn<PisState>): PisAction | null {
  if (s.phase === 'handEnd') return s.gone.includes(me) || s.ready.includes(me) ? null : { t: 'next' };
  const hand = (secret as PisSecret | null)?.hand;
  if (s.phase !== 'play' || s.turn !== me || !hand) return null;
  const ok = playable(hand, s);
  if (!ok.length) return s.drew ? { t: 'pass' } : { t: 'draw' };
  const order = active(s);
  const next = order[(order.indexOf(me) + s.dir + order.length) % order.length];
  const danger = (s.counts[next] ?? 9) <= 2;
  const card = best(rng, ok, (c) => {
    const rank = rankOf(c);
    const rest = hand.filter((x) => x !== c);
    // The J fits everything: keep it while there is another way, but not to the very end.
    if (rank === 11) return hand.length <= 3 || s.pending ? 12 : -10;
    const attack = (rank === 7 ? 8 : rank === 8 ? 6 : rank === 10 ? 4 : 0) * (danger ? 3 : 0.5);
    return cardPoints(c) + attack + rest.filter((x) => suitOf(x) === suitOf(c)).length + jitter(rng, byLevel(level, [8, 2, 1]));
  })!;
  return rankOf(card) === 11 ? { t: 'play', card, suit: favourite(hand.filter((c) => c !== card)) } : { t: 'play', card };
}
