import type { BotTurn } from '../../core/types';
import { best, byLevel, jitter } from '../botkit';
import { SPOTS, autoMove, tips, value, type TeraziAction, type TeraziState } from './logic';

const options = (hand: number[]): TeraziAction[] => [...new Set(hand)].flatMap((w) => SPOTS.map((pos) => ({ w, pos })));

export function teraziBot({ state: s, me, level, rng }: BotTurn<TeraziState>): TeraziAction | null {
  if (s.phase !== 'play' || s.seats[s.turn] !== me) return null;
  const hand = s.hands[me];
  const safe = options(hand).filter((m) => !tips(s, m.w, m.pos));
  if (!safe.length) return autoMove(s, me);
  // The next player with weights left.
  const rivals = s.seats.map((_, k) => s.seats[(s.turn + 1 + k) % s.seats.length]).filter((p) => p !== me && !s.gone.includes(p) && s.hands[p]?.length);
  return best(rng, safe, (m) => {
    const after = { limit: s.limit, board: [...s.board, { ...m, by: me }] };
    const left = hand.slice();
    left.splice(left.indexOf(m.w), 1);
    const canStay = (weights: number[]) => options(weights).filter((x) => !tips(after, x.w, x.pos)).length;
    const trap = rivals[0] && canStay(s.hands[rivals[0]]) === 0 ? 20 : 0;
    const stuck = left.length && canStay(left) < 4 ? 4 : 0;
    return value(m.w, m.pos) + byLevel(level, [0, 1, 1]) * (trap - stuck) + jitter(rng, byLevel(level, [5, 2, 0.5]));
  })!;
}
