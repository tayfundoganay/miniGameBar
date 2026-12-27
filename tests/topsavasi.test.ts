import { describe, expect, it } from 'vitest';
import { createRng } from '../src/core/rng';
import { teamProblem } from '../src/core/teams';
import { topSavasi } from '../src/games/top';
import { AIM_MS, DUEL_SHOTS, FLY_MS, HP, W, act, drop, fire, fly, groundAt, initTeams, makeGround, result, tick, type TopState } from '../src/games/top/logic';

const T = 1_000_000;
const start = (level = 1) => initTeams([['a', 'c'], ['b', 'd']], createRng(5), level, T);

describe('top savaşı', () => {
  it('builds a mirrored field and alternates teams', () => {
    const g = makeGround(createRng(9));
    expect(g.length).toBe(W + 1);
    for (let x = 0; x <= W; x++) expect(g[x]).toBe(g[W - x]);
    const s = start();
    expect(s.seq).toEqual(['a', 'b', 'c', 'd']);
    expect(s.turn).toBe('a');
    expect(s.cannons.a.team).toBe(0);
    expect(s.cannons.b.x).toBe(W - s.cannons.a.x);
  });

  it('only the player on turn can fire, and the turn passes after the flight', () => {
    let s = start(0);
    expect(act(s, 'b', { t: 'fire', angle: 45, power: 60 }, T)).toBeNull();
    s = act(s, 'a', { t: 'fire', angle: 45, power: 60 }, T)!;
    expect(s.phase).toBe('fly');
    expect(s.last!.path.length).toBeGreaterThan(3);
    s = tick(s, T + FLY_MS);
    expect(s.phase).toBe('aim');
    expect(s.turn).toBe('b');
  });

  it('can reach the other side at full power', () => {
    const s = start(0);
    const far = fly(s, 'a', 45, 100, 0).path;
    expect(far[far.length - 1][0]).toBeGreaterThan(W * 0.8);
  });

  it('a hit next to a cannon hurts it and digs a crater', () => {
    const s = start(0);
    // Search for a shot from a that lands on b.
    let best: TopState | null = null;
    for (let p = 30; p <= 100 && !best; p++) {
      const t = fire(s, 'a', 45, p, T);
      if (t.last!.damage.b) best = t;
    }
    expect(best).not.toBeNull();
    expect(best!.cannons.b.hp).toBeLessThan(HP);
    expect(best!.cannons.a.dealt).toBeGreaterThan(0);
    const hx = Math.round(best!.last!.hit![0]);
    expect(groundAt(best!.ground, hx)).toBeLessThan(groundAt(s.ground, hx));
  });

  it('wasting the aim time loses the turn; ends when a team is destroyed', () => {
    let s = start(0);
    s = tick(s, T + AIM_MS);
    expect(s.turn).toBe('b');
    s = { ...s, cannons: { ...s.cannons, b: { ...s.cannons.b, hp: 0 }, d: { ...s.cannons.d, hp: 0 } } };
    s = tick({ ...s, phase: 'fly', phaseEnd: T }, T + AIM_MS + 1);
    expect(s.phase).toBe('over');
    const r = result(s)!;
    expect(r.ranking[0].sort()).toEqual(['a', 'c']);
  });

  it('a whole team leaving ends the game', () => {
    let s = start();
    s = drop(s, 'b', T);
    expect(s.phase).toBe('aim');
    s = drop(s, 'd', T);
    expect(s.phase).toBe('over');
    expect(result(s)!.ranking[0].sort()).toEqual(['a', 'c']);
  });

  it('is played one against one too, with more shots each', () => {
    expect(topSavasi.minPlayers).toBe(2);
    expect(teamProblem([1, 1], topSavasi.teams!)).toBeNull();
    let s = initTeams([['a'], ['b']], createRng(5), 1, T);
    expect(s.maxTurns).toBe(DUEL_SHOTS[1] * 2);
    const order: (string | null)[] = [];
    let now = T;
    while (s.phase !== 'over') {
      order.push(s.turn);
      s = tick(s, (now += AIM_MS));
    }
    expect(order).toHaveLength(s.maxTurns);
    expect(order.slice(0, 4)).toEqual(['a', 'b', 'a', 'b']);
    expect(result(s)!.ranking).toEqual([['a', 'b']]);
  });
});
