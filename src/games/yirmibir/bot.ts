import type { BotTurn } from '../../core/types';
import { byLevel } from '../botkit';
import { rankOf } from '../kartlar/cards';
import { canDouble, canSplit, cardValue, currentHand, handValue, maxBet, minBetFor, type YirmiBirAction, type YirmiBirState } from './logic';

export function yirmiBirBot({ state: s, me, level, rng }: BotTurn<YirmiBirState>): YirmiBirAction | null {
  if (s.gone.includes(me)) return null;
  if (s.phase === 'reveal') return s.ready.includes(me) ? null : { t: 'next' };
  if (s.phase === 'bet') {
    if (s.bets[me] || maxBet(s, me) < 1) return null;
    // Bolder when behind near the end.
    const lead = Math.max(...s.order.map((p) => s.chips[p] ?? 0));
    const push = s.round >= s.rounds - 2 && s.chips[me] < lead ? 2 : 1;
    const share = (0.08 + rng() * byLevel(level, [0.3, 0.18, 0.14])) * push;
    const amount = Math.round((s.chips[me] * share) / 5) * 5;
    return { t: 'bet', amount: Math.max(minBetFor(s, me), Math.min(maxBet(s, me), amount)) };
  }
  const i = s.phase === 'play' ? currentHand(s, me) : -1;
  if (i < 0) return null;
  const { cards } = s.seats[me][i];
  const { total, soft } = handValue(cards);
  const dealer = cardValue(s.dealer[0]);
  // A beginner now and then follows a hunch.
  if (rng() < byLevel(level, [0.15, 0.03, 0]) && total < 18) return { t: rng() < 0.5 ? 'hit' : 'stand' };
  if (canSplit(s, me) && (rankOf(cards[0]) === 14 || cardValue(cards[0]) === 8)) return { t: 'split' };
  if (canDouble(s, me) && !soft && (total === 11 || (total === 10 && dealer < 10))) return { t: 'double' };
  if (soft) return { t: total >= 19 || (total === 18 && dealer < 9) ? 'stand' : 'hit' };
  if (total >= 17) return { t: 'stand' };
  return { t: total >= 13 && dealer < 7 ? 'stand' : total === 12 && dealer >= 4 && dealer <= 6 ? 'stand' : 'hit' };
}
