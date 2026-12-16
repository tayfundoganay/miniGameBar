import { describe, expect, it } from 'vitest';
import { MAX_SCORING_MS, TRIALS, average, delays, trialPoints } from '../src/games/refleks/logic';

describe('Refleks', () => {
  it('uses the same delays for the same seed, within a sane range', () => {
    expect(delays(9)).toEqual(delays(9));
    expect(delays(9)).not.toEqual(delays(10));
    expect(delays(9)).toHaveLength(TRIALS);
    for (const d of delays(123)) {
      expect(d).toBeGreaterThanOrEqual(1200);
      expect(d).toBeLessThanOrEqual(3800);
    }
  });

  it('scores faster reactions higher and punishes guesses', () => {
    expect(trialPoints(200)).toBeGreaterThan(trialPoints(300));
    expect(trialPoints(MAX_SCORING_MS + 50)).toBe(0);
    expect(trialPoints(null)).toBe(0);
    expect(trialPoints(40)).toBe(0); // anticipation, not reaction
  });

  it('averages only valid reactions', () => {
    expect(average([200, null, 300])).toBe(250);
    expect(average([null])).toBeNull();
  });
});
