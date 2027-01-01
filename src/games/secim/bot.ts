import type { BotTurn } from '../../core/types';
import { byLevel } from '../botkit';
import type { SecimAction, SecimState } from './logic';

export function secimBot({ state: s, me, level, rng }: BotTurn<SecimState>): SecimAction | null {
  if (s.phase !== 'pick' || s.ready.includes(me)) return null;
  // Fight for some of the cities only, the big ones more often; a city already held is cheaper to keep.
  const want = s.cities
    .map((c, i) => ({ i, w: c.votes * (0.5 + rng()) * (s.holder[i] === me ? 1.25 : 1) }))
    .sort((a, b) => b.w - a.w)
    .slice(0, byLevel(level, [5, 4, 3]));
  const total = want.reduce((n, x) => n + x.w, 0);
  const spend = s.cities.map(() => 0);
  let left = s.budget[me] ?? 0;
  for (const x of want) {
    const v = Math.min(left, Math.floor(((s.budget[me] ?? 0) * x.w) / total));
    spend[x.i] = v;
    left -= v;
  }
  spend[want[0].i] += left;
  return { spend };
}
