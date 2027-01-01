import type { BotTurn } from '../../core/types';
import { best, byLevel } from '../botkit';
import { active, partnerOf, type KazikAction, type KazikState } from './logic';

export function kazikBot({ state: s, me, level, rng }: BotTurn<KazikState>): KazikAction | null {
  const rivals = active(s).filter((p) => p !== me);
  if (!active(s).includes(me) || !rivals.length) return null;

  if (s.phase === 'deal') {
    const mine = s.hands[me];
    const agreed = mine && s.hands[mine] === me;
    // Someone holds out a hand: take it, unless they are known for their dagger.
    const offers = rivals.filter((p) => s.hands[p] === me && s.snakes[p] < 3);
    const trust = (p: string) => rng() * 2 - s.snakes[p];
    if (!agreed && offers.length) return { t: 'hand', to: best(rng, offers, trust)! };
    if (!mine && !s.ready.includes(me)) return { t: 'hand', to: best(rng, rivals, trust)! };
  }
  if (s.phase === 'intro' || s.phase === 'deal' || s.phase === 'reveal') return s.ready.includes(me) ? null : { t: 'ready' };

  if (s.phase !== 'move' || s.moved.includes(me)) return null;
  const partner = partnerOf(s.pacts, me);
  const richest = best(rng, rivals, (p) => s.gold[p] + rng())!;
  const last = s.round >= s.rounds;
  const r = rng();
  if (partner) {
    if (s.gold[partner] > 2 && r < byLevel(level, [0.1, 0.15, 0.2]) + (last ? 0.15 : 0)) return { t: 'move', move: { t: 'stab', target: partner } };
    if (s.shields[me] > 0 && r > 0.95 - s.snakes[partner] * 0.15) return { t: 'move', move: { t: 'shield' } };
    return { t: 'move', move: { t: 'share' } };
  }
  const ahead = rivals.every((p) => s.gold[me] >= s.gold[p]);
  if (s.shields[me] > 0 && r < (ahead ? 0.35 : 0.15)) return { t: 'move', move: { t: 'shield' } };
  if (s.gold[richest] > 2 && r > 0.7) return { t: 'move', move: { t: 'stab', target: richest } };
  return { t: 'move', move: { t: 'share' } };
}
