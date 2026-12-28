import { describe, expect, it } from 'vitest';
import { createRng } from '../src/core/rng';
import * as lb from '../src/games/labirent/logic';
import * as kp from '../src/games/korkaptan/logic';

const rng = () => createRng(3);

describe('Gizli Labirent', () => {
  it('maps walls between neighbours and finds the shortest way', () => {
    expect(lb.wallBetween(5, 0, 1)).toBe(0);
    expect(lb.wallBetween(5, 0, 5)).toBe(1);
    expect(lb.wallBetween(5, 4, 5)).toBe(-1);
    expect(lb.shortest(5, [])).toBe(8);
    expect(lb.validWall(5, 4 * 2)).toBe(false); // right edge
  });
  it('never lets a builder close the way out', () => {
    let s = lb.init(['a', 'b'], rng(), 0, 1);
    s = lb.act(s, 'a', { t: 'wall', w: 0 })!; // right of the start
    expect(lb.act(s, 'a', { t: 'wall', w: 1 })).toBeNull(); // below the start: boxed in
    s = lb.act(s, 'a', { t: 'wall', w: 0 })!; // toggling removes it
    expect(s.counts.a).toBe(0);
    expect(lb.publicView(s).mazes).toBeNull();
  });
  it('bumps reveal walls, steps count and fewer steps win', () => {
    let s = lb.init(['a', 'b'], rng(), 0, 1);
    s = lb.act(s, 'b', { t: 'wall', w: 0 })!; // b blocks a's first step right
    s = lb.act(s, 'a', { t: 'ready' })!;
    s = lb.act(s, 'b', { t: 'ready' }, 2)!;
    expect(s.phase).toBe('run');
    s = lb.act(s, 'a', { t: 'move', d: 1 }, 3)!;
    expect(s.runners.a.pos).toBe(0);
    expect(s.runners.a.found).toEqual([0]);
    // a: down 4, right 4 = 8 more steps. b: right 4, down 4.
    for (const d of [2, 2, 2, 2, 1, 1, 1, 1]) s = lb.act(s, 'a', { t: 'move', d }, 4)!;
    for (const d of [1, 1, 1, 1, 2, 2, 2, 2]) s = lb.act(s, 'b', { t: 'move', d }, 5)!;
    expect(s.phase).toBe('over');
    const r = lb.result(s)!;
    expect(r.ranking[0]).toEqual(['b']);
    expect(s.shown!.b).toEqual([0]);
  });
});

describe('Kör Kaptan', () => {
  it('builds charts where every treasure can be reached', () => {
    for (let seed = 1; seed < 20; seed++) {
      const m = kp.makeMap(10, 2, seed);
      expect(m.treasures).toHaveLength(5);
      expect(m.whirls).toHaveLength(2);
      expect(m.rocks).not.toContain(0);
    }
  });
  it('splits the four oars over the crew', () => {
    expect(kp.assignOars(['x'])).toEqual({ x: [0, 1, 2, 3] });
    expect(kp.assignOars(['x', 'y', 'z'])).toEqual({ x: [0, 3], y: [1], z: [2] });
  });
  it('only the right sailor rows, rocks hurt, treasures score for the team', () => {
    let s = kp.init(['a', 'b', 'c'], rng(), 0, 1);
    const crew = kp.active(s).filter((p) => p !== s.captain);
    expect(kp.privateView(s, s.captain)).not.toBeNull();
    expect(kp.privateView(s, crew[0])).toBeNull();
    expect(kp.publicView(s).map).toBeNull();
    // Put a rock east of the start and a treasure south.
    s = { ...s, map: { rocks: [1], treasures: [s.n], whirls: [] }, treasureCount: 1 };
    const east = crew.find((p) => s.oars[p].includes(1))!;
    const south = crew.find((p) => s.oars[p].includes(2))!;
    expect(kp.act(s, s.captain, { t: 'row', d: 1 })).toBeNull();
    s = kp.act(s, east, { t: 'row', d: 1 }, 2)!;
    expect(s.hp).toBe(2);
    expect(s.hitRocks).toEqual([1]);
    s = kp.act(s, south, { t: 'row', d: 2 }, 3)!;
    expect(s.phase).toBe('pause');
    expect(s.last!.treasures).toBe(1);
    // Team points for all, plus personal: east bumped (−1), south grabbed (+2), the captain earned the voyage's stars.
    expect(s.last!.stars).toBe(2);
    expect(s.scores[east]).toBe(s.team - 1);
    expect(s.scores[south]).toBe(s.team + 2);
    expect(s.scores[s.captain]).toBe(s.team + 2);
    expect(kp.mvp(s)).toBeNull(); // south and the captain tie
  });
  it('voyages get harder one by one', () => {
    const a = kp.voyageDef(1, 1);
    const b = kp.voyageDef(1, 2);
    const c = kp.voyageDef(1, 3);
    expect(b.n).toBeGreaterThan(a.n);
    expect(b.rocks).toBeGreaterThan(a.rocks);
    expect(b.whirls).toBeGreaterThan(a.whirls);
    expect(c.treasures).toBeGreaterThan(a.treasures);
    let s = kp.init(['a', 'b', 'c'], rng(), 1, 1);
    expect(s.n).toBe(a.n);
    s = kp.tick(s, s.phaseEnd + 1);
    s = kp.tick(s, s.phaseEnd + 1);
    expect(s.round).toBe(2);
    expect(s.n).toBe(b.n);
    expect(s.treasureCount).toBe(b.treasures);
    for (let seed = 1; seed < 20; seed++) {
      const m = kp.makeMap(c.n, 1, seed, 3);
      expect(m.treasures).toHaveLength(c.treasures);
      expect(m.rocks).toHaveLength(c.rocks);
    }
  });
  it('stars: half, all, all without a bump', () => {
    expect(kp.voyageStars(0, 4, 3)).toBe(0);
    expect(kp.voyageStars(1, 4, 3)).toBe(0);
    expect(kp.voyageStars(2, 4, 3)).toBe(1);
    expect(kp.voyageStars(4, 4, 2)).toBe(2);
    expect(kp.voyageStars(4, 4, 3)).toBe(3);
  });
});

describe('Kör Kaptan takım başarısı', () => {
  it('is the share of stars collected', () => {
    const s = kp.init(['a', 'b', 'c'], createRng(4), 1, 1);
    expect(s.rounds).toBe(3);
    expect(kp.result({ ...s, phase: 'over', stars: 6 })!.coop).toBeCloseTo(2 / 3);
    expect(kp.result({ ...s, phase: 'over', stars: 0 })!.coop).toBe(0);
  });
});
