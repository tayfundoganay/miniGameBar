import { describe, expect, it } from 'vitest';
import { MAX_GUESSES, codeLength, crackPoints, feedback, guess, initialProgress, isValidGuess, secret } from '../src/games/sifre/logic';

describe('şifre kırıcı', () => {
  it('codes are deterministic, distinct digits and sized by level', () => {
    for (const lvl of [0, 1, 2]) {
      for (let i = 0; i < 30; i++) {
        const c = secret(77, i, lvl);
        expect(c).toBe(secret(77, i, lvl));
        expect(c).toHaveLength(codeLength(lvl));
        expect(new Set(c).size).toBe(c.length);
      }
    }
    expect(secret(77, 0, 1)).not.toBe(secret(78, 0, 1));
  });

  it('feedback counts exact and near digits', () => {
    expect(feedback('1234', '1234')).toEqual({ exact: 4, near: 0 });
    expect(feedback('1234', '4321')).toEqual({ exact: 0, near: 4 });
    expect(feedback('1234', '1567')).toEqual({ exact: 1, near: 0 });
    expect(feedback('1234', '5136')).toEqual({ exact: 1, near: 1 });
    expect(feedback('0912', '9876')).toEqual({ exact: 0, near: 1 });
  });

  it('validates guesses', () => {
    expect(isValidGuess('0123', 4)).toBe(true);
    expect(isValidGuess('0113', 4)).toBe(false);
    expect(isValidGuess('012', 4)).toBe(false);
    expect(isValidGuess('01a3', 4)).toBe(false);
  });

  it('cracking banks points and moves on; repeats are ignored', () => {
    const seed = 5;
    let p = initialProgress();
    const code = secret(seed, 0, 1);
    const wrong = code.split('').reverse().join('') === code ? '9876' : code.split('').reverse().join('');
    let r = guess(seed, 1, p, wrong);
    expect(r.outcome).toBe('miss');
    p = r.progress;
    expect(guess(seed, 1, p, wrong).outcome).toBe('repeat');
    r = guess(seed, 1, p, code);
    expect(r.outcome).toBe('cracked');
    expect(r.points).toBe(crackPoints(2));
    expect(r.progress).toMatchObject({ index: 1, cracked: 1, score: crackPoints(2), attempts: [] });
  });

  it('running out of guesses reveals the code and moves on without points', () => {
    const seed = 9;
    const code = secret(seed, 0, 0);
    let p = initialProgress();
    const pool = ['012', '345', '678', '901', '234', '567', '890', '123', '456', '789', '102', '304'].filter((g) => g !== code);
    let last;
    for (let k = 0; k < MAX_GUESSES; k++) {
      last = guess(seed, 0, p, pool[k]);
      p = last.progress;
    }
    expect(last!.outcome).toBe('failed');
    expect(last!.code).toBe(code);
    expect(p).toMatchObject({ index: 1, score: 0, cracked: 0 });
  });

  it('points shrink with more guesses but never below 3', () => {
    expect(crackPoints(1)).toBe(12);
    expect(crackPoints(5)).toBe(8);
    expect(crackPoints(10)).toBe(3);
  });
});
