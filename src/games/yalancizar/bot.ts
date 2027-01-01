import type { BotTurn } from '../../core/types';
import { best, byLevel, jitter } from '../botkit';
import { isRaise, lowestFace, totalDice, type YalanciZarAction, type YalanciZarSecret, type YalanciZarState } from './logic';

/** Chance that at least `k` of `n` dice show a wanted face. */
function atLeast(k: number, n: number, p: number): number {
  let sum = 0;
  let term = (1 - p) ** n;
  for (let i = 0; i <= n; i++) {
    if (i >= k) sum += term;
    term *= ((n - i) / (i + 1)) * (p / (1 - p));
  }
  return sum;
}

export function yalanciZarBot({ state: s, secret, me, level, rng }: BotTurn<YalanciZarState>): YalanciZarAction | null {
  if (s.phase === 'reveal') {
    const asked = !s.gone.includes(me) && (s.counts[me] > 0 || s.reveal?.out === me);
    return asked && !s.ready.includes(me) ? { t: 'next' } : null;
  }
  const mine = (secret as YalanciZarSecret | null)?.dice;
  if (s.phase !== 'bid' || s.turn !== me || !mine) return null;
  const hidden = totalDice(s) - mine.length;
  const p = s.jokers ? 1 / 3 : 1 / 6;
  const own = (f: number) => mine.filter((d) => d === f || (s.jokers && d === 1)).length;
  const holds = (q: number, f: number) => atLeast(q - own(f), hidden, p);

  // Now and then it talks up a face it does not have.
  const bluff = rng() < 0.18 ? lowestFace(s) + Math.floor(rng() * (7 - lowestFace(s))) : 0;
  const from = s.bid?.q ?? 1;
  const raises: { q: number; f: number }[] = [];
  for (let q = from; q <= from + (s.bid ? 1 : 2); q++) for (let f = lowestFace(s); f <= 6; f++) if (isRaise(s, q, f)) raises.push({ q, f });
  const noise = byLevel(level, [0.2, 0.1, 0.05]);
  const score = (r: { q: number; f: number }) => holds(r.q, r.f) + (r.f === bluff ? 0.35 : 0) + (s.bid ? 0 : r.q * 0.12);
  const raise = best(rng, raises, (r) => score(r) + jitter(rng, noise));
  if (s.bid) {
    const truth = holds(s.bid.q, s.bid.f);
    if (s.exact && s.counts[me] < s.start && truth - holds(s.bid.q + 1, s.bid.f) > 0.5) return { t: 'tam' };
    if (!raise || 1 - truth + jitter(rng, noise) > score(raise)) return { t: 'yalan' };
  }
  return raise ? { t: 'bid', ...raise } : null;
}
