import { createRng, randInt } from '../../core/rng';

export interface Question {
  text: string;
  answer: number;
}

/**
 * Question `index` of the sequence for `seed`. Deterministic, so every player in
 * the room gets exactly the same questions. Difficulty grows with the index.
 */
/** Where the difficulty ramp starts and where it stops, per room level (Çaylak/Usta/Efsane). */
const RAMP = [
  { start: 0, cap: 1, every: 8 },
  { start: 0, cap: 4, every: 5 },
  { start: 2, cap: 5, every: 4 },
];

export function question(seed: number, index: number, roomLevel = 1): Question {
  const rng = createRng((seed ^ Math.imul(index + 1, 0x9e3779b1)) >>> 0);
  const ramp = RAMP[roomLevel] ?? RAMP[1];
  const level = Math.min(ramp.cap, ramp.start + Math.floor(index / ramp.every));
  const ops = level === 0 ? ['+', '-'] : level === 1 ? ['+', '-', '×'] : ['+', '-', '×', '÷'];
  const op = ops[randInt(rng, 0, ops.length - 1)];
  const big = [9, 20, 40, 75, 99, 150][level];
  switch (op) {
    case '+': {
      const a = randInt(rng, 2, big);
      const b = randInt(rng, 2, big);
      return { text: `${a} + ${b}`, answer: a + b };
    }
    case '-': {
      const a = randInt(rng, 3, big + 5);
      const b = randInt(rng, 1, a - 1);
      return { text: `${a} − ${b}`, answer: a - b };
    }
    case '×': {
      const a = randInt(rng, 2, level >= 5 ? 25 : level >= 3 ? 15 : 9);
      const b = randInt(rng, 2, 9 + level);
      return { text: `${a} × ${b}`, answer: a * b };
    }
    default: {
      const b = randInt(rng, 2, 9 + level);
      const answer = randInt(rng, 2, 9 + level);
      return { text: `${answer * b} ÷ ${b}`, answer };
    }
  }
}

export type InputVerdict = 'correct' | 'wrong' | 'pending';

/** Judges typed digits: correct as soon as it matches, wrong once it is as long as the answer. */
export function judge(typed: string, answer: number): InputVerdict {
  if (typed === '') return 'pending';
  if (Number(typed) === answer && typed === String(answer)) return 'correct';
  return typed.length >= String(answer).length ? 'wrong' : 'pending';
}
