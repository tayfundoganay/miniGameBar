import { describe, expect, it } from 'vitest';
import { coopPoints, gamePoints, performancePoints, placeValues, placementPoints, teamPoints } from '../src/core/scoring';
import { teamResult } from '../src/core/teams';

describe('puan dağılımı', () => {
  it('keeps the same 10 → 7 gap between winning and second place for any player count', () => {
    for (let n = 3; n <= 12; n++) {
      const v = placeValues(n);
      expect(v[0]).toBe(10);
      expect(v[1]).toBe(7);
      expect(v[n - 1]).toBe(1);
      // Strictly falling: a better place always pays more.
      for (let i = 1; i < n; i++) expect(v[i]).toBeLessThan(v[i - 1]);
    }
    expect(placeValues(2)).toEqual([10, 1]);
    expect(placeValues(1)).toEqual([10]);
  });

  it('no longer pays 2nd of 8 almost like a win in elimination games', () => {
    const ranking = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map((p) => [p]);
    const pts = placementPoints(ranking);
    expect(pts.a).toBe(10);
    expect(pts.b).toBe(7);
    expect(pts.h).toBe(1);
  });

  it('a draw is worth less than a win and more than a loss', () => {
    // Pure win/lose game (Dörtle): half a win.
    expect(placementPoints([['a', 'b']])).toEqual({ a: 5.5, b: 5.5 });
    // Game with scores: between a narrow loss (7) and a win (10).
    expect(performancePoints([['a', 'b']], { a: 12, b: 12 })).toEqual({ a: 8.5, b: 8.5 });
    // Everyone tied on zero no longer gives everyone a full win.
    const all = placementPoints([['a', 'b', 'c', 'd']]);
    expect(all.a).toBeLessThan(7);
  });

  it('shares a 3-way win by averaging the covered places', () => {
    expect(performancePoints([['a', 'b', 'c'], ['d']], { a: 5, b: 5, c: 5, d: 1 })).toMatchObject({ a: 8, b: 8, c: 8 });
  });

  it('never pays a lower place more than a higher one, ties included', () => {
    const pts = performancePoints([['a', 'b'], ['c'], ['d']], { a: 10, b: 10, c: 10, d: 2 });
    expect(pts.a).toBeGreaterThanOrEqual(pts.c);
    expect(pts.c).toBeGreaterThanOrEqual(pts.d);
  });

  it('scores a team game as two players, so the winning team is not a tie', () => {
    const teams = [['a', 'c', 'e'], ['b', 'd', 'f']];
    const win = teamResult(teams, [6, 3]);
    expect(gamePoints(win.ranking, 1, win.scores, teams)).toEqual({ a: 10, c: 10, e: 10, b: 4, d: 4, f: 4 });
    // A drawn team game pays the draw, not a win for everyone.
    const draw = teamResult(teams, [4, 4]);
    expect(gamePoints(draw.ranking, 1, draw.scores, teams)).toEqual({ a: 9, b: 9, c: 9, d: 9, e: 9, f: 9 });
    // 0 - 0 has no usable score: half a win each.
    const nil = teamResult(teams, [0, 0]);
    expect(teamPoints(nil.ranking, teams, nil.scores).a).toBe(5.5);
  });

  it('a team member who left gets 1 while the rest of the team keeps its points', () => {
    const teams = [['a', 'c'], ['b', 'd']];
    const r = teamResult(teams, [5, 2], ['c']);
    const pts = gamePoints(r.ranking, 1, r.scores, teams);
    expect(pts.a).toBe(10);
    expect(pts.c).toBe(1);
    expect(pts.b).toBe(3);
  });

  it('a co-op team is paid for its success, not for ranking team-mates', () => {
    const r = { ranking: [['a'], ['b', 'c']], scores: { a: 9, b: 8, c: 8 } };
    expect(coopPoints(r, 1)).toEqual({ a: 10, b: 9, c: 9 });
    expect(coopPoints(r, 0.5)).toEqual({ a: 6, b: 5, c: 5 });
    expect(coopPoints(r, 0)).toEqual({ a: 2, b: 1, c: 1 });
    // Tied on top: no star. A player who left gets 1.
    expect(coopPoints({ ranking: [['a', 'b'], ['c']], scores: { a: 5, b: 5 } }, 1)).toEqual({ a: 9, b: 9, c: 1 });
  });

  it('a team that walked out entirely loses', () => {
    const teams = [['a', 'c'], ['b', 'd']];
    const r = teamResult(teams, [1, 5], ['b', 'd']);
    const pts = gamePoints(r.ranking, 1, r.scores, teams);
    expect(pts.a).toBe(10);
    expect(pts.b).toBe(1);
  });
});
