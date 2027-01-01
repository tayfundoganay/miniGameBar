import { pick } from '../../core/rng';
import type { BotTurn } from '../../core/types';
import { best, byLevel } from '../botkit';
import { COPIES, MOVES, active, askable, blocksFor, canMove, type Kind, type Role, type SarayAction, type SarayState } from './logic';

/** How useful a person is to have at court. */
const WORTH: Record<Role, number> = { defterdar: 5, suikastci: 4, korsan: 3, valide: 2, elci: 1 };

export function sarayBot({ state: s, secret, me, level, rng }: BotTurn<SarayState>): SarayAction | null {
  const hand = secret as Role[] | null;
  if (!hand || !active(s).includes(me)) return null;
  const step = s.step;
  /** Copies of a person that can no longer be in somebody else's hand. */
  const seen = (r: Role) => hand.filter((x) => x === r).length + Object.values(s.lost).flat().filter((x) => x === r).length;
  const lies = (r: Role) => seen(r) >= COPIES || rng() < (seen(r) === COPIES - 1 ? 0.25 : byLevel(level, [0.1, 0.06, 0.06]));

  if (s.phase === 'turn') {
    if (s.turn !== me) return null;
    const rivals = active(s).filter((p) => p !== me);
    // The one closest to a coup, or with the most people.
    const strongest = best(rng, rivals, (p) => s.gold[p] + s.count[p] * 2 + rng())!;
    const move = (k: Kind, target?: string): SarayAction => ({ t: 'move', k, ...(target ? { target } : {}), s: step });
    if (canMove(s, me, 'darbe')) return move('darbe', strongest);
    const claim = (k: Kind, bluff: number) => canMove(s, me, k) && (hand.includes(MOVES[k].claim!) || (seen(MOVES[k].claim!) < COPIES && rng() < bluff));
    const rich = rivals.filter((p) => s.gold[p] >= 2);
    if (claim('suikast', 0.08)) return move('suikast', strongest);
    if (claim('vergi', 0.2)) return move('vergi');
    if (rich.length && claim('yagma', 0.12)) return move('yagma', pick(rng, rich));
    if (hand.includes('elci') && rng() < 0.6) return move('degisim');
    return move(rng() < 0.5 ? 'ihsan' : 'harclik');
  }

  if (s.phase === 'react' || s.phase === 'block') {
    if (!askable(s).includes(me) || s.passed.includes(me)) return null;
    if (s.phase === 'block') return { t: lies(s.blocker!.role) && (s.move!.by === me || seen(s.blocker!.role) >= COPIES) ? 'liar' : 'pass', s: step };
    const { k, target } = s.move!;
    const blocks = blocksFor(s, me);
    const own = blocks.find((r) => hand.includes(r));
    if (own && (target === me || rng() < 0.5)) return { t: 'block', role: own, s: step };
    const claimed = MOVES[k].claim;
    if (s.doubt && claimed && lies(claimed)) return { t: 'liar', s: step };
    const fake = blocks.find((r) => seen(r) < COPIES);
    if (target === me && fake && rng() < (k === 'suikast' ? 0.4 : 0.15)) return { t: 'block', role: fake, s: step };
    return { t: 'pass', s: step };
  }

  // Twins are worth less than two different people.
  const value = (roles: Role[]) => [...new Set(roles)].reduce((n, r) => n + WORTH[r], 0) + roles.length * 0.1;
  const all = hand.map((_, i) => i);
  if (s.phase === 'lose' && s.loser?.p === me) return { t: 'lose', i: best(rng, all, (i) => value(hand.filter((_, j) => j !== i)))!, s: step };
  if (s.phase === 'swap' && s.turn === me) {
    const sets = s.count[me] === 1 ? all.map((i) => [i]) : all.flatMap((i) => all.filter((j) => j > i).map((j) => [i, j]));
    return { t: 'keep', i: best(rng, sets, (set) => value(set.map((i) => hand[i])))!, s: step };
  }
  return null;
}
