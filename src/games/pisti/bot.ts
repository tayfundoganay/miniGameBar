import type { BotTurn } from '../../core/types';
import { best, byLevel, jitter } from '../botkit';
import { rankOf, type Card } from '../kartlar/cards';
import { cardValue, type PistiAction, type PistiState } from './logic';

export function pistiBot({ state: s, secret, me, level, rng }: BotTurn<PistiState>): PistiAction | null {
  if (s.phase === 'handEnd') return s.gone.includes(me) || s.ready.includes(me) ? null : { t: 'next' };
  const hand = (secret as { hand: Card[] } | null)?.hand;
  if (s.phase !== 'play' || s.turn !== me || !hand?.length) return null;
  const card = best(rng, hand, (c) => {
    const same = s.top !== null && rankOf(c) === rankOf(s.top);
    const noise = jitter(rng, byLevel(level, [5, 1, 0.3]));
    if (same && s.tableCount === 1) return 50;
    if (same) return 12 + s.tableCount + noise;
    if (rankOf(c) === 11) return (s.tableCount >= 4 ? 8 + s.tableCount : s.tableCount > 1 ? -4 : -12) + noise;
    // Throwing: nothing of value, and rather a rank it holds twice (fewer left for the others).
    return -3 * cardValue(c) + (hand.filter((x) => rankOf(x) === rankOf(c)).length - 1) * 2 + noise;
  })!;
  return { t: 'play', card };
}
