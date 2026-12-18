import { describe, expect, it } from 'vitest';
import { resolveTheme, seasonOf } from '../src/ui/theme';

describe('seasonal theme', () => {
  it('picks the season from the month', () => {
    expect(seasonOf(new Date(2026, 11, 18))).toBe('kis');
    expect(seasonOf(new Date(2027, 1, 28))).toBe('kis');
    expect(seasonOf(new Date(2027, 2, 1))).toBe('ilkbahar');
    expect(seasonOf(new Date(2027, 5, 1))).toBe('yaz');
    expect(seasonOf(new Date(2027, 7, 31))).toBe('yaz');
    expect(seasonOf(new Date(2027, 8, 1))).toBe('sonbahar');
    expect(seasonOf(new Date(2027, 10, 30))).toBe('sonbahar');
  });

  it('keeps a fixed choice and follows the date for "oto"', () => {
    expect(resolveTheme('yaz', new Date(2026, 11, 18))).toBe('yaz');
    expect(resolveTheme('oto', new Date(2027, 3, 10))).toBe('ilkbahar');
  });
});
