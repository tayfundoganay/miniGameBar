import type { Rng } from '../core/rng';
import { createRng, pick, randInt, shuffle } from '../core/rng';
import { PARTS, REGION_COUNT, RULES, starsFor, targetOf, type PartId, type StopKind } from './rules';

/**
 * Rules of Sis Denizi on the device: the guest's trial voyage and `?yerel`
 * mode. With an account the server runs the same steps (`supabase/deniz.sql`)
 * and this file is only used for prices and previews.
 */

export interface MapNode {
  k: StopKind;
  /** Game played at this stop (skill stops). */
  g?: string;
  /** Reward multiplier in percent; missing while hidden by the fog. */
  m?: number;
  /** Windy regions: 1 = wind from behind, -1 = head wind. */
  w?: 1 | -1;
}

export interface Current {
  /** Chosen option of this step. */
  i: number;
  seed: number;
  at: number;
  /** How often the stop was opened; from the second time on it pays at most two stars. */
  tries: number;
  /** Meeting id (karşılaşma). */
  e?: string;
}

export interface Good {
  k: string;
  v: number;
}

export interface LogEntry {
  k: StopKind;
  /** Stars of a skill stop, or -1. */
  s: number;
  /** Gold gained or lost. */
  c: number;
}

export interface Trip {
  /** Günün Seferi: the day it belongs to. */
  d?: number;
  r: number;
  step: number;
  hull: number;
  cargo: number;
  goods: Good[];
  map: MapNode[][];
  log: LogEntry[];
  cur: Current | null;
}

export interface Save {
  day: number;
  wind: number;
  gold: number;
  parts: Record<PartId, number>;
  /** Highest open region. */
  region: number;
  /** Bosses beaten. */
  bosses: number;
  /** Fights lost against the next boss. */
  fails: number;
  fish: Record<string, number>;
  trips: number;
  stars: number;
  best: number;
  trip: Trip | null;
  boss: { r: number; seed: number; at: number } | null;
  /** Device mode only: today's Günün Seferi. The server keeps these in their own table. */
  daily?: { day: number; score: number | null };
}

/** Günün Seferi as the harbour shows it. */
export interface Daily {
  r: number;
  played: boolean;
  /** Own result; null while unplayed or not brought home. */
  score: number | null;
  rank: number | null;
  /** Everyone who finished today. */
  count: number;
  top: { n: string; s: number; me: boolean }[];
  /** Yesterday's winner. */
  last: { n: string; s: number } | null;
}

/** What one action did, for the result card. */
export interface Outcomes {
  stars?: number;
  gold?: number;
  hull?: number;
  fish?: string;
  newFish?: boolean;
  /** The voyage ended: how, and what reached the harbour. */
  end?: 'home' | 'full' | 'sunk';
  banked?: number;
  won?: boolean;
  /** The voyage that ended was Günün Seferi. */
  daily?: boolean;
}

export type Op = 'load' | 'start' | 'gunluk' | 'go' | 'done' | 'home' | 'buy' | 'boss' | 'bossdone';
export type Args = { r?: number; i?: number; v?: number; p?: PartId };
export interface Reply {
  save: Save;
  out: Outcomes;
  /** Only in the harbour. */
  daily?: Daily | null;
}

export class DenizError extends Error {}

/** Day number in Türkiye (UTC+3); the wind comes back at midnight. */
export const dayOf = (ms: number) => Math.floor((ms + 3 * 3600_000) / 86_400_000);

export function newSave(now: number): Save {
  return {
    day: dayOf(now),
    wind: RULES.windPerDay,
    gold: 0,
    parts: { govde: 0, yelken: 0, ambar: 0, durbun: 0 },
    region: 1,
    bosses: 0,
    fails: 0,
    fish: {},
    trips: 0,
    stars: 0,
    best: 0,
    trip: null,
    boss: null,
  };
}

/** Parts of the ship at sea: Günün Seferi lends everyone the same one. */
export const ship = (s: Save) => (s.trip?.d ? RULES.daily : s.parts);
export const maxHull = (s: Save) => RULES.hull + ship(s).govde;
export const dailyRegion = (day: number) => 1 + (day % REGION_COUNT);
const base = (r: number) => RULES.regions[r - 1].base;
/** Gold for `loot` tenths of a star. */
export const lootGold = (loot: number, r: number) => Math.trunc((loot * base(r)) / 10);
export const stopGold = (stars: number, r: number, step: number, mult: number) =>
  Math.floor((base(r) * stars * mult * (100 + RULES.depth * step)) / 10_000);
/** What the wind makes of a stop's multiplier. */
export const windMult = (n: MapNode, sail: number) => {
  const { head, tail, tailSail } = RULES.wind;
  return Math.trunc(((n.m ?? 100) * (n.w === -1 ? head : n.w === 1 ? (sail >= 3 ? tailSail : tail) : 100)) / 100);
};
/** Hull lost at a stop with this many stars. */
export const stopDamage = (n: MapNode, stars: number) => (n.w === 1 ? 0 : n.w === -1 ? (stars < 2 ? RULES.wind.hurt : 0) : stars < 1 ? 1 : 0);
export const goodsGold = (t: Trip) => t.goods.reduce((sum, g) => sum + lootGold(g.v, t.r), 0);
export const savedShare = (s: Save) => RULES.saved + RULES.savedPerHold * ship(s).ambar;
/** Price of a part's next level, or null when it cannot grow (yet). */
export function partPrice(s: Save, p: PartId): number | null {
  const lvl = s.parts[p];
  return lvl < RULES.maxPart && lvl < s.region ? RULES.regions[lvl].cost : null;
}
export const bossReady = (s: Save, r: number) => s.region >= r && s.bosses === r - 1 && PARTS.every((p) => s.parts[p] >= r);

/** Fills the sails for the days gone by, and opens regions that came out after their boss was beaten. */
export function refresh(old: Save, now: number): Save {
  const day = dayOf(now);
  const region = Math.max(old.region, Math.min(REGION_COUNT, old.bosses + 1));
  const s = region > old.region ? { ...old, region } : old;
  if (day <= s.day) return s;
  return { ...s, day, wind: Math.max(s.wind, Math.min(RULES.windMax, s.wind + RULES.windPerDay * (day - s.day))) };
}

export function makeMap(rng: Rng, r: number, parts: Pick<Record<PartId, number>, 'yelken' | 'durbun'>): MapNode[][] {
  const windy = RULES.regions[r - 1].windy;
  const reward = () => {
    const m = pick(rng, RULES.mult);
    return m < 100 && parts.durbun >= RULES.richSpy ? 130 : m;
  };
  const talk = pick(rng, [
    [1, 3],
    [1, 4],
    [2, 4],
  ]);
  let skillSteps = 0;
  let cave = false;
  return Array.from({ length: RULES.steps }, (_, step) => {
    if (talk.includes(step)) return shuffle<MapNode>(rng, [{ k: 'pazar', m: 100 }, { k: 'karsilasma', m: 100 }]);
    const options = skillSteps++ < 2 * parts.yelken ? 3 : 2;
    const kinds = shuffle(rng, RULES.regions[r - 1].kinds.filter((k) => !(cave && k === 'magara'))).slice(0, options);
    if (kinds.includes('magara')) cave = true;
    const winds = windy ? shuffle(rng, kinds.map((_, i) => i)) : [];
    return kinds.map((k, i) => {
      const n: MapNode = { k: k as StopKind, g: pick(rng, RULES.games[k as keyof typeof RULES.games]), m: reward() };
      return i === winds[0] ? { ...n, w: -1 } : i === winds[1] ? { ...n, w: 1 } : n;
    });
  });
}

/** What the player may see: the fog hides rewards the spyglass cannot reach. */
export function view(s: Save): Save {
  if (!s.trip) return s;
  const { step, cur } = s.trip;
  const spy = ship(s).durbun;
  const map = s.trip.map.map((nodes, at) =>
    nodes.map((n, i) => {
      const seen = at < step || spy >= 2 || (at === step && (spy >= 1 || cur?.i === i));
      if (seen) return n;
      const { m: _hidden, ...rest } = n;
      return rest;
    }),
  );
  return { ...s, trip: { ...s.trip, map } };
}

function endTrip(s: Save, how: 'home' | 'full' | 'sunk'): Reply {
  const t = s.trip!;
  const share = how === 'full' ? RULES.full : how === 'sunk' ? savedShare(s) : 100;
  const banked = Math.floor(((t.cargo + goodsGold(t)) * share) / 100);
  return {
    save: {
      ...s,
      trip: null,
      gold: s.gold + banked,
      trips: s.trips + 1,
      best: Math.max(s.best, banked),
      ...(t.d && s.daily ? { daily: { ...s.daily, score: banked } } : {}),
    },
    out: { end: how, banked, ...(t.d ? { daily: true } : {}) },
  };
}

function catchFish(s: Save, rng: Rng, r: number, stars: number): { fish: string; bonus: number; fresh: boolean } {
  const list = RULES.fish[r - 1].slice(0, stars + 1);
  let roll = rng() * list.reduce((sum, f) => sum + f.w, 0);
  const f = list.find((x) => (roll -= x.w) < 0) ?? list[0];
  const fresh = !s.fish[f.id];
  return { fish: f.id, fresh, bonus: fresh ? lootGold(f.bonus, r) : 0 };
}

function done(s: Save, rng: Rng, v: number): Reply {
  const t = s.trip!;
  const cur = t.cur!;
  const node = t.map[t.step][cur.i];
  const out: Outcomes = {};
  let { cargo, hull } = t;
  let goods = t.goods;
  let fish = s.fish;
  let stars = -1;
  if (node.k === 'pazar') {
    const g = RULES.goods[v];
    if (!g) throw new DenizError('Geçersiz seçim.');
    goods = [...goods, { k: g.id, v: g.worth }];
  } else if (node.k === 'karsilasma') {
    const outcomes = RULES.meets[cur.e!][v];
    if (!outcomes) throw new DenizError('Geçersiz seçim.');
    let roll = rng() * 100;
    const [, loot, dh] = outcomes.find((o) => (roll -= o[0]) < 0) ?? outcomes[0];
    const next = Math.max(0, cargo + lootGold(loot, t.r));
    out.gold = next - cargo;
    cargo = next;
    const h = Math.min(maxHull(s), hull + dh);
    out.hull = h - hull;
    hull = h;
  } else {
    const target = targetOf(node.g!, t.r);
    if (!Number.isInteger(v) || v < 0 || v > target.cap) throw new DenizError('Bu skor geçerli değil.');
    stars = Math.min(starsFor(v, target.at), cur.tries > 1 ? 2 : 3);
    let gold = stopGold(stars, t.r, t.step, windMult(node, ship(s).yelken));
    if (node.k === 'balik' && stars > 0) {
      const c = catchFish(s, rng, t.r, stars);
      fish = { ...fish, [c.fish]: (fish[c.fish] ?? 0) + 1 };
      gold += c.bonus;
      out.fish = c.fish;
      out.newFish = c.fresh;
    }
    out.stars = stars;
    out.gold = gold;
    out.hull = 0 - stopDamage(node, stars);
    cargo += gold;
    hull += out.hull;
  }
  // Goods already on board age with every stop.
  const aged = t.goods.map((g) => {
    const rule = RULES.goods.find((x) => x.id === g.k)!;
    return { k: g.k, v: Math.max(0, g.v + rule.grow + (stars === 0 || stars === 1 ? rule.crack : 0)) };
  });
  goods = [...aged, ...goods.slice(t.goods.length)];
  const next: Save = {
    ...s,
    fish,
    stars: s.stars + Math.max(0, stars),
    trip: { ...t, cargo, hull, goods, cur: null, step: t.step + 1, log: [...t.log, { k: node.k, s: stars, c: out.gold ?? 0 }] },
  };
  if (hull <= 0) {
    const e = endTrip(next, 'sunk');
    return { save: e.save, out: { ...out, ...e.out } };
  }
  if (t.step + 1 >= RULES.steps) {
    const e = endTrip(next, 'full');
    return { save: e.save, out: { ...out, ...e.out } };
  }
  return { save: next, out };
}

/** Runs one action. Throws `DenizError` when it is not allowed. */
export function run(prev: Save, op: Op, a: Args, now: number, rng: Rng): Reply {
  const s = refresh(prev, now);
  const t = s.trip;
  const seed = () => randInt(rng, 1, 2_000_000_000);
  switch (op) {
    case 'load':
      return { save: s, out: {} };
    case 'start': {
      const r = a.r ?? 1;
      if (t) throw new DenizError('Zaten seferdesin.');
      if (r < 1 || r > s.region) throw new DenizError('Bu bölge henüz kapalı.');
      if (s.wind < 1) throw new DenizError('Bugünlük rüzgâr bitti.');
      const trip: Trip = { r, step: 0, hull: maxHull(s), cargo: 0, goods: [], map: makeMap(rng, r, s.parts), log: [], cur: null };
      return { save: { ...s, wind: s.wind - 1, trip }, out: {} };
    }
    case 'gunluk': {
      const day = dayOf(now);
      if (t) throw new DenizError('Zaten seferdesin.');
      if (s.boss) throw new DenizError('Önce dövüşü bitir.');
      if (s.daily?.day === day) throw new DenizError('Bugünün seferine çıktın.');
      const r = dailyRegion(day);
      const map = makeMap(createRng(day), r, RULES.daily);
      const trip: Trip = { d: day, r, step: 0, hull: RULES.hull + RULES.daily.govde, cargo: 0, goods: [], map, log: [], cur: null };
      return { save: { ...s, trip, daily: { day, score: null } }, out: {} };
    }
    case 'go': {
      if (!t) throw new DenizError('Seferde değilsin.');
      if (t.cur) return { save: { ...s, trip: { ...t, cur: { ...t.cur, at: now, tries: t.cur.tries + 1 } } }, out: {} };
      const node = t.map[t.step][a.i ?? -1];
      if (!node) throw new DenizError('Geçersiz durak.');
      const cur: Current = { i: a.i!, seed: seed(), at: now, tries: 1 };
      if (node.k === 'karsilasma') cur.e = pick(rng, Object.keys(RULES.meets));
      return { save: { ...s, trip: { ...t, cur } }, out: {} };
    }
    case 'done':
      if (!t?.cur) throw new DenizError('Açık bir durak yok.');
      return done(s, rng, a.v ?? -1);
    case 'home':
      if (!t || t.cur) throw new DenizError('Önce bu durağı bitir.');
      return endTrip(s, 'home');
    case 'buy': {
      const p = a.p!;
      const price = PARTS.includes(p) ? partPrice(s, p) : null;
      if (t) throw new DenizError('Gemi seferdeyken geliştirilemez.');
      if (price === null) throw new DenizError('Bu parça şimdilik en üst seviyede.');
      if (s.gold < price) throw new DenizError('Altının yetmiyor.');
      return { save: { ...s, gold: s.gold - price, parts: { ...s.parts, [p]: s.parts[p] + 1 } }, out: {} };
    }
    case 'boss': {
      const r = a.r ?? 1;
      if (t) throw new DenizError('Önce seferi bitir.');
      if (!bossReady(s, r)) throw new DenizError('Patrona hazır değilsin.');
      if (s.wind < 1) throw new DenizError('Bugünlük rüzgâr bitti.');
      return { save: { ...s, wind: s.wind - 1, boss: { r, seed: seed(), at: now } }, out: {} };
    }
    case 'bossdone': {
      if (!s.boss) throw new DenizError('Açık bir dövüş yok.');
      const { r } = s.boss;
      const won = a.v === 100;
      const gold = won ? base(r) * RULES.bossGold : 0;
      const after = won ? { bosses: r, fails: 0, region: Math.min(REGION_COUNT, r + 1), gold: s.gold + gold } : { fails: s.fails + 1 };
      return { save: { ...s, ...after, boss: null }, out: { won, gold } };
    }
  }
}
