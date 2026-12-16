import { createRng } from '../../core/rng';

export const TRIALS = 6;
/** Reactions slower than this score nothing. */
export const MAX_SCORING_MS = 700;
/** Faster than humanly possible: counted as a guess (false start). */
export const MIN_HUMAN_MS = 100;

/** Wait before each "BAS!" signal, same for everyone in the room (ms). */
export function delays(seed: number): number[] {
  const rng = createRng(seed ^ 0x7e1e);
  return Array.from({ length: TRIALS }, () => Math.round(1200 + rng() * 2600));
}

/** Points for one reaction. False starts (null) score zero. */
export function trialPoints(reactionMs: number | null): number {
  if (reactionMs === null || reactionMs < MIN_HUMAN_MS) return 0;
  return Math.max(0, Math.round(MAX_SCORING_MS - reactionMs));
}

export function average(times: (number | null)[]): number | null {
  const ok = times.filter((t): t is number => t !== null);
  return ok.length ? Math.round(ok.reduce((a, b) => a + b, 0) / ok.length) : null;
}
