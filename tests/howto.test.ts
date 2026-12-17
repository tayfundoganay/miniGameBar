import { describe, expect, it } from 'vitest';
import { GAMES } from '../src/games/registry';

describe('nasıl oynanır açıklamaları', () => {
  it.each(GAMES.map((g) => [g.id, g] as const))('%s kısa ve eksiksiz bir açıklamaya sahip', (_id, g) => {
    const h = g.howTo;
    expect(h.goal.trim().length).toBeGreaterThan(10);
    expect(h.win.trim().length).toBeGreaterThan(10);
    expect(h.steps.length).toBeGreaterThanOrEqual(1);
    expect(h.steps.length).toBeLessThanOrEqual(4);
    // Kısa ve okunur kalsın.
    for (const line of [h.goal, h.win, ...h.steps, ...(h.tip ? [h.tip] : [])]) {
      expect(line.trim()).not.toBe('');
      expect(line.length).toBeLessThanOrEqual(130);
    }
  });
});
