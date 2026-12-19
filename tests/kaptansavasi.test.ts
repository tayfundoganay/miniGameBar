import { describe, expect, it } from 'vitest';
import { createRng } from '../src/core/rng';
import * as ks from '../src/games/kaptansavasi/logic';

const rng = () => createRng(5);
const teams = [
  ['a', 'b'],
  ['c', 'd'],
];

/** Shortest path of directions from `from` to `to` avoiding `blocked`. */
function path(n: number, from: number, to: number, blocked: Set<number>): number[] {
  const prev = new Map<number, [number, number]>([[from, [-1, -1]]]);
  const q = [from];
  while (q.length) {
    const i = q.shift()!;
    if (i === to) break;
    for (let d = 0; d < 4; d++) {
      const j = ks.move(n, i, d);
      if (j >= 0 && !prev.has(j) && !blocked.has(j)) {
        prev.set(j, [i, d]);
        q.push(j);
      }
    }
  }
  const out: number[] = [];
  for (let c = to; c !== from; c = prev.get(c)![0]) out.unshift(prev.get(c)![1]);
  return out;
}

describe('Kaptanlar Savaşı', () => {
  it('builds mirrored charts where every treasure is reachable from both harbours', () => {
    for (let stage = 1; stage <= 4; stage++)
      for (let level = 0; level < 3; level++)
        for (let seed = 1; seed < 15; seed++) {
          const m = ks.makeMap(stage, level, seed);
          const n = ks.stageDef(stage).n;
          expect(m.treasures).toHaveLength(ks.stageDef(stage).pairs * 2 + 1);
          expect(m.treasures).toContain(ks.middle(n));
          const sorted = (a: number[]) => [...a].sort((x, y) => x - y);
          expect(sorted(m.rocks.map((i) => ks.mirror(n, i)))).toEqual(sorted(m.rocks));
          expect(sorted(m.treasures.map((i) => ks.mirror(n, i)))).toEqual(sorted(m.treasures));
          const blocked = new Set([...m.rocks, ...m.whirls]);
          for (const t of m.treasures) {
            expect(path(n, ks.harbour(n, 0), t, blocked).length).toBeGreaterThan(0);
            expect(path(n, ks.harbour(n, 1), t, blocked).length).toBeGreaterThan(0);
          }
        }
  });

  it('only captains see the chart, it is revealed after the stage', () => {
    const s = ks.initTeams(teams, rng(), 1, 1000);
    expect(s.captains).toEqual(['a', 'c']);
    expect(ks.privateView(s, 'a')).not.toBeNull();
    expect(ks.privateView(s, 'c')).not.toBeNull();
    expect(ks.privateView(s, 'b')).toBeNull();
    expect(ks.publicView(s).map).toBeNull();
    expect(s.oars.b).toEqual([0, 1, 2, 3]);
    const after = ks.tick(s, s.phaseEnd + 1);
    expect(after.phase).toBe('pause');
    expect(ks.publicView(after).map).not.toBeNull();
  });

  it('rowing waits for the ready time, first ship to a treasure takes it', () => {
    let s = ks.initTeams(teams, rng(), 1, 1000);
    const n = s.n;
    const mid = ks.middle(n);
    // A plain chart: one treasure near each harbour and the 💎 in the middle.
    s = { ...s, map: { rocks: [], treasures: [2 * n + 2, ks.mirror(n, 2 * n + 2), mid], whirls: [] }, treasureCount: 3 };
    expect(ks.act(s, 'b', { t: 'row', d: 1 }, 1001)).toBeNull();
    expect(ks.act(s, 'a', { t: 'row', d: 1 }, s.startAt + 1)).toBeNull(); // captain has a crew
    const t = s.startAt + 10;
    for (const d of [2, 2, 1, 1]) s = ks.act(s, 'b', { t: 'row', d }, t)!;
    expect(s.taken[2 * n + 2]).toBe(0);
    expect(s.stagePts[0]).toBe(1);
    for (const d of [2, 1]) s = ks.act(s, 'b', { t: 'row', d }, t)!; // on to the middle (n = 7)
    expect(s.taken[mid]).toBe(0);
    expect(s.stagePts[0]).toBe(4);
    // Team 1 cannot sail into the other ship.
    expect(s.phase).toBe('sail');
    for (const d of [0, 0, 3, 3]) s = ks.act(s, 'd', { t: 'row', d }, t)!;
    expect(s.phase).toBe('pause'); // all treasures taken
    expect(s.log[0]).toEqual({ stage: 1, pts: [4 + ks.stageBonus(1), 1], winner: 0 });
  });

  it('ships cannot share a cell', () => {
    let s = ks.initTeams(teams, rng(), 1, 0);
    s = { ...s, map: { rocks: [], treasures: [], whirls: [] }, treasureCount: 1, ships: [{ ...s.ships[0], pos: 10 }, { ...s.ships[1], pos: 11 }] };
    expect(ks.act(s, 'b', { t: 'row', d: 1 })).toBeNull();
  });

  it('rocks cost a life, three sink the ship and give the rivals a bonus', () => {
    let s = ks.initTeams(teams, rng(), 1, 0);
    s = { ...s, map: { ...s.map!, rocks: [1, ...s.map!.rocks] } };
    for (let k = 0; k < 3; k++) s = ks.act(s, 'b', { t: 'row', d: 1 })!;
    expect(s.ships[0].sunk).toBe(true);
    expect(s.stagePts[1]).toBe(ks.sinkBonus(1));
    expect(ks.act(s, 'b', { t: 'row', d: 2 })).toBeNull();
  });

  it('cannons open from stage two and hit ships in range', () => {
    let s = ks.initTeams(teams, rng(), 1, 0);
    expect(ks.act(s, 'a', { t: 'fire' })).toBeNull(); // stage 1: no cannon
    s = ks.tick(ks.tick(s, 1), 2);
    s = ks.tick(s, s.phaseEnd + 1); // stage 1 ends
    s = ks.tick(s, s.phaseEnd + 1); // stage 2 starts
    expect(s.stage).toBe(2);
    expect(s.captains).toEqual(['b', 'd']);
    const now = s.startAt + 1;
    const far = ks.act(s, 'b', { t: 'fire' }, now)!;
    expect(far.shot!.hit).toBe(false);
    expect(ks.act(far, 'b', { t: 'fire' }, now + 100)).toBeNull(); // reloading
    const near = { ...s, ships: [{ ...s.ships[0], pos: 40 }, { ...s.ships[1], pos: 42 }] as [ks.Ship, ks.Ship] };
    const hit = ks.act(near, 'b', { t: 'fire' }, now)!;
    expect(hit.shot!.hit).toBe(true);
    expect(hit.ships[1].hp).toBe(ks.START_HP - 1);
  });

  it('runs all stages, later stages are worth more, the higher total wins', () => {
    let s = ks.initTeams(teams, rng(), 2, 1000);
    expect(s.stages).toBe(4);
    while (s.phase !== 'over') {
      if (s.phase === 'sail' && s.stage === 3) {
        const n = s.n;
        const mid = ks.middle(n);
        s = { ...s, map: { rocks: [], treasures: [mid, 0], whirls: [] }, treasureCount: 2 };
        // Team 1 rows from the far corner up and left to the middle.
        const legs = [...Array((n - 1) / 2).fill(0), ...Array((n - 1) / 2).fill(3)];
        for (const d of legs) s = ks.act(s, s.oars.c?.includes(d) ? 'c' : 'd', { t: 'row', d }, s.startAt + 1)!;
        expect(s.taken[mid]).toBe(1);
      }
      s = ks.tick(s, s.phaseEnd + 1);
    }
    expect(s.log).toHaveLength(4);
    expect(s.score).toEqual([0, 9 + ks.stageBonus(3)]);
    const r = ks.result(s)!;
    expect(r.ranking[0].sort()).toEqual(['c', 'd']);
  });

  it('a captain who leaves hands the chart to a teammate; an empty team loses', () => {
    let s = ks.initTeams([['a', 'b', 'e'], ['c', 'd']], rng(), 1, 1000);
    s = ks.drop(s, 'a', 2000);
    expect(s.captains[0]).toBe('b');
    expect(ks.privateView(s, 'b')).not.toBeNull();
    expect(s.oars.e).toEqual([0, 1, 2, 3]);
    s = ks.drop(s, 'c', 2000);
    expect(s.captains[1]).toBe('d');
    expect(s.oars.d).toEqual([0, 1, 2, 3]); // alone: captain rows too
    s = ks.drop(s, 'd', 2000);
    expect(s.phase).toBe('over');
    expect(ks.result(s)!.ranking.at(-1)).toEqual(expect.arrayContaining(['c', 'd']));
  });

  it('a new host restarts the stage on a fresh chart and keeps earlier points', () => {
    let s = ks.initTeams(teams, rng(), 1, 1000);
    s = ks.tick(s, s.phaseEnd + 1);
    s = ks.tick(s, s.phaseEnd + 1);
    s = { ...s, score: [5, 3] };
    const r = ks.restore(ks.publicView(s));
    expect(r.map).not.toBeNull();
    expect(r.stage).toBe(2);
    expect(r.score).toEqual([5, 3]);
  });
});
