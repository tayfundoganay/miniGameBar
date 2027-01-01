import type { BotTurn } from '../../core/types';
import { byLevel, jitter } from '../botkit';
import { calories, type AlmaAction, type AlmaState } from './logic';

export function almayayimBot({ state: s, me, level, rng }: BotTurn<AlmaState>): AlmaAction | null {
  if (s.phase === 'summary') return s.gone.includes(me) || s.ready.includes(me) ? null : { t: 'ready' };
  if (s.phase !== 'turn' || s.turn !== me) return null;
  const m = s.move;
  const left = s.excuses[me];
  if (left <= 0) return { t: 'take', m };
  const extra = (p: string) => calories([...s.taken[p], s.plate]) - calories(s.taken[p]);
  const cost = extra(me) - s.pot;
  const live = s.players.filter((p) => !s.gone.includes(p) && p !== me);
  // Nobody else can use this plate: let it collect excuses for another round.
  if (level > 0 && extra(me) <= 0 && s.pot < live.length * 1.5 && left > 2 && live.every((p) => extra(p) - s.pot > 10)) return { t: 'pass', m };
  const limit = (left <= 3 ? 9 : 4) + jitter(rng, byLevel(level, [5, 3, 1.5]));
  return { t: cost <= limit ? 'take' : 'pass', m };
}
