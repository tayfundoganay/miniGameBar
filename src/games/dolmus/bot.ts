import type { BotTurn } from '../../core/types';
import { best, byLevel, jitter } from '../botkit';
import { SEATS, active, busFare, busFor, cheapest, topCard, type DolmusAction, type DolmusSecret, type DolmusState } from './logic';

export function dolmusBot({ state: s, secret, me, level, rng }: BotTurn<DolmusState>): DolmusAction | null {
  if (s.gone.includes(me)) return null;
  if (s.phase === 'summary') return s.ready.includes(me) ? null : { t: 'ready' };
  if (s.phase === 'choose') return s.queue[0]?.p === me ? { t: 'bus', bus: cheapest(s.buses) } : null;
  const mine = secret as DolmusSecret | null;
  if (s.phase !== 'pick' || s.picked.includes(me) || !mine) return null;
  const others = active(s).length - 1;
  const top = topCard(s.level, s.players.length);
  // Fare each passenger will probably cost.
  const cost = (card: number) => {
    const b = busFor(s.buses, card);
    if (b < 0) return busFare(s.buses[cheapest(s.buses)]) * 0.9 + 1;
    const bus = s.buses[b];
    if (bus.length >= SEATS) return busFare(bus);
    const gap = card - bus[bus.length - 1] - 1;
    const boardBefore = (others * gap * 1.6) / top;
    const room = SEATS - bus.length;
    return busFare(bus) * Math.min(1, Math.max(0, boardBefore - room + 1) * 0.5 + (gap && room <= others ? 0.05 * gap ** 0.5 : 0));
  };
  const card = best(rng, mine.cards, (c) => -cost(c) + jitter(rng, byLevel(level, [3, 1, 0.3])));
  return card === undefined ? null : { t: 'pick', card };
}
