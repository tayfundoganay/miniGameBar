import { createRng } from '../../core/rng';

/**
 * İç Saat: count a target time in your head. Tap once to start, the screen
 * goes dark, tap again when you think the time is up. The closer, the more
 * points. Same targets for everyone (same seed).
 */

export const TRIALS = 6;
export const TRIAL_MAX = 100;

/** Per level: target range (ms), tolerance window (ms) and whether the screen flickers to distract. */
const LEVELS = [
  { min: 2000, max: 5000, window: 1200, distract: false },
  { min: 3000, max: 8000, window: 900, distract: false },
  { min: 5000, max: 12000, window: 700, distract: true },
];
export const levelOf = (level: number) => LEVELS[level] ?? LEVELS[1];

/** Target durations in ms, rounded to 100 ms so they read nicely (e.g. 7,3 sn). */
export function targets(seed: number, level = 1): number[] {
  const rng = createRng(seed ^ 0x1c5a47);
  const l = levelOf(level);
  return Array.from({ length: TRIALS }, () => Math.round((l.min + rng() * (l.max - l.min)) / 100) * 100);
}

/** Points for one attempt: full points when exact, nothing beyond the window. */
export function trialPoints(targetMs: number, actualMs: number, level = 1): number {
  const err = Math.abs(actualMs - targetMs);
  const w = levelOf(level).window;
  return Math.max(0, Math.round(TRIAL_MAX * (1 - err / w)));
}

export const formatSec = (ms: number) => (ms / 1000).toFixed(1).replace('.', ',');

/** Round length per level: every trial at its longest plus room to read results. */
export const DURATIONS = [55, 85, 120];
