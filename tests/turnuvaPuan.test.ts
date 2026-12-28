import { describe, expect, it } from 'vitest';
import { gamesWon, standings, type Tournament } from '../src/core/tournament';

const run = (...games: Record<string, number>[]): Tournament => {
  const points: Record<string, number> = {};
  for (const g of games) for (const [id, n] of Object.entries(g)) points[id] = (points[id] ?? 0) + n;
  return { gameIds: [], order: [], index: 0, reserve: [], startedAt: 0, points, history: games.map((p, i) => ({ gameId: `g${i}`, roundId: i, points: p })) };
};

describe('turnuvada eşit puan', () => {
  it('goes to the player who won more games', () => {
    // a: 10 + 4 + 7 = 21 with one win; b: 7 + 7 + 7 = 21 with none... c wins the other two.
    const t = run({ a: 10, b: 7, c: 1 }, { a: 4, b: 7, c: 10 }, { a: 7, b: 7, c: 10 });
    expect(t.points).toEqual({ a: 21, b: 21, c: 21 });
    expect(standings(t, ['a', 'b', 'c'])).toEqual([['c'], ['a'], ['b']]);
  });

  it('stays a tie when wins are equal too, and points always come first', () => {
    const t = run({ a: 10, b: 7 }, { a: 7, b: 10 });
    expect(standings(t, ['a', 'b'])).toEqual([['a', 'b']]);
    const u = run({ a: 10, b: 9, c: 1 }, { a: 1, b: 9, c: 10 });
    expect(standings(u, ['a', 'b', 'c'])[0]).toEqual(['b']);
  });

  it('a game everyone tied is a win for nobody', () => {
    expect(gamesWon(run({ a: 8, b: 8 }), 'a')).toBe(0);
    expect(gamesWon(run({ a: 9, b: 9, c: 3 }), 'a')).toBe(1);
  });
});
