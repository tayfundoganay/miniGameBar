import { describe, expect, it } from 'vitest';
import { maxPlausible } from '../src/core/records';
import { findGame } from '../src/games/registry';
import * as Depo from '../src/games/depo/logic';
import * as Dir from '../src/games/direksiyon/logic';
import * as Gir from '../src/games/girdap/logic';
import * as Tac from '../src/games/taclar/logic';
import * as Zin from '../src/games/zindan/logic';

const LEVELS = [0, 1, 2];
const SEEDS = [1, 7, 42, 999, 123456];

describe('zor tek kişilik oyunlar', () => {
  it('can be played alone, are tagged Zor and stay under the server record cap', () => {
    for (const id of ['girdap', 'direksiyon', 'taclar', 'depo', 'zindan']) {
      const g = findGame(id)!;
      expect(g).toMatchObject({ kind: 'race', minPlayers: 1, difficulty: 'zor' });
      // 5000 is the default in supabase/records.sql.
      for (const level of LEVELS) expect(maxPlausible(g as any, level)).toBeLessThanOrEqual(5000);
    }
  });
});

describe('Girdap', () => {
  /** Heads for the closest open side of the next wall. */
  const steer = (w: Gir.Whirl, rings: Gir.Ring[]) => {
    const r = rings[w.next];
    const ring = w.z >= r.at ? rings[w.next + 1] : r;
    const at = (((w.a / Gir.SECTOR) % 6) + 6) % 6;
    let best = 9;
    ring.shut.forEach((shut, i) => {
      if (shut) return;
      const off = ((i + 0.5 - at + 9) % 6) - 3;
      if (Math.abs(off) < Math.abs(best)) best = off;
    });
    return Math.abs(best) < 0.05 ? 0 : Math.sign(best);
  };
  it('has a way through every wall, at every level, up to the last second', () => {
    for (const level of LEVELS)
      for (const seed of SEEDS) {
        const rings = Gir.course(seed, level);
        expect(rings).toEqual(Gir.course(seed, level));
        let w = Gir.init();
        while (w.t < Gir.DURATION) w = Gir.step(w, rings, level, steer(w, rings));
        expect(w.lives).toBe(Gir.LIVES);
        expect(w.score).toBeGreaterThan(80);
        expect(w.score).toBeLessThanOrEqual(Gir.maxScore(level));
      }
  });
  it('ends soon for someone who does not move, and gets faster', () => {
    const rings = Gir.course(3, 1);
    let w = Gir.init();
    while (!w.dead && w.t < Gir.DURATION) w = Gir.step(w, rings, 1, 0);
    expect(w.dead).toBe(true);
    expect(w.t).toBeLessThan(40);
    expect(Gir.speedAt(60, 1)).toBeGreaterThan(Gir.speedAt(5, 1));
  });
});

describe('Çift Direksiyon', () => {
  it('can be driven without a mistake at every level', () => {
    for (const level of LEVELS)
      for (const seed of SEEDS) {
        let d = Dir.init();
        while (d.t < Dir.DURATION) {
          for (const side of [0, 1] as const) {
            const th = Dir.thingAt(seed, side, d.next[side], level);
            const want = th.star ? th.lane : 1 - th.lane;
            if (d.lane[side] !== want) d = Dir.toggle(d, side);
          }
          d = Dir.step(d, seed, level);
          expect(d.last.kind === 'star' || d.last.n === 0).toBe(true);
        }
        expect(d.lives).toBe(Dir.LIVES);
        expect(d.score).toBeLessThanOrEqual(Dir.maxScore(level));
      }
  });
  it('costs a life to hit a barrel and the multiplier to miss a star', () => {
    let d = { ...Dir.init(), streak: 25 };
    expect(Dir.multOf(d.streak)).toBe(3);
    while (d.last.n === 0 || d.last.kind === 'star') d = Dir.step(d, 5, 1);
    expect(d.streak).toBe(0);
    while (!d.dead && d.t < 200) d = Dir.step(d, 5, 1);
    expect(d.lives).toBe(0);
  });
  it('swerving things end in their own lane before they reach the car', () => {
    const th = { at: 0, lane: 1, star: false, swerve: true };
    expect(Dir.crossAt(th, 100)).toBe(0);
    expect(Dir.crossAt(th, 40)).toBe(1);
  });
});

describe('Taçlar', () => {
  it('every board has exactly one solution and regions in one piece', () => {
    for (const level of LEVELS)
      for (const seed of SEEDS)
        for (const n of [0, 1, 3, 6]) {
          const p = Tac.board(seed, level, n);
          expect(p).toEqual(Tac.board(seed, level, n));
          expect(p.size).toBe(Tac.sizeOf(level, n));
          expect(Tac.solve(p.size, p.region, 5)).toEqual([p.solution]);
          for (let r = 0; r < p.size; r++) {
            const cells = p.region.flatMap((x, i) => (x === r ? [i] : []));
            const seen = new Set([cells[0]]);
            for (const i of seen)
              for (const j of cells) {
                const dx = Math.abs((i % p.size) - (j % p.size));
                const dy = Math.abs(Math.floor(i / p.size) - Math.floor(j / p.size));
                if (dx + dy === 1) seen.add(j);
              }
            expect(seen.size).toBe(cells.length);
          }
          const crowns = p.solution.map((c, r) => r * p.size + c);
          expect(Tac.isSolved(p, crowns)).toBe(true);
          expect(Tac.isSolved(p, crowns.slice(1))).toBe(false);
        }
  });
  it('marks crowns that touch or share a line or colour', () => {
    const p = Tac.board(1, 1, 0);
    expect(Tac.clashes(p, [0, 1])).toEqual(new Set([0, 1]));
    expect(Tac.clashes(p, [0, p.size + 1])).toEqual(new Set([0, p.size + 1]));
    expect(Tac.pointsFor(7, 0)).toBe(7);
    expect(Tac.pointsFor(7, 5)).toBe(1);
  });
});

describe('Depo', () => {
  /** Fewest pushes that solve a room, found forwards and without the generator's help. */
  const solve = (r: Depo.Room): number => {
    const key = (boxes: number[], player: number) => `${[...boxes].sort((a, b) => a - b)}|${Math.min(...Depo.reach(r.w, r.walls, boxes, player).keys())}`;
    let layer: Depo.Pos[] = [r];
    const seen = new Set([key(r.boxes, r.player)]);
    for (let depth = 0; layer.length; depth++) {
      const next: Depo.Pos[] = [];
      for (const s of layer) {
        if (Depo.isDone(r, s.boxes)) return depth;
        const area = Depo.reach(r.w, r.walls, s.boxes, s.player);
        for (const b of s.boxes)
          for (const d of Depo.dirs(r.w)) {
            if (!area.has(b - d)) continue;
            const m = Depo.move(r, { boxes: s.boxes, player: b - d }, d);
            if (!m) continue;
            const k = key(m.boxes, m.player);
            if (seen.has(k)) continue;
            seen.add(k);
            next.push(m);
          }
      }
      layer = next;
    }
    return -1;
  };
  it('every room is solvable in exactly the promised number of pushes', () => {
    for (const level of LEVELS)
      for (const seed of [1, 42, 999])
        for (const n of [0, 2, 4]) {
          const r = Depo.room(seed, level, n);
          expect(r).toEqual(Depo.room(seed, level, n));
          expect(r.boxes.some((b) => r.marks.includes(b))).toBe(false);
          expect(r.par).toBeGreaterThanOrEqual(4);
          expect(solve(r)).toBe(r.par);
        }
  });
  it('pushes one box at a time and knows a dead corner', () => {
    // #######
    // #.....#
    const w = 7;
    const walls = Array.from({ length: 21 }, (_, i) => i < 7 || i >= 14 || i % 7 === 0 || i % 7 === 6);
    const r = { w, walls, marks: [11] };
    expect(Depo.move(r, { player: 8, boxes: [9] }, 1)).toEqual({ player: 9, boxes: [10], pushed: true });
    expect(Depo.move(r, { player: 8, boxes: [9, 10] }, 1)).toBeNull();
    expect(Depo.move(r, { player: 8, boxes: [9] }, -1)).toBeNull();
    expect(Depo.isStuck(r, 12)).toBe(true);
    expect(Depo.isStuck(r, 11)).toBe(false);
  });
});

describe('Zindan', () => {
  const card = (id: number, kind: Zin.Kind, v: number, fuse?: number): Zin.Card => ({ id, kind, v, ...(fuse ? { fuse } : {}) });
  const base = (): Zin.Dungeon => ({ ...Zin.init(1, 1), cards: [0, 1, 2, 3, -1, 5, 6, 7, 8].map((i) => (i < 0 ? null : card(i, 'gold', 1))) });

  it('fights with the sword first, then with health', () => {
    const d = { ...base(), sword: 3 };
    d.cards[1] = card(1, 'monster', 5);
    const n = Zin.step(d, 1, 1, 1)!;
    expect(n).toMatchObject({ hp: 10, sword: 0, gold: 5, hero: 1 });
    expect(Zin.step(d, 0, 1, 1)).toBeNull();
  });
  it('slides the cards behind the hero and deals the next one', () => {
    const d = base();
    const n = Zin.step(d, 1, 1, 1)!;
    expect(n.cards[4]!.id).toBe(7);
    expect(n.cards[7]).toEqual(Zin.cardAt(1, d.dealt, 1));
    expect(n.cards[1]).toBeNull();
  });
  it('bombs turn neighbouring monsters into gold and hurt a hero next to them', () => {
    const d = base();
    d.cards[0] = card(20, 'bomb', 4, 1);
    d.cards[3] = card(21, 'monster', 3);
    const away = Zin.step(d, 5, 1, 1)!;
    // Walking right slides place 3 into place 4, away from the bomb.
    expect(away.cards[4]).toMatchObject({ kind: 'monster', v: 3 });
    expect(away.hp).toBe(12);
    const below = Zin.step(d, 7, 1, 1)!;
    expect(below.cards[3]).toMatchObject({ kind: 'gold', v: 3 });
    expect(Zin.step(d, 1, 1, 1)!.hp).toBe(8);
  });
  it('rewards thinking ahead: a careful player beats a random one by far', () => {
    const worth = (d: Zin.Dungeon) => (d.dead ? d.gold - 1000 : d.gold + d.hp * 2 + d.sword);
    const look = (d: Zin.Dungeon, seed: number, k: number): number =>
      !k || d.dead ? worth(d) : Math.max(...Zin.near(d.hero).map((t) => look(Zin.step(d, t, seed, 1)!, seed, k - 1)));
    const play = (seed: number, clever: boolean) => {
      let d = Zin.init(seed, 1);
      for (let i = 0; !d.dead && i < 400; i++) {
        const ways = Zin.near(d.hero);
        const to = clever ? ways.reduce((a, b) => (look(Zin.step(d, b, seed, 1)!, seed, 2) > look(Zin.step(d, a, seed, 1)!, seed, 2) ? b : a)) : ways[(i * 7 + seed) % ways.length];
        d = Zin.step(d, to, seed, 1)!;
      }
      expect(d.dead).toBe(true);
      return d.gold;
    };
    const sum = (clever: boolean) => Array.from({ length: 12 }, (_, s) => play(s * 31 + 1, clever)).reduce((a, b) => a + b, 0);
    expect(sum(true)).toBeGreaterThan(sum(false) * 2.5);
  });
});
