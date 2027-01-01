import type { BotTurn } from '../../core/types';
import { byLevel } from '../botkit';
import { LEVELS, MAX_CATCH, active, type GolAction, type GolState } from './logic';

export function ortakGolBot({ state: s, me, level, rng }: BotTurn<GolState>): GolAction | null {
  if (s.phase !== 'pick' || s.picked.includes(me)) return null;
  const n = active(s).length;
  const growth = (LEVELS[s.level] ?? LEVELS[1]).growth;
  const last = s.round >= s.rounds;
  // What everyone may take so the lake grows back, and the most that cannot empty it if all do the same.
  const fair = (s.fish * (1 - 1 / growth)) / n;
  const most = Math.floor((s.fish - 1) / n);
  const greed = last ? Infinity : rng() < byLevel(level, [0.35, 0.25, 0.3]) ? 1 + Math.floor(rng() * 2) : 0;
  return { catch: Math.max(0, Math.min(MAX_CATCH, most, last ? MAX_CATCH : Math.round(fair) + greed)) };
}
