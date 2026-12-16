import { createRng } from '../../core/rng';

export const TRIALS = 6;
/** Reactions slower than this score nothing. */
export const MAX_SCORING_MS = 700;
/** Faster than humanly possible: counted as a guess (false start). */
export const MIN_HUMAN_MS = 100;

/** Per room level (Çaylak/Usta/Efsane): wait range before the signal and the scoring window. */
const LEVELS = [
  { minWait: 1500, spread: 2000, window: 900 },
  { minWait: 1200, spread: 2600, window: MAX_SCORING_MS },
  { minWait: 600, spread: 4000, window: 500 },
];
const levelOf = (level: number) => LEVELS[level] ?? LEVELS[1];

/** Reactions slower than this score nothing, at a room level. */
export function scoringWindow(level = 1): number {
  return levelOf(level).window;
}

/** Wait before each "BAS!" signal, same for everyone in the room (ms). */
export function delays(seed: number, level = 1): number[] {
  const rng = createRng(seed ^ 0x7e1e);
  const l = levelOf(level);
  return Array.from({ length: TRIALS }, () => Math.round(l.minWait + rng() * l.spread));
}

/** Points for one reaction. False starts (null) score zero. */
export function trialPoints(reactionMs: number | null, level = 1): number {
  if (reactionMs === null || reactionMs < MIN_HUMAN_MS) return 0;
  return Math.max(0, Math.round(scoringWindow(level) - reactionMs));
}

export function average(times: (number | null)[]): number | null {
  const ok = times.filter((t): t is number => t !== null);
  return ok.length ? Math.round(ok.reduce((a, b) => a + b, 0) / ok.length) : null;
}
