import { describe, expect, it } from 'vitest';
import { explainPoints, gamePoints } from '../src/core/scoring';
import { teamResult } from '../src/core/teams';

describe('puan dökümü', () => {
  it('explains every line of the result with the number that was paid', () => {
    const r = { ranking: [['a'], ['b'], ['c'], ['d']], scores: { a: 30, b: 27, c: 3 } };
    const pts = gamePoints(r.ranking, 1.2, r.scores);
    const say = (id: string) => explainPoints(r, id, 1.2, pts[id]);
    expect(say('a')).toBe('kazandı: 10 ×1,2 = 12');
    expect(say('b')).toBe('1 + 6 × 27/30 = 6,4 ×1,2 = 8');
    expect(say('c')).toBe('1 + 6 × 3/30 = 1,6 ×1,2 = 2');
    expect(say('d')).toBe('oyundan ayrıldı: 1 ×1,2 = 1');
    expect(explainPoints({ ranking: [['a'], ['b'], ['c']] }, 'b', 1, 7)).toBe('sıralama puanı: 7');
    const draw = { ranking: [['a', 'b']], scores: { a: 5, b: 5 } };
    expect(explainPoints(draw, 'a', 1, 9)).toBe('ilk sırada berabere: 8,5 ≈ 9');
    const teams = [['a', 'c'], ['b', 'd']];
    const t = teamResult(teams, [6, 3]);
    expect(explainPoints(t, 'a', 1, 10, teams)).toBe('takım kazandı: 10');
    expect(explainPoints(t, 'd', 1, 4, teams)).toBe('takım 1 + 6 × 3/6 = 4');
  });
});
