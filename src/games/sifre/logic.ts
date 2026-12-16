import { createRng, shuffle } from '../../core/rng';

/** Code length per room level (Çaylak/Usta/Efsane). */
export const CODE_LENGTHS = [3, 4, 5];
/** Guesses allowed per code before it is revealed and skipped. */
export const MAX_GUESSES = 10;
/** Round length per level: longer codes get more time. */
export const DURATIONS = [90, 120, 150];

export function codeLength(level: number): number {
  return CODE_LENGTHS[level] ?? CODE_LENGTHS[1];
}

/**
 * Secret code `index` for `seed`: distinct digits, the same for everyone in the
 * room. The first digit may be 0.
 */
export function secret(seed: number, index: number, level: number): string {
  const rng = createRng((seed ^ Math.imul(index + 3, 0x27d4eb2f)) >>> 0);
  return shuffle(rng, ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'])
    .slice(0, codeLength(level))
    .join('');
}

export interface Feedback {
  /** Right digit in the right place. */
  exact: number;
  /** Right digit in the wrong place. */
  near: number;
}

export function feedback(code: string, guess: string): Feedback {
  let exact = 0;
  let near = 0;
  for (let i = 0; i < guess.length; i++) {
    if (code[i] === guess[i]) exact++;
    else if (code.includes(guess[i])) near++;
  }
  return { exact, near };
}

/** A guess must have exactly `length` distinct digits. */
export function isValidGuess(guess: string, length: number): boolean {
  return guess.length === length && /^\d+$/.test(guess) && new Set(guess).size === length;
}

/** Points for cracking a code with `guesses` tries: fewer tries, more points (3-12). */
export function crackPoints(guesses: number): number {
  return Math.max(3, 13 - guesses);
}

export interface Attempt {
  guess: string;
  fb: Feedback;
}

export interface SifreProgress {
  /** Index of the current code in the shared sequence. */
  index: number;
  attempts: Attempt[];
  score: number;
  cracked: number;
}

export function initialProgress(): SifreProgress {
  return { index: 0, attempts: [], score: 0, cracked: 0 };
}

export type GuessOutcome = 'invalid' | 'repeat' | 'miss' | 'cracked' | 'failed';

/**
 * Applies one guess. Cracking banks points and moves to the next code; running
 * out of guesses moves on without points.
 */
export function guess(
  seed: number,
  level: number,
  p: SifreProgress,
  g: string,
): { progress: SifreProgress; outcome: GuessOutcome; code: string; points: number } {
  const code = secret(seed, p.index, level);
  if (!isValidGuess(g, code.length)) return { progress: p, outcome: 'invalid', code, points: 0 };
  if (p.attempts.some((a) => a.guess === g)) return { progress: p, outcome: 'repeat', code, points: 0 };
  const fb = feedback(code, g);
  const attempts = [...p.attempts, { guess: g, fb }];
  if (fb.exact === code.length) {
    const points = crackPoints(attempts.length);
    return {
      progress: { index: p.index + 1, attempts: [], score: p.score + points, cracked: p.cracked + 1 },
      outcome: 'cracked',
      code,
      points,
    };
  }
  if (attempts.length >= MAX_GUESSES) {
    return { progress: { ...p, index: p.index + 1, attempts: [] }, outcome: 'failed', code, points: 0 };
  }
  return { progress: { ...p, attempts }, outcome: 'miss', code, points: 0 };
}
