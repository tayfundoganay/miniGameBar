import { describe, expect, it } from 'vitest';
import { addToTally } from '../src/core/roomState';

describe('oda karnesi', () => {
  it('counts games, wins and points; draws are no win', () => {
    let t = addToTally(undefined, [['a'], ['b']], { a: 10, b: 4 });
    t = addToTally(t, [['a', 'b']], { a: 9, b: 9 });
    expect(t).toEqual({ a: { played: 2, won: 1, points: 19 }, b: { played: 2, won: 0, points: 13 } });
  });
  it('leaves runs alone out', () => {
    expect(addToTally({}, [['a']], { a: 10 })).toEqual({});
  });
});
