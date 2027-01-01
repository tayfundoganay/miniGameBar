import type { BotTurn } from '../../core/types';
import { byLevel, jitter } from '../botkit';
import type { GizliTeklifAction, GizliTeklifState } from './logic';

export function gizliTeklifBot({ state: s, me, level, rng }: BotTurn<GizliTeklifState>): GizliTeklifAction | null {
  if (s.prize === null || s.ready.includes(me)) return null;
  const hand = s.hands[me].slice().sort((a, b) => a - b);
  const value = s.prize + s.pot;
  const has = (p: 'cifte' | 'kalkan') => s.powers[me].includes(p);
  // Big prizes get the big cards. A curse goes to the lowest bid, so it wants a middling one.
  const left = [...s.deck, s.prize].sort((a, b) => a - b);
  const rank = value < 0 ? 0.55 : Math.min(1, (left.filter((p) => p < value).length + 0.5) / left.length);
  const noise = byLevel(level, [0.35, 0.22, 0.18]);
  const at = Math.round((rank + jitter(rng, noise)) * (hand.length - 1));
  const card = hand[Math.max(0, Math.min(hand.length - 1, at))];
  if (value < 0 && has('kalkan') && rng() < 0.6) return { card: hand[0], power: 'kalkan' };
  if (value >= 8 && has('cifte') && card >= hand[hand.length - 1] - 1) return { card, power: 'cifte' };
  return { card };
}
