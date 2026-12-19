import { createRng, shuffle } from '../../core/rng';

/** Board size per level (Çaylak/Usta/Efsane): columns × rows. */
export const SIZES: [number, number][] = [
  [4, 3],
  [4, 4],
  [5, 4],
];
export const PAIR_POINTS = 2;
export const BOARD_BONUS = 5;
/** Mismatched cards stay open this long before they flip back. */
export const PEEK_MS = 650;

const ICONS = [
  '🍎', '🍋', '🍇', '🍉', '🍒', '🥝', '🍑', '🥥', '🌶️', '🥕', '🍄', '🌵', '🌻', '🍀', '🐙', '🦊',
  '🐸', '🐼', '🦄', '🐝', '🐢', '🦀', '⚽', '🎲', '🎸', '🚀', '⭐', '🌙', '🔥', '💎', '🎈', '👑',
];

/** Board `index` for `seed`: pairs of icons in a shuffled grid, the same for everyone. */
export function deal(seed: number, index: number, level = 1): string[] {
  const [c, r] = SIZES[level] ?? SIZES[1];
  const rng = createRng((seed ^ Math.imul(index + 5, 0x7feb352d)) >>> 0);
  const icons = shuffle(rng, ICONS).slice(0, (c * r) / 2);
  return shuffle(rng, [...icons, ...icons]);
}

/** Score after `boards` cleared boards and `pairs` pairs on the current one. */
export function scoreOf(boards: number, pairs: number, level = 1): number {
  const [c, r] = SIZES[level] ?? SIZES[1];
  return boards * ((c * r) / 2 * PAIR_POINTS + BOARD_BONUS) + pairs * PAIR_POINTS;
}
