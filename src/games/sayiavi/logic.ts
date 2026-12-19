import { createRng, shuffle } from '../../core/rng';

/** Grid side per level (Çaylak/Usta/Efsane). */
export const SIDES = [4, 5, 5];
/** Bonus for clearing a whole grid. */
export const BOARD_BONUS = 5;

/** Board `index` for `seed`: the numbers 1..n² in a shuffled grid, the same for everyone. */
export function board(seed: number, index: number, level = 1): number[] {
  const side = SIDES[level] ?? SIDES[1];
  const rng = createRng((seed ^ Math.imul(index + 11, 0x9e3779b1)) >>> 0);
  return shuffle(rng, Array.from({ length: side * side }, (_, i) => i + 1));
}

/** Efsane only: after each correct tap the numbers still to find swap places. */
export function reshuffles(level: number): boolean {
  return level >= 2;
}

/** Remaining numbers moved to new cells; found numbers stay where they are. */
export function reshuffle(cells: number[], found: number, seed: number, step: number): number[] {
  const rng = createRng((seed ^ Math.imul(step + 3, 0x27d4eb2f)) >>> 0);
  const open = cells.map((n, i) => (n > found ? i : -1)).filter((i) => i >= 0);
  const moved = shuffle(rng, open.map((i) => cells[i]));
  const out = cells.slice();
  open.forEach((cell, k) => (out[cell] = moved[k]));
  return out;
}

/** Score after finding `found` numbers on the current board, having cleared `boards` before. */
export function scoreOf(boards: number, found: number, level = 1): number {
  const side = SIDES[level] ?? SIDES[1];
  return boards * (side * side + BOARD_BONUS) + found;
}
