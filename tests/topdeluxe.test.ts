import { describe, expect, it } from 'vitest';
import { createRng } from '../src/core/rng';
import { teamProblem } from '../src/core/teams';
import { topDeluxe } from '../src/games/topdeluxe';
import * as D from '../src/games/topdeluxe/logic';
import { cannonAt, makeMap, playable } from '../src/games/topdeluxe/maps';
import { MODE_IDS, type ModeId } from '../src/games/topdeluxe/modes';
import { COLS, SEA, W, carve, cellAt, fly, launch, supportY, type World } from '../src/games/topdeluxe/physics';

const T = 1_000_000;
const PAIR = [['a'], ['b']];
const FOUR = [
  ['a', 'c'],
  ['b', 'd'],
];

/** A battle on a map of the given mode. */
function battle(mode: ModeId, teams = FOUR, level = 1, seed = 5): D.DeluxeState {
  const s = D.initTeams(teams, createRng(seed), level, T);
  return D.begin({ ...s, options: s.options.map((o) => ({ ...o, mode })) }, T);
}
/** Flat ground, no crates, no wind: shots do exactly what the test wants. */
function flat(s: D.DeluxeState, height = 10): D.DeluxeState {
  const cols = Array<string>(COLS).fill('r' + 'd'.repeat(height - 1));
  const cannons = Object.fromEntries(Object.entries(s.cannons).map(([p, c]) => [p, { ...c, y: height * 2 }]));
  return { ...s, cols, cannons, crates: [], wind: 0, marks: [], hole: null, portals: null };
}
/** Fires from `by` until a shot does what we look for. */
function search(s: D.DeluxeState, by: string, ok: (t: D.DeluxeState) => boolean, ammo: Parameters<typeof D.fire>[4] = 'normal'): D.DeluxeState {
  for (let angle = 5; angle <= 85; angle += 4)
    for (let p = 10; p <= 100; p++) {
      const t = D.fire(s, by, angle, p, ammo, T);
      if (ok(t)) return t;
    }
  throw new Error('no such shot');
}

describe('top savaşı deluxe: maps', () => {
  it.each(MODE_IDS)('%s: random, mirrored, and everyone can hit someone', (mode) => {
    const seen = new Set<string>();
    let good = 0;
    for (let i = 0; i < 24; i++) {
      const n = 1 + (i % 4);
      const m = makeMap(mode, 1000 + i * 77, n);
      seen.add(m.cols.join());
      expect(m.cols).toHaveLength(COLS);
      expect(m.xs).toHaveLength(n);
      for (let c = 0; c < COLS; c++) expect(m.cols[c]).toBe(m.cols[COLS - 1 - c]);
      m.xs.forEach((x, k) => {
        const c = cannonAt(m.cols, x, 0, 100);
        expect(c.y).toBeGreaterThan(mode === 'adalar' ? SEA : 0);
        // On the ground with room for the barrel, and not on a teammate.
        expect(cellAt(m.cols, x, c.y - 1)).not.toBe('.');
        for (const h of [1, 4, 7]) expect(cellAt(m.cols, x, c.y + h)).toBe('.');
        if (k) expect(x - m.xs[k - 1]).toBeGreaterThanOrEqual(12);
      });
      if (playable(mode, m)) good++;
      expect(makeMap(mode, 1000 + i * 77, n).cols).toEqual(m.cols);
    }
    expect(seen.size).toBe(24);
    expect(good).toBe(24);
  });

  it('offers three different modes and plays the one with most votes', () => {
    let s = D.initTeams(FOUR, createRng(3), 1, T);
    expect(new Set(s.options.map((o) => o.mode)).size).toBe(3);
    expect(D.act(s, 'x', { t: 'vote', i: 0 }, T)).toBeNull();
    expect(D.act(s, 'a', { t: 'vote', i: 3 }, T)).toBeNull();
    for (const [p, i] of [['a', 2], ['b', 1], ['c', 2], ['d', 2]] as const) s = D.act(s, p, { t: 'vote', i }, T)!;
    expect(s.phase).toBe('aim');
    expect(s.mode).toBe(s.options[2].mode);
    expect(D.tick(D.initTeams(FOUR, createRng(3), 1, T), T + D.VOTE_MS).phase).toBe('aim');
  });
});

describe('top savaşı deluxe: turns', () => {
  it('works one against one with more shots, and teams alternate strictly', () => {
    expect(topDeluxe.minPlayers).toBe(2);
    expect(teamProblem([1, 1], topDeluxe.teams!)).toBeNull();
    let s = battle('tepeler', PAIR);
    expect(s.maxTurns).toBe(D.DUEL_SHOTS[1] * 2);
    const first = s.turn;
    s = D.tick(s, s.phaseEnd);
    expect(s.turn).not.toBe(first);
    expect(s.turns).toBe(1);
  });

  it('gives a smaller team as many turns and about as much health', () => {
    let s = battle('tepeler', [['a', 'c', 'e'], ['b', 'd']]);
    expect(D.teamHp(s, 0)).toBe(300);
    expect(D.teamHp(s, 1)).toBe(300);
    const by = [0, 0];
    while (s.phase !== 'over') {
      by[s.teams[0].includes(s.turn!) ? 0 : 1]++;
      s = D.tick(s, s.phaseEnd);
    }
    expect(by).toEqual([12, 12]);
  });

  it('only accepts shots from the player on turn with shells they own', () => {
    const s = { ...battle('tepeler'), turn: 'a', crates: [] };
    const shot = { t: 'fire', angle: 45, power: 60, ammo: 'normal' } as const;
    expect(D.act(s, 'b', shot, T)).toBeNull();
    expect(D.act(s, 'a', { ...shot, angle: NaN }, T)).toBeNull();
    expect(D.act(s, 'a', { ...shot, ammo: 'constructor' as never }, T)).toBeNull();
    const none = D.SPECIALS.find((k) => !s.bag.a[k])!;
    const one = D.SPECIALS.find((k) => s.bag.a[k])!;
    expect(D.act(s, 'a', { ...shot, ammo: none }, T)).toBeNull();
    const t = D.act(s, 'a', { ...shot, ammo: one }, T)!;
    expect(t.phase).toBe('fly');
    expect(t.bag.a[one]).toBe(0);
    expect(t.phaseEnd).toBe(T + D.flightMs(t.last!) + D.SETTLE_MS);
  });

  it('ends when a team is gone, also during the vote', () => {
    let s = D.drop(battle('kale'), 'b', T);
    expect(s.phase).toBe('aim');
    s = D.drop(s, 'd', T);
    expect(D.result(s)!.ranking[0].sort()).toEqual(['a', 'c']);
    const early = D.drop(D.initTeams(PAIR, createRng(1), 1, T), 'a', T);
    expect(D.result(early)!.ranking).toEqual([['b'], ['a']]);
  });

  it('scores each team by the share of enemy health it took', () => {
    const s = battle('tepeler', PAIR);
    const hurt = (a: number, b: number): D.DeluxeState => ({ ...s, phase: 'over', cannons: { a: { ...s.cannons.a, hp: a }, b: { ...s.cannons.b, hp: b } } });
    // b lost every cannon but had taken 90% of a's health: a narrow loss, not a zero.
    expect(D.result(hurt(10, 0))).toMatchObject({ ranking: [['a'], ['b']], scores: { a: 100, b: 90 } });
    expect(D.result(hurt(40, 40))!.ranking).toHaveLength(1);
  });

  it('gives no edge to the bigger team when nobody was hit', () => {
    const s = battle('tepeler', [['a', 'b', 'c', 'd'], ['e', 'f', 'g']]);
    expect(D.result({ ...s, phase: 'over' })!.ranking).toHaveLength(1);
  });
});

describe('top savaşı deluxe: shells and rules', () => {
  it('a hit hurts, digs a crater and counts as dealt damage', () => {
    const s = flat(battle('tepeler', PAIR));
    const t = search(s, 'a', (x) => !!x.last!.damage.b);
    expect(t.cannons.b.hp).toBe(100 - t.last!.damage.b);
    expect(t.cannons.a.dealt).toBe(t.last!.damage.b);
    expect(t.cols.join('').length).toBeLessThan(s.cols.join('').length);
  });

  it('brick breaks further away than ground, rock never', () => {
    const hole = (k: string) => carve(Array<string>(COLS).fill(k.repeat(20)), [100, 20], 6).join('').replace(/\./g, '').length;
    expect(hole('b')).toBeLessThan(hole('d'));
    expect(hole('r')).toBe(COLS * 20);
  });

  it('special shells: three at once, through a wall, bouncing', () => {
    const s = flat(battle('tepeler', PAIR));
    expect(D.fire(s, 'a', 45, 60, 'uclu', T).last!.flights).toHaveLength(3);
    const wall = s.cols.slice();
    const at = Math.floor((s.cannons.a.x + 14) / 2);
    wall[at] = wall[at + 1] = 'd'.repeat(48);
    const w = D.world({ ...s, cols: wall });
    expect(fly(w, 'a', 30, 90).hit![0]).toBeLessThan(at * 2 + 1);
    expect(fly(w, 'a', 30, 90, { ammo: 'delici' }).hit![0]).toBeGreaterThan(at * 2 + 4);
    const plain = D.world(s);
    expect(fly(plain, 'a', 45, 50, { ammo: 'seken' }).steps).toBeGreaterThan(fly(plain, 'a', 45, 50).steps * 1.5);
  });

  it('whoever hits a crate gets what is inside', () => {
    const s = { ...flat(battle('tepeler', PAIR)), crates: [{ id: 1, x: 101, y: 20, k: 'dev' as const }] };
    const t = search(s, 'a', (x) => x.last!.got.length > 0);
    expect(t.bag.a.dev).toBe(s.bag.a.dev + 1);
    expect(t.crates).toEqual([]);
    const hurt = { ...s, cannons: { ...s.cannons, a: { ...s.cannons.a, hp: 40 } }, crates: [{ ...s.crates[0], k: 'tamir' as const }] };
    expect(search(hurt, 'a', (x) => x.last!.got.length > 0).cannons.a.hp).toBe(40 + D.HEAL);
  });

  it('adalar: a cannon without its island sinks', () => {
    const s = flat({ ...battle('adalar', PAIR) }, 7);
    expect(s.cannons.b.y).toBe(SEA + 2);
    const t = search(s, 'a', (x) => !!x.last!.damage.b && x.last!.lost.includes('b'), 'dev');
    expect(t.cannons.b.hp).toBe(0);
    expect(D.tick(t, t.phaseEnd).phase).toBe('over');
  });

  it('uzay: the black hole bends the path and nothing holds a cannon over the void', () => {
    const s = battle('uzay', PAIR);
    expect(s.hole).not.toBeNull();
    expect(supportY(s.cols, 1, 90)).toBe(-1);
    const w: World = { ...D.world(s), cols: Array<string>(COLS).fill('') };
    const free = fly({ ...w, hole: null }, 'a', 60, 85);
    const bent = fly(w, 'a', 60, 85);
    expect(bent.path).not.toEqual(free.path);
  });

  it('portal: a shell that goes in one end comes out of the other', () => {
    const s = battle('portal', PAIR);
    expect(s.portals).toHaveLength(2);
    const w: World = { ...D.world(s), cols: Array<string>(COLS).fill('r'), cannons: {}, wind: 0, portals: [[60, 60], [140, 60]] };
    const f = launch(w, [40, 60], [3, 0.4]);
    const jump = f.path.findIndex((p, i) => i > 0 && p[0] - f.path[i - 1][0] > 60);
    expect(jump).toBeGreaterThan(0);
    // Only once: it does not fall back in.
    expect(f.path.slice(jump + 1).every((p, i) => Math.abs(p[0] - f.path[jump + i][0]) < 20)).toBe(true);
    expect(s.portals![0][0] + s.portals![1][0]).toBe(W);
  });

  it('buzul: an explosion pushes a cannon away', () => {
    const s = flat(battle('buzul', PAIR));
    const t = search(s, 'a', (x) => !!x.last!.damage.b && x.last!.flights[0].hit![0] < s.cannons.b.x - 2);
    expect(t.cannons.b.x).toBeGreaterThan(s.cannons.b.x);
  });

  it('mağara: hitting the roof drops stones on whoever is below', () => {
    const s = battle('magara', PAIR);
    const t = search({ ...s, crates: [] }, 'a', (x) => {
      const h = x.last!.flights[0].hit;
      return !!h && h[1] > 45 && Object.keys(x.last!.damage).length > 0;
    });
    expect(Object.values(t.last!.damage)[0]).toBeGreaterThan(0);
  });

  it('yanardağ: lava falls near the marks after every third shot', () => {
    let s = battle('yanardag', PAIR);
    let eruptions = 0;
    while (s.phase !== 'over') {
      const marks = s.phase === 'aim' ? s.marks : [];
      expect(marks.length > 0).toBe(s.phase === 'aim' && s.turns % D.ERUPT_EVERY === D.ERUPT_EVERY - 1);
      const turns = s.turns;
      s = D.tick(s, s.phaseEnd);
      if (!marks.length) continue;
      eruptions++;
      expect(s.phase).toBe('fly');
      expect(s.last!.by).toBeNull();
      expect(s.last!.flights).toHaveLength(D.LAVA_ROCKS);
      s.last!.flights.forEach((f, i) => expect(Math.abs(f.path[f.path.length - 1][0] - marks[i])).toBeLessThan(14));
      expect(s.turns).toBe(turns + 1);
    }
    expect(eruptions).toBeGreaterThan(0);
  });
});

describe('top savaşı deluxe: whole games', () => {
  it.each(MODE_IDS)('%s: random players always reach a result', (mode) => {
    const rng = createRng(77);
    for (let g = 0; g < 6; g++) {
      const teams = [PAIR, FOUR, [['a', 'c', 'e', 'g'], ['b', 'd', 'f', 'h']]][g % 3];
      let s = battle(mode, teams, g % 3, 100 + g);
      let now = T;
      let steps = 0;
      while (s.phase !== 'over') {
        expect(++steps).toBeLessThan(200);
        now = s.phaseEnd;
        if (s.phase === 'aim') {
          const own = D.SPECIALS.filter((k) => s.bag[s.turn!][k] > 0);
          const ammo = own.length && rng() < 0.6 ? own[0] : 'normal';
          s = D.act(s, s.turn!, { t: 'fire', angle: 20 + rng() * 55, power: 45 + rng() * 55, ammo }, now)!;
          expect(s).not.toBeNull();
        } else s = D.tick(s, now);
        for (const c of Object.values(s.cannons)) {
          expect(c.hp).toBeGreaterThanOrEqual(0);
          expect(c.hp).toBeLessThanOrEqual(c.max);
          expect(Number.isFinite(c.x + c.y)).toBe(true);
        }
        // Small enough to send around.
        expect(JSON.stringify(s).length).toBeLessThan(30_000);
      }
      expect(D.result(s)!.ranking.flat().sort()).toEqual(teams.flat().sort());
    }
  });
});
