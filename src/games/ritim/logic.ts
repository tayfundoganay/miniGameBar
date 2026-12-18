import { createRng } from '../../core/rng';

/**
 * Ritim Taklidi: watch (and hear) a rhythm, then tap it back. Only the gaps
 * between taps count, so you can start whenever you like. Same patterns for
 * everyone (same seed).
 */

export const PATTERNS = 6;
export const PATTERN_MAX = 100;

const LEVELS = [
  { min: 4, max: 5, unit: 500, mults: [1, 2], tol: 0.45 },
  { min: 5, max: 7, unit: 300, mults: [1, 2, 3], tol: 0.35 },
  { min: 6, max: 8, unit: 250, mults: [1, 2, 3], tol: 0.25 },
];
export const levelOf = (level: number) => LEVELS[level] ?? LEVELS[1];

/** A pattern is the list of gaps (ms) between its beats: n beats have n - 1 gaps. */
export function patterns(seed: number, level = 1): number[][] {
  const rng = createRng(seed ^ 0x5717a);
  const l = levelOf(level);
  return Array.from({ length: PATTERNS }, (_, i) => {
    // Patterns grow a little as the round goes on.
    const beats = Math.min(l.max, l.min + Math.floor((i * (l.max - l.min + 1)) / PATTERNS));
    const gaps = Array.from({ length: beats - 1 }, () => l.unit * l.mults[Math.floor(rng() * l.mults.length)]);
    // Never a perfectly even beat: that would be too easy.
    if (gaps.every((g) => g === gaps[0])) gaps[Math.floor(rng() * gaps.length)] = l.unit * (gaps[0] === l.unit ? 2 : 1);
    return gaps;
  });
}

/** Gaps between the player's taps (ms). */
export const gapsOf = (taps: number[]) => taps.slice(1).map((t, i) => t - taps[i]);

/**
 * Points for one attempt: average relative error per gap (missing gaps count
 * as fully wrong), turned into 0-100 by the level's tolerance.
 */
export function attemptPoints(pattern: number[], taps: number[], level = 1): number {
  if (pattern.length === 0) return 0;
  const made = gapsOf(taps);
  let err = 0;
  for (let i = 0; i < pattern.length; i++) {
    err += i < made.length ? Math.min(1, Math.abs(made[i] - pattern[i]) / pattern[i]) : 1;
  }
  const mean = err / pattern.length;
  return Math.max(0, Math.round(PATTERN_MAX * (1 - mean / levelOf(level).tol)));
}

export const DURATIONS = [85, 100, 100];
