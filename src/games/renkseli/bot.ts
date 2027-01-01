import type { BotTurn } from '../../core/types';
import { best, byLevel, jitter } from '../botkit';
import { COLORS, act, allowedColors, preview, type SelAction, type SelState } from './logic';

export function renkSeliBot({ state: s, me, level, rng }: BotTurn<SelState>): SelAction | null {
  if (s.over || s.seats[s.turn] !== me) return null;
  const seat = s.turn;
  const all = Array.from({ length: COLORS }, (_, c) => c);
  const color = best(rng, allowedColors(s), (c) => {
    const gain = preview(s, seat, c);
    if (level === 0) return gain + jitter(rng, 2);
    // What this colour opens up for the turn after.
    const then = act(s, me, { color: c })!;
    return gain + byLevel(level, [0, 0.5, 0.8]) * Math.max(...all.map((d) => preview(then, seat, d))) + jitter(rng, 0.5);
  });
  return color === undefined ? null : { color };
}
