import type { Rng } from '../core/rng';

/** Shared bits for the computer players (`bot.ts` of each game, see `core/bots.ts`). */

/** The item with the highest score; ties are broken at random. Undefined for an empty list. */
export function best<T>(rng: Rng, items: readonly T[], score: (item: T) => number): T | undefined {
  let top: T | undefined;
  let high = -Infinity;
  let ties = 0;
  for (const item of items) {
    const s = score(item);
    if (s > high) [top, high, ties] = [item, s, 1];
    else if (s === high && rng() < 1 / ++ties) top = item;
  }
  return top;
}

/** Random value in [-x, x], to make a bot less predictable. */
export const jitter = (rng: Rng, x: number) => (rng() * 2 - 1) * x;

/** One of three values by level; Kâbus plays like Efsane. */
export const byLevel = <T>(level: number, values: readonly [T, T, T]): T => values[Math.max(0, Math.min(2, level))];
