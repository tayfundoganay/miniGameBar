import { createRng, randInt } from '../../core/rng';

export interface Question {
  text: string;
  answer: number;
}

/**
 * Question `index` of the sequence for `seed`. Deterministic, so every player in
 * the room gets exactly the same questions. Difficulty grows with the index.
 */
export function question(seed: number, index: number): Question {
  const rng = createRng((seed ^ Math.imul(index + 1, 0x9e3779b1)) >>> 0);
  const level = Math.min(4, Math.floor(index / 5));
  const ops = level === 0 ? ['+', '-'] : level === 1 ? ['+', '-', '×'] : ['+', '-', '×', '÷'];
  const op = ops[randInt(rng, 0, ops.length - 1)];
  const big = [9, 20, 40, 75, 99][level];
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
      const a = randInt(rng, 2, level >= 3 ? 15 : 9);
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
