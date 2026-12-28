import { describe, expect, it } from 'vitest';
import { createRng } from '../src/core/rng';
import { maxPlausible } from '../src/core/records';
import * as Balik from '../src/deniz/balik/logic';
import { AccountBackend, DeviceBackend } from '../src/deniz/backend';
import { DenizError, bossReady, makeMap, newSave, partPrice, refresh, run, stopDamage, stopGold, view, windMult, type Args, type MapNode, type Op, type Save } from '../src/deniz/engine';
import * as Patron from '../src/deniz/patron/logic';
import { PARTS, RULES, gameLevel, targetOf } from '../src/deniz/rules';
import { FISH, GOALS, GOODS, MEETS, STOPS } from '../src/deniz/texts';
import { findGame } from '../src/games/registry';
import sql from '../supabase/deniz.sql?raw';

const DAY = 86_400_000;

/** Drives a save through the engine. */
function sailor(seed = 1, start: Partial<Save> = {}) {
  const rng = createRng(seed);
  const me = {
    now: 0,
    save: { ...newSave(0), ...start } as Save,
    do(op: Op, a: Args = {}) {
      const r = run(me.save, op, a, me.now, rng);
      me.save = r.save;
      return r.out;
    },
    /** Plays the current step with this many stars (or the first choice). */
    stop(stars: number, choice = 0) {
      me.do('go', { i: 0 });
      const t = me.save.trip!;
      const n = t.map[t.step][0];
      return me.do('done', { v: !n.g ? choice : stars ? targetOf(n.g, t.r).at[stars - 1] : 0 });
    },
  };
  return me;
}

describe('Sis Denizi kuralları', () => {
  it('supabase/deniz.sql carries the same numbers', () => {
    const literal = /select '(\{.*\})'::jsonb/.exec(sql)![1];
    expect(JSON.parse(literal)).toEqual(JSON.parse(JSON.stringify(RULES)));
  });

  it('every stop has a playable game with reachable star targets', () => {
    for (const [i, region] of RULES.regions.entries())
      for (const kind of region.kinds) {
        expect(STOPS).toHaveProperty(kind);
        for (const g of RULES.games[kind as keyof typeof RULES.games]) {
          const t = targetOf(g, i + 1);
          expect(GOALS).toHaveProperty(g);
          expect(t.at[0]).toBeGreaterThan(0);
          expect(t.at[0] < t.at[1] && t.at[1] < t.at[2] && t.at[2] <= t.cap, g).toBe(true);
          if (g === 'balik') continue;
          const game = findGame(g)!;
          expect(game.kind).toBe('race');
          expect(t.at[2]).toBeLessThanOrEqual(maxPlausible(game, gameLevel(g, i + 1)));
        }
      }
  });

  it('every meeting, good and fish has its text; chances add up to 100', () => {
    expect(Object.keys(MEETS).sort()).toEqual(Object.keys(RULES.meets).sort());
    for (const [id, choices] of Object.entries(RULES.meets)) {
      expect(MEETS[id].choices).toHaveLength(choices.length);
      for (const c of choices) expect(c.reduce((sum, o) => sum + o[0], 0)).toBe(100);
    }
    for (const g of RULES.goods) expect(GOODS).toHaveProperty(g.id);
    for (const f of RULES.fish.flat()) expect(FISH).toHaveProperty(f.id);
  });

  it('maps have four skill and two choice steps, sails add roads, one cave at most', () => {
    for (let seed = 1; seed <= 200; seed++)
      for (const sail of [0, 1, 2]) {
        const map = makeMap(createRng(seed), 2, { yelken: sail, durbun: 0 });
        const talk = map.filter((n) => !n[0].g);
        expect(map).toHaveLength(6);
        expect(talk).toHaveLength(2);
        expect(map.filter((n) => n.length === 3)).toHaveLength(2 * sail);
        for (const nodes of map) expect(new Set(nodes.map((n) => n.k)).size).toBe(nodes.length);
        expect(map.filter((nodes) => nodes.some((n) => n.k === 'magara')).length).toBeLessThanOrEqual(1);
      }
  });

  it('windy regions have one head wind and one tail wind per skill step', () => {
    for (let seed = 1; seed <= 100; seed++)
      for (const r of [2, 3])
        for (const nodes of makeMap(createRng(seed), r, { yelken: seed % 4, durbun: 3 })) {
          const winds = nodes.map((n) => n.w ?? 0).sort();
          expect(winds.filter((w) => w !== 0)).toEqual(r === 3 && nodes[0].g ? [-1, 1] : []);
          expect(nodes.every((n) => n.m! >= 100)).toBe(true);
        }
  });

  it('head wind pays more but bites, tail wind is safe', () => {
    const n = (w?: 1 | -1): MapNode => ({ k: 'top', g: 'hedef', m: 100, ...(w ? { w } : {}) });
    expect([0, 1, 2, 3].map((s) => stopDamage(n(), s))).toEqual([1, 0, 0, 0]);
    expect([0, 1, 2, 3].map((s) => stopDamage(n(-1), s))).toEqual([2, 2, 0, 0]);
    expect([0, 1, 2, 3].map((s) => stopDamage(n(1), s))).toEqual([0, 0, 0, 0]);
    expect([windMult(n(), 3), windMult(n(-1), 3), windMult(n(1), 2), windMult(n(1), 3)]).toEqual([100, 150, 100, 125]);
  });

  it('Günün Seferi: same map and ship for everyone, one try a day, no wind', () => {
    const a = sailor(1);
    const b = sailor(2, { parts: { govde: 2, yelken: 2, ambar: 2, durbun: 2 }, region: 2, wind: 0 });
    a.now = b.now = DAY;
    a.do('load');
    const { wind } = a.save;
    a.do('gunluk');
    b.do('gunluk');
    expect(a.save.trip!.map).toEqual(b.save.trip!.map);
    expect(b.save.trip!.hull).toBe(RULES.hull + RULES.daily.govde);
    expect(a.save.wind).toBe(wind);
    // Its spyglass, not the player's own, decides what the fog hides.
    expect(view(b.save).trip!.map.slice(1).flat().every((n) => n.m === undefined)).toBe(true);
    a.stop(3);
    const out = a.do('home');
    expect(out).toMatchObject({ end: 'home', daily: true });
    expect(a.save.daily!.score).toBe(out.banked);
    expect(a.save.gold).toBe(out.banked);
    expect(() => a.do('gunluk')).toThrow(DenizError);
    a.now += DAY;
    a.do('gunluk');
    expect(a.save.trip!.d).toBe(2);
  });
});

describe('Sefer', () => {
  it('pays more per star further out and a bonus for the whole way', () => {
    expect(stopGold(3, 1, 0, 100)).toBe(30);
    expect(stopGold(3, 1, 4, 100)).toBe(48);
    const s = sailor(3);
    s.do('start', { r: 1 });
    expect(s.save.wind).toBe(4);
    let out;
    for (let i = 0; i < 6; i++) out = s.stop(3, 1);
    expect(out).toMatchObject({ end: 'full' });
    expect(s.save).toMatchObject({ trip: null, trips: 1, stars: 12, gold: out!.banked, best: out!.banked });
  });

  it('sinks after too many empty stops and keeps only part of the load', () => {
    for (const ambar of [0, 2]) {
      const s = sailor(5);
      s.save.parts.ambar = ambar;
      s.do('start', { r: 1 });
      s.save.trip!.cargo = 100;
      s.save.trip!.hull = 1;
      const n = s.save.trip!.map[0][0];
      expect(n.g).toBeTruthy();
      expect(s.stop(0)).toMatchObject({ stars: 0, hull: -1, end: 'sunk', banked: ambar ? 70 : 50 });
      expect(s.save.trip).toBeNull();
    }
  });

  it('going home keeps the load, but not in the middle of a stop', () => {
    const s = sailor(2);
    s.do('start', { r: 1 });
    const got = s.stop(2).gold!;
    s.do('go', { i: 0 });
    expect(() => s.do('home')).toThrow(DenizError);
    s.do('done', { v: 0 });
    if (s.save.trip) s.do('home');
    expect(got).toBeGreaterThan(0);
    expect(s.save.trip).toBeNull();
  });

  it('a stop opened again pays at most two stars and keeps its seed', () => {
    const s = sailor(4);
    s.do('start', { r: 1 });
    s.do('go', { i: 1 });
    const { seed } = s.save.trip!.cur!;
    s.do('go', { i: 0 });
    expect(s.save.trip!.cur).toMatchObject({ i: 1, seed, tries: 2 });
    const n = s.save.trip!.map[0][1];
    expect(s.do('done', { v: targetOf(n.g!, 1).at[2] }).stars).toBe(2);
  });

  it('rejects impossible scores, closed regions and sailing without wind', () => {
    const s = sailor(6);
    expect(() => s.do('start', { r: 2 })).toThrow('kapalı');
    s.do('start', { r: 1 });
    s.do('go', { i: 0 });
    for (const v of [-1, 1e6, 1.5]) expect(() => s.do('done', { v })).toThrow(DenizError);
    const calm = sailor(6, { wind: 0 });
    expect(() => calm.do('start', { r: 1 })).toThrow('rüzgâr');
  });

  it('goods change on the way: silk grows, glass cracks after a bad stop', () => {
    const trip = (choice: number, stars: number) => {
      const s = sailor(9);
      s.do('start', { r: 1 });
      const map: MapNode[][] = [[{ k: 'pazar', m: 100 }], ...Array.from({ length: 5 }, () => [{ k: 'top', g: 'hedef', m: 100 } as MapNode])];
      s.save.trip = { ...s.save.trip!, map, hull: 9 };
      s.stop(0, choice);
      s.stop(stars);
      s.stop(stars);
      return s.save.trip!.goods[0].v;
    };
    expect([trip(0, 1), trip(1, 1), trip(2, 1), trip(2, 2)]).toEqual([15, 16, 4, 32]);
  });

  it('hides rewards until the spyglass can see them', () => {
    const s = sailor(8);
    s.do('start', { r: 1 });
    const seen = (durbun: number) => view({ ...s.save, parts: { ...s.save.parts, durbun } }).trip!.map.map((n) => n.every((x) => x.m !== undefined));
    expect(seen(0)).toEqual([false, false, false, false, false, false]);
    expect(seen(1)).toEqual([true, false, false, false, false, false]);
    expect(seen(2)).toEqual(Array(6).fill(true));
  });
});

describe('Liman', () => {
  it('wind comes back daily up to the limit', () => {
    const s = { ...newSave(0), wind: 0 };
    expect(refresh(s, DAY).wind).toBe(5);
    expect(refresh(s, 9 * DAY).wind).toBe(10);
    expect(refresh(s, 1000)).toBe(s);
  });

  it('a region that came out later opens for those who already beat the boss before it', () => {
    expect(refresh({ ...newSave(0), region: 2, bosses: 2 }, 0).region).toBe(3);
    expect(refresh({ ...newSave(0), region: 2, bosses: 1 }, 0).region).toBe(2);
    expect(refresh({ ...newSave(0), region: 3, bosses: 3 }, 0).region).toBe(3);
  });

  it('parts and the boss open the next region step by step', () => {
    const s = sailor(1, { gold: 100_000 });
    expect(bossReady(s.save, 1)).toBe(false);
    for (const p of PARTS) s.do('buy', { p });
    expect(partPrice(s.save, 'govde')).toBeNull();
    expect(() => s.do('buy', { p: 'govde' })).toThrow(DenizError);
    s.do('boss', { r: 1 });
    expect(s.do('bossdone', { v: 80 })).toMatchObject({ won: false, gold: 0 });
    expect(s.save.fails).toBe(1);
    expect(() => s.do('bossdone', { v: 100 })).toThrow(DenizError);
    s.do('boss', { r: 1 });
    expect(s.do('bossdone', { v: 100 })).toMatchObject({ won: true, gold: 200 });
    expect(s.save).toMatchObject({ region: 2, bosses: 1, fails: 0 });
    expect(partPrice(s.save, 'govde')).toBe(RULES.regions[1].cost);
    expect(() => s.do('boss', { r: 1 })).toThrow(DenizError);
  });
});

describe('Kayıt yeri', () => {
  it('the trial has one voyage; the device copy survives a reload', async () => {
    const trial = new DeviceBackend('trial');
    expect((await trial.call('start', { r: 1 })).save.wind).toBe(0);
    await trial.call('home');
    await expect(trial.call('start', { r: 1 })).rejects.toThrow('rüzgâr');
    const m = new Map<string, string>();
    const kv = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
    await new DeviceBackend('device', kv).call('start', { r: 1 });
    expect((await new DeviceBackend('device', kv).call('load')).save.trip).toMatchObject({ r: 1, step: 0 });
  });
  it('the account copy goes through one server function', async () => {
    const calls: unknown[] = [];
    const save = newSave(0);
    const b = new AccountBackend({ rpc: async (fn, args) => (calls.push([fn, args]), { save, out: {} }) });
    expect((await b.call('buy', { p: 'govde' })).save).toBe(save);
    expect(calls).toEqual([['deniz', { op: 'buy', arg: { p: 'govde' } }]]);
    await expect(new AccountBackend({ rpc: async () => null }).call('load')).rejects.toThrow();
  });
});

describe('Balık avı', () => {
  /** Follows the fish with this many steps of delay. */
  const fish = (seed: number, level: number, lag: number) => {
    let f = Balik.init();
    const past: Balik.Fishing[] = [];
    for (let i = 0; i < 45 / Balik.STEP; i++) {
      past.push(f);
      f = Balik.step(f, seed, level, past[Math.max(0, i - lag)].fish - f.net - f.v * 0.18 > 0);
    }
    return f.score;
  };
  it('three stars are in reach of a quick player, none come for doing nothing', () => {
    for (const level of [0, 1, 2]) {
      const at = targetOf('balik', level + 1).at;
      const scores = [1, 2, 3, 4, 5, 6, 7, 8, 9].map((s) => fish(s, level, 15)).sort((a, b) => a - b);
      expect(scores[4]).toBeGreaterThanOrEqual(at[2]);
      let idle = Balik.init();
      for (let i = 0; i < 45 / Balik.STEP; i++) idle = Balik.step(idle, 1, level, false);
      expect(idle.score).toBeLessThan(at[0]);
    }
  });
});

describe('Patron', () => {
  /** Tries a few places in its head and sails to the one that keeps the ship whole. */
  const fight = (seed: number, r: number, idle = false) => {
    let f = Patron.init(RULES.hull + r, r);
    let to = 50;
    for (let i = 0; f.t < Patron.DURATION && f.hull > 0 && f.hp > 0; i++) {
      if (!idle && i % 24 === 0) {
        let best = -Infinity;
        for (let x = 6; x <= 94; x += 8) {
          let v = -Math.abs(x - (f.boss + f.dir * 14)) * 0.6;
          let g = f;
          for (let k = 0; k < 130 && g.hull === f.hull; k++) g = Patron.step(g, seed, r, x);
          if (g.hull < f.hull) v -= 500;
          if (v > best) [best, to] = [v, x];
        }
      }
      f = Patron.step(f, seed, r, to);
    }
    return f;
  };
  // One test per boss: the fights are simulated step by step, and all of them together come too close to the time limit on CI.
  it.each([1, 2, 3])('boss %i can be beaten, but not by standing still', (r) => {
    const wins = Array.from({ length: 3 }, (_, s) => Patron.scoreOf(fight(s + 1, r)) === 100).filter(Boolean).length;
    expect(wins, `boss ${r}`).toBe(3);
    const lazy = fight(1, r, true);
    expect(lazy.hull).toBe(0);
    expect(Patron.scoreOf(lazy)).toBeLessThan(100);
    // Losing makes the next fight easier, up to a point.
    expect(Patron.phaseHp(r, 1)).toBeLessThan(Patron.phaseHp(r));
    expect(Patron.phaseHp(r, 9)).toBe(Patron.phaseHp(r, 4));
  });
});
