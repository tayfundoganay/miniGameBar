import type { BotTurn } from '../../core/types';
import { best, byLevel } from '../botkit';
import { act, adjacentBoxes, edgeIndex, isOver, sides, type KutuAction, type KutuState } from './logic';

function openEdges(s: KutuState): KutuAction[] {
  const out: KutuAction[] = [];
  for (let r = 0; r <= s.h; r++) for (let c = 0; c < s.w; c++) if (s.hEdges[edgeIndex(s, { kind: 'h', r, c })] < 0) out.push({ kind: 'h', r, c });
  for (let r = 0; r < s.h; r++) for (let c = 0; c <= s.w; c++) if (s.vEdges[edgeIndex(s, { kind: 'v', r, c })] < 0) out.push({ kind: 'v', r, c });
  return out;
}

const touches = (s: KutuState, e: KutuAction, n: number) => adjacentBoxes(s, e).some(([r, c]) => sides(s, r, c) === n);

/** Boxes the next player can close in a row after this edge. */
function givenAway(s: KutuState, e: KutuAction): number {
  let t = act(s, s.seats[s.turn], e)!;
  let n = 0;
  for (;;) {
    const close = isOver(t) ? undefined : openEdges(t).find((x) => touches(t, x, 3));
    if (!close) return n;
    t = act(t, t.seats[t.turn], close)!;
    n += t.lastBoxes.length;
  }
}

export function kutuBot({ state: s, me, level, rng }: BotTurn<KutuState>): KutuAction | null {
  if (isOver(s) || s.seats[s.turn] !== me) return null;
  const open = openEdges(s);
  const closing = open.filter((e) => touches(s, e, 3));
  if (closing.length) return best(rng, closing, () => 0)!;
  const safe = open.filter((e) => !touches(s, e, 2));
  // A beginner sometimes does not see the third side.
  if (safe.length && rng() >= byLevel(level, [0.2, 0.05, 0])) return best(rng, safe, () => 0)!;
  return best(rng, open, (e) => -givenAway(s, e)) ?? null;
}
