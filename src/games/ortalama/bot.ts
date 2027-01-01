import { randInt } from '../../core/rng';
import type { BotTurn } from '../../core/types';
import { byLevel, jitter } from '../botkit';
import { MAX_PICK, factorOf, type OrtalamaAction, type OrtalamaState } from './logic';

export function ortalamaBot({ state: s, me, level, rng }: BotTurn<OrtalamaState>): OrtalamaAction | null {
  if (s.phase !== 'pick' || s.picked.includes(me)) return null;
  const f = factorOf(s);
  const k = f.num / f.den;
  // People pick lower every time the same rule comes back; a changed rule starts them over halfway.
  const before = s.history.filter((h) => h.factor.num === f.num && h.factor.den === f.den).at(-1);
  const average = before ? before.average * (k < 1 ? 0.8 : 1.1) : 50 * Math.pow(k, randInt(rng, 0, byLevel(level, [1, 2, 2])));
  const pick = Math.round(average * k + jitter(rng, byLevel(level, [12, 7, 4])));
  return { pick: Math.max(0, Math.min(MAX_PICK, pick)) };
}
