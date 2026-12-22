import { describe, expect, it } from 'vitest';
import { fittedWidth } from '../src/ui/fit';

describe('fittedWidth', () => {
  it('keeps the board when everything fits', () => {
    expect(fittedWidth(360, 360, 0)).toBe(360);
    expect(fittedWidth(360, 360, -50)).toBe(360);
  });
  it('takes the overflow off the height, whatever the shape', () => {
    expect(fittedWidth(360, 360, 60)).toBe(300);
    // 2:3 board: 60 px less height is 40 px less width.
    expect(fittedWidth(360, 540, 60)).toBe(320);
  });
  it('never makes the board too small to play on', () => {
    expect(fittedWidth(360, 360, 1000)).toBe(216);
  });
  it('ignores a board that is not laid out yet', () => {
    expect(fittedWidth(0, 0, 100)).toBe(0);
  });
});
