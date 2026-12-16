import { describe, expect, it } from 'vitest';
import { judge, question } from '../src/games/hizhesap/logic';

describe('Hız Hesap', () => {
  it('gives every player the same questions for the same seed', () => {
    const a = Array.from({ length: 40 }, (_, i) => question(1234, i));
    const b = Array.from({ length: 40 }, (_, i) => question(1234, i));
    expect(a).toEqual(b);
    expect(question(1, 0)).not.toEqual(question(2, 0));
  });

  it('only produces whole, positive answers that match the text', () => {
    for (let seed = 0; seed < 200; seed++) {
      for (let i = 0; i < 40; i++) {
        const q = question(seed, i);
        expect(Number.isInteger(q.answer)).toBe(true);
        expect(q.answer).toBeGreaterThan(0);
        const expr = q.text.replace('×', '*').replace('÷', '/').replace('−', '-');
        expect(Function(`return ${expr}`)()).toBe(q.answer);
      }
    }
  });

  it('judges typed input as soon as possible', () => {
    expect(judge('', 12)).toBe('pending');
    expect(judge('1', 12)).toBe('pending');
    expect(judge('12', 12)).toBe('correct');
    expect(judge('13', 12)).toBe('wrong');
    expect(judge('4', 5)).toBe('wrong');
    expect(judge('05', 5)).toBe('wrong');
  });
});
