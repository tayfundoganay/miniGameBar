import { describe, expect, it } from 'vitest';
import { createRng } from '../src/core/rng';
import { COURSES, EASY, H, W, type Point } from '../src/games/golfdeluxe/courses';
import * as G from '../src/games/golfdeluxe/logic';
import { BALL_R, FPS, MAX_FRAMES, MAX_V, PORTAL_R, armsAt, simulate, sway, turn } from '../src/games/golfdeluxe/physics';

const T0 = 1_000_000;
const json = <T,>(x: T): T => JSON.parse(JSON.stringify(x));

/** One way to finish each hole within par, found by search: [vx, vy, second on the hole's clock]. */
const SOLUTIONS: [number, number, number][][] = [
  [[168, 45, 1], [0, -174, 4]],
  [[-74, -97, 1]],
  [[44, 0, 1], [-106, -138, 3]],
  [[-105, -105, 1]],
  [[-106, -138, 1]],
  [[161, 67, 1], [-106, -138, 4]],
  [[44, 0, 1], [0, -174, 3]],
  [[-23, -173, 1], [70, 0, 4]],
  [[-117, 90, 1], [45, -168, 4]],
  [[117, 90, 1], [-161, 67, 4]],
  [[44, 0, 1], [117, 90, 3], [67, -161, 8]],
  [[0, 148, 1]],
  [[86, 86, 1], [90, -117, 4]],
  [[-87, -151, 1]],
];

/** A game whose first hole is course `i`, unmirrored. */
function on(i: number, players = ['a', 'b'], more: Partial<G.DeluxeState> = {}): G.DeluxeState {
  const s = G.init(players, createRng(1), 0, T0);
  const c = COURSES[i];
  const balls = Object.fromEntries(players.map((p) => [p, { ...s.balls[p], x: c.start[0], y: c.start[1], from: c.start }]));
  return { ...s, courses: [{ i, flip: false }, { i: 0, flip: false }], balls, gems: c.gems.map(() => null), ...more };
}
const shot = (v: Point, n = 1, at = T0 + 1000, more = {}) => ({ t: 'shot' as const, h: 0, n, v, at, ...more });
const ACE = 1; // Işınlanma has a known hole-in-one.
const ace = () => shot([-74, -97]);

describe('Mini Golf Deluxe physics', () => {
  it('turns without Math.sin but agrees with it', () => {
    for (let u = -1.5; u < 1.5; u += 0.013) {
      const [c, s] = turn(u);
      expect(c).toBeCloseTo(Math.cos(u * Math.PI * 2), 6);
      expect(s).toBeCloseTo(Math.sin(u * Math.PI * 2), 6);
    }
    expect(sway(1, 4)[0]).toBeCloseTo(0.5);
    expect(sway(-1, 4)[0]).toBeCloseTo(0.5);
  });

  it('every hole can be finished within par', () => {
    expect(SOLUTIONS).toHaveLength(COURSES.length);
    COURSES.forEach((c, i) => {
      expect(SOLUTIONS[i].length, c.name).toBeLessThanOrEqual(c.par);
      let at: Point = c.start;
      let done = false;
      for (const [vx, vy, t] of SOLUTIONS[i]) {
        const p = simulate(c, at, [vx, vy], t);
        const end = p.frames[p.frames.length - 1];
        at = [end[0], end[1]];
        done = p.in;
      }
      expect(done, c.name).toBe(true);
    });
  });

  it('mirrored holes play the same, moving parts included', () => {
    COURSES.forEach((c, i) => {
      const m = G.courseAt({ i, flip: true });
      const [vx, vy, t] = SOLUTIONS[i][0];
      const a = simulate(c, c.start, [vx, vy], t);
      const b = simulate(m, m.start, [-vx, vy], t);
      for (let f = 0; f < Math.min(60, a.frames.length); f++) {
        expect(b.frames[f][0], c.name).toBeCloseTo(W - a.frames[f][0], 3);
        expect(b.frames[f][1], c.name).toBeCloseTo(a.frames[f][1], 3);
      }
    });
  });

  it('balls stay on the field and nearly always come to rest', () => {
    const rng = createRng(5);
    let endless = 0;
    let all = 0;
    for (const c of COURSES)
      for (let k = 0; k < 60; k++) {
        const a = rng() * Math.PI * 2;
        const v = 20 + rng() * (MAX_V - 20);
        const fx = ([[], ['ghost'], ['giant'], ['ice'], ['magnet']] as const)[k % 5];
        const p = simulate(c, c.start, [Math.cos(a) * v, Math.sin(a) * v], rng() * 80, fx);
        for (const [x, y] of p.frames) expect(x >= 0 && x <= W && y >= 0 && y <= H, c.name).toBe(true);
        all++;
        if (p.frames.length > MAX_FRAMES) endless++;
      }
    expect(endless / all).toBeLessThan(0.02);
  });

  it('no shot keeps the player waiting for long', () => {
    const rng = createRng(8);
    for (const c of COURSES)
      for (let k = 0; k < 80; k++) {
        const a = rng() * Math.PI * 2;
        const from: Point = k % 2 ? c.start : [10 + rng() * 80, 10 + rng() * 120];
        const p = simulate(c, from, [Math.cos(a) * MAX_V, Math.sin(a) * MAX_V], rng() * 80, k % 3 ? [] : ['ice']);
        expect(p.frames.length / FPS, c.name).toBeLessThan(7);
      }
  });

  it('a ball may rest where a mill turns, and can be hit from under its arm', () => {
    const c = COURSES[0];
    const stop = simulate(c, [36, 84], [2, 0], 0);
    expect(stop.frames.length).toBeLessThan(30);
    // The arm lies right on the ball at the hit: the ball still goes where it was aimed.
    const m = c.mills![0];
    const [dx, dy] = armsAt(m, 0)[1];
    const from: Point = [m.x + dx * 14, m.y + dy * 14];
    const p = simulate({ ...c, walls: [], mills: [m] }, from, [-dy * 60, dx * 60], 0);
    expect((p.frames[8][0] - from[0]) * -dy + (p.frames[8][1] - from[1]) * dx).toBeGreaterThan(4);
  });

  it('nothing lies on top of anything else at the start', () => {
    for (const c of COURSES) {
      const spots: Point[] = [c.start, ...c.gems, ...c.boxes];
      for (const [x, y] of spots) {
        for (const [rx, ry, rw, rh] of c.walls ?? []) expect(x > rx - BALL_R && x < rx + rw + BALL_R && y > ry - BALL_R && y < ry + rh + BALL_R, c.name).toBe(false);
        for (const [bx, by, r] of c.bumps ?? []) expect(Math.hypot(x - bx, y - by), c.name).toBeGreaterThan(r + BALL_R);
      }
      for (const p of (c.portals ?? []).flat()) expect(Math.hypot(p[0] - c.start[0], p[1] - c.start[1])).toBeGreaterThan(PORTAL_R + BALL_R);
    }
  });

  it('effects change the roll: ghosts pass walls, ice slides further', () => {
    const wall = { ...COURSES[0], walls: [[0, 80, 100, 5]] as [number, number, number, number][], mills: [] };
    const up = (fx: Parameters<typeof simulate>[4]) => simulate(wall, [20, 126], [0, -110], 0, fx).frames.at(-1)!;
    expect(up([])[1]).toBeGreaterThan(80);
    expect(up(['ghost'])[1]).toBeLessThan(80);
    const far = (fx: Parameters<typeof simulate>[4]) => simulate(wall, [10, 126], [25, 0], 0, fx).frames.at(-1)![0];
    expect(far(['ice'])).toBeGreaterThan(far([]) + 10);
  });
});

describe('Mini Golf Deluxe rules', () => {
  it('builds a course per level with a start item for everyone', () => {
    [4, 6, 7].forEach((n, level) => {
      const s = G.init(['a', 'b', 'c'], createRng(9), level, T0);
      expect(s.courses).toHaveLength(n);
      expect(new Set(s.courses.map((c) => c.i)).size).toBe(n);
      if (level === 0) for (const c of s.courses) expect(c.i).toBeLessThan(EASY.length);
      if (level === 2) for (const c of s.courses) expect(c.i).toBeGreaterThanOrEqual(EASY.length);
      for (const p of s.players) expect(s.items[p]).toHaveLength(1);
    });
  });

  it('refuses bad shots and survives the trip over the network', () => {
    const s = on(ACE);
    expect(G.act(s, 'a', shot([NaN, 1]), T0 + 1000)).toBeNull();
    expect(G.act(s, 'a', shot([1, 1]), T0 + 1000)).toBeNull();
    expect(G.act(s, 'x', ace(), T0 + 1000)).toBeNull();
    expect(G.act(s, 'a', shot([0, 50], 2), T0 + 1000)).toBeNull();
    const t = G.act(s, 'a', shot([0, 50]), T0 + 1000)!;
    expect(json(t)).toEqual(t);
    expect(G.act(t, 'a', shot([0, 50], 2), T0 + 1100)).toBeNull();
    // A made-up clock does not count.
    expect(G.act(s, 'a', shot([0, 50], 1, T0 + 60_000), T0 + 1000)!.balls.a.at).toBe(T0 + 1000);
  });

  it('charges a stroke for water and puts the ball back', () => {
    const s = G.act(on(3), 'a', shot([-40, -90]), T0 + 1000)!;
    expect(s.balls.a).toMatchObject({ in: false, strokes: 2, x: COURSES[3].start[0], y: COURSES[3].start[1] });
    expect(s.stats.a.splashes).toBe(1);
  });

  it('takes the next shot of a player who hits again right after a splash', () => {
    const s = G.act(on(3), 'a', shot([-40, -90]), T0 + 1000)!;
    // The player's page is done with the roll and estimates the host clock a little early.
    const at = s.balls.a.restAt;
    expect(G.act(s, 'a', shot([0, -50], 2, at), at - 400)?.balls.a.shots).toBe(2);
  });

  it('gives a gem to whoever reached it first, whatever order the shots arrive in', () => {
    const c = COURSES[ACE];
    const to: Point = [c.gems[0][0] - c.start[0], c.gems[0][1] - c.start[1]];
    const v: Point = [to[0] * 3, to[1] * 3];
    let s = G.act(on(ACE), 'a', shot(v, 1, T0 + 2000), T0 + 2000)!;
    expect(s.gems[0]?.by).toBe('a');
    s = G.act(s, 'b', shot(v, 1, T0 + 1500), T0 + 2100)!;
    expect(s.gems[0]?.by).toBe('b');
  });

  it('opens each box once per player and carries at most three items', () => {
    const c = COURSES[0];
    const v: Point = [(c.boxes[0][0] - c.start[0]) * 1.9, (c.boxes[0][1] - c.start[1]) * 1.9];
    const s = G.act(on(0), 'a', shot(v), T0 + 1000)!;
    expect(s.opened.a).toEqual([0]);
    expect(s.items.a).toHaveLength(2);
    expect(s.items.a.at(-1)).toBe(s.balls.a.got[0]);
    const full = on(0, ['a', 'b'], { items: { a: ['fog', 'fog', 'fog'], b: [] } });
    expect(G.act(full, 'a', shot(v), T0 + 1000)!.items.a).toHaveLength(3);
  });

  it('uses up own items, and only ones the player has', () => {
    const s = on(ACE, ['a', 'b'], { items: { a: ['ghost'], b: [] } });
    const a = G.act(s, 'a', shot([0, -120], 1, T0 + 1000, { use: 'ghost' }), T0 + 1000)!;
    expect(a.items.a).not.toContain('ghost');
    expect(a.balls.a.fx).toEqual(['ghost']);
    expect(G.act(s, 'b', shot([0, -120], 1, T0 + 1000, { use: 'ghost' }), T0 + 1000)!.balls.b.fx).toEqual([]);
  });

  it('curses spoil exactly one shot of a rival', () => {
    let s = on(ACE, ['a', 'b', 'c'], { items: { a: ['giant', 'ice'], b: [], c: [] } });
    expect(G.act(s, 'a', { t: 'curse', k: 'giant', to: 'a' }, T0)).toBeNull();
    expect(G.act(s, 'b', { t: 'curse', k: 'giant', to: 'a' }, T0)).toBeNull();
    s = G.act(s, 'a', { t: 'curse', k: 'giant', to: 'b' }, T0 + 900)!;
    expect(s.items.a).toEqual(['ice']);
    // One curse at a time.
    expect(G.act(s, 'a', { t: 'curse', k: 'ice', to: 'b' }, T0 + 950)).toBeNull();
    // b had not seen it yet: it waits for the next shot...
    expect(G.act(s, 'b', shot([0, 30]), T0 + 1000)!.curses.b?.k).toBe('giant');
    // ...but cannot be dodged for long.
    expect(G.act(s, 'b', shot([0, 30], 1, T0 + 9000), T0 + 9000)!.balls.b.fx).toEqual(['giant']);
    const hit = G.act(s, 'b', shot([0, 30], 1, T0 + 1000, { curse: 'giant' }), T0 + 1000)!;
    expect(hit.balls.b.fx).toEqual(['giant']);
    expect(hit.curses.b).toBeUndefined();
  });

  it('scores holes, helps the last player and doubles the golden hole', () => {
    let s = G.act(on(ACE), 'a', ace(), T0 + 1000)!;
    expect(s.balls.a).toMatchObject({ in: true, strokes: 1 });
    s = G.tick(s, s.phaseEnd - 1);
    expect(s.phase).toBe('play');
    s = G.tick(s, s.phaseEnd);
    const gems = s.stats.a.gems;
    expect(s).toMatchObject({ phase: 'score', first: 'a', cards: { a: [1], b: [0] }, gained: { a: G.POINTS[0] + G.FIRST_BONUS + gems, b: 0 } });
    s = G.tick(s, s.phaseEnd);
    expect(s).toMatchObject({ phase: 'play', hole: 1, gift: 'b' });
    expect(s.items.b).toHaveLength(2);
    // The last hole: same ace, twice the points.
    const before = s.points.a;
    s = { ...s, balls: { ...s.balls, a: { ...s.balls.a, in: true, strokes: 1, shots: 1 } } };
    s = G.tick(s, s.phaseEnd);
    expect(s.points.a - before).toBe(2 * (G.POINTS[0] + G.FIRST_BONUS));
    expect(G.result(s)!.ranking).toEqual([['a'], ['b']]);
    expect(G.awards(s).find((x) => x.title === 'Tek Atış Ustası')).toMatchObject({ who: ['a'], n: 1 });
  });

  it('goes on without a player who leaves, and ends when one is left', () => {
    let s = G.drop(on(0, ['a', 'b', 'c']), 'c');
    expect(s.phase).toBe('play');
    expect(G.canCurse(s, 'a', 'c')).toBe(false);
    s = G.drop(s, 'b');
    expect(s.phase).toBe('over');
    expect(G.result(s)!.ranking.flat().sort()).toEqual(['a', 'b', 'c']);
  });

  it('only accepts known balls', () => {
    const s = on(0);
    expect(G.act(s, 'a', { t: 'skin', i: 3 }, T0)!.skins.a).toBe(3);
    expect(G.act(s, 'a', { t: 'skin', i: 99 }, T0)).toBeNull();
  });
});
