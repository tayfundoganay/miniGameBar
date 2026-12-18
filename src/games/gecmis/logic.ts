import { createRng, type Rng } from '../../core/rng';
import { rankByScore } from '../../core/ranking';
import type { GameResult, PlayerId } from '../../core/types';
import { DIRS, isDir, runSteps, type Dir } from '../arena/kit';

/**
 * Geçmişin Peşinde: collect coins in an arena, but every move you make comes
 * back a few seconds later as a ghost that walks your old path. Touching any
 * ghost (yours too) knocks two coins out of your pocket. The longer the game
 * goes, the more crowded the past gets.
 */

export const SIZE = 13;
export const STEP_MS = 250;
export const READY_MS = 3_000;
export const STUN_MS = 1_000;
export const SAFE_MS = 2_500;
export const LOSS = 2;
export const STAR_EVERY_MS = 12_000;
export const STAR_VALUE = 3;

/** Per level: round length and how many steps behind each ghost walks (4 steps = 1 s). */
export const LEVELS = [
  { seconds: 60, delays: [24] },
  { seconds: 75, delays: [16, 32] },
  { seconds: 90, delays: [12, 24, 36] },
];

export interface Walker {
  x: number;
  y: number;
  dir: Dir | null;
  coins: number;
  stunUntil: number;
  safeUntil: number;
  /** Recent cells, oldest first (x, y pairs), long enough for the slowest ghost. */
  trail: number[];
}

export interface Coin {
  x: number;
  y: number;
  v: number;
}

export interface GecmisState {
  level: number;
  order: PlayerId[];
  gone: PlayerId[];
  rocks: number[];
  heroes: Record<PlayerId, Walker>;
  coins: Coin[];
  stepAt: number;
  startAt: number;
  endAt: number;
  nextStar: number;
  seed: number;
  spawns: number;
  hits: { id: number; x: number; y: number; at: number }[];
  hitId: number;
  done: boolean;
}

export type GecmisAction = { t: 'dir'; d: Dir | null };

export const active = (s: GecmisState) => s.order.filter((p) => !s.gone.includes(p));
const maxDelay = (s: GecmisState) => Math.max(...LEVELS[s.level].delays);
const coinTarget = (n: number) => n + 4;
const SPAWNS: [number, number][] = [
  [1, 1], [SIZE - 2, SIZE - 2], [SIZE - 2, 1], [1, SIZE - 2], [6, 1], [6, SIZE - 2], [1, 6], [SIZE - 2, 6],
];

export const blocked = (s: Pick<GecmisState, 'rocks'>, x: number, y: number) => x < 0 || y < 0 || x >= SIZE || y >= SIZE || s.rocks.includes(y * SIZE + x);

/** Where each ghost of a walker is now (a ghost appears once the trail is long enough). */
export function ghosts(s: GecmisState, id: PlayerId): [number, number][] {
  const h = s.heroes[id];
  const out: [number, number][] = [];
  const steps = h.trail.length / 2;
  for (const d of LEVELS[s.level].delays) {
    if (steps <= d) continue;
    const i = (steps - 1 - d) * 2;
    out.push([h.trail[i], h.trail[i + 1]]);
  }
  return out;
}

function rngFor(s: GecmisState) {
  return createRng((s.seed ^ Math.imul(s.spawns + 1, 0x85ebca6b)) >>> 0);
}

function addCoin(s: GecmisState, v: number, near?: [number, number]): GecmisState {
  const rng = rngFor(s);
  for (let i = 0; i < 60; i++) {
    const x = near ? Math.max(0, Math.min(SIZE - 1, near[0] + Math.floor(rng() * 5) - 2)) : Math.floor(rng() * SIZE);
    const y = near ? Math.max(0, Math.min(SIZE - 1, near[1] + Math.floor(rng() * 5) - 2)) : Math.floor(rng() * SIZE);
    if (blocked(s, x, y) || s.coins.some((c) => c.x === x && c.y === y)) continue;
    if (active(s).some((p) => s.heroes[p].x === x && s.heroes[p].y === y)) continue;
    return { ...s, spawns: s.spawns + 1, coins: [...s.coins, { x, y, v }] };
  }
  return { ...s, spawns: s.spawns + 1 };
}

export function init(players: PlayerId[], rng: Rng, level = 1, now = 0): GecmisState {
  const lvl = Math.max(0, Math.min(2, Math.round(level) || 0));
  const seed = Math.floor(rng() * 0xffffffff) >>> 0;
  // A few symmetric pillars.
  const rocks: number[] = [];
  for (const [x, y] of [[3, 3], [9, 3], [3, 9], [9, 9], [6, 4], [6, 8], [4, 6], [8, 6]]) if (rng() < 0.7) rocks.push(y * SIZE + x);
  const heroes: Record<PlayerId, Walker> = {};
  players.forEach((p, i) => {
    const [x, y] = SPAWNS[i % SPAWNS.length];
    heroes[p] = { x, y, dir: null, coins: 0, stunUntil: 0, safeUntil: 0, trail: [x, y] };
  });
  let s: GecmisState = {
    level: lvl,
    order: players.slice(),
    gone: [],
    rocks,
    heroes,
    coins: [],
    stepAt: now + READY_MS + STEP_MS,
    startAt: now + READY_MS,
    endAt: now ? now + READY_MS + LEVELS[lvl].seconds * 1000 : 0,
    nextStar: now + READY_MS + STAR_EVERY_MS,
    seed,
    spawns: 0,
    hits: [],
    hitId: 0,
    done: false,
  };
  while (s.coins.length < coinTarget(players.length) && s.spawns < 100) s = addCoin(s, 1);
  return s;
}

export function act(s: GecmisState, id: PlayerId, a: GecmisAction, _now = 0): GecmisState | null {
  if (s.done || !a || a.t !== 'dir' || !active(s).includes(id)) return null;
  if (a.d !== null && !isDir(a.d)) return null;
  const h = s.heroes[id];
  if (a.d === h.dir) return null;
  return { ...s, heroes: { ...s.heroes, [id]: { ...h, dir: a.d } } };
}

function step(s: GecmisState, now: number): GecmisState {
  if (now < s.startAt) return s;
  const live = active(s);
  const keep = (maxDelay(s) + 2) * 2;
  const heroes = { ...s.heroes };
  // Move.
  const want = new Map<PlayerId, [number, number]>();
  for (const p of live) {
    const h = heroes[p];
    if (!h.dir || now < h.stunUntil) continue;
    const [dx, dy] = DIRS[h.dir];
    if (blocked(s, h.x + dx, h.y + dy)) heroes[p] = { ...h, dir: null };
    else want.set(p, [h.x + dx, h.y + dy]);
  }
  for (const [p, [x, y]] of want) {
    const clash = [...want].some(([q, [qx, qy]]) => q !== p && qx === x && qy === y);
    const taken = live.some((q) => q !== p && !want.has(q) && heroes[q].x === x && heroes[q].y === y);
    if (!clash && !taken) heroes[p] = { ...heroes[p], x, y };
  }
  // Everyone's trail grows by one step (standing still counts too).
  for (const p of live) {
    const h = heroes[p];
    heroes[p] = { ...h, trail: [...h.trail, h.x, h.y].slice(-keep) };
  }
  let t: GecmisState = { ...s, heroes };
  // Ghost hits.
  const ghostCells = live.flatMap((p) => ghosts(t, p));
  for (const p of live) {
    const h = t.heroes[p];
    if (now < h.safeUntil || !ghostCells.some(([x, y]) => x === h.x && y === h.y)) continue;
    const lost = Math.min(LOSS, h.coins);
    t = {
      ...t,
      heroes: { ...t.heroes, [p]: { ...h, coins: h.coins - lost, stunUntil: now + STUN_MS, safeUntil: now + SAFE_MS, dir: null } },
      hitId: t.hitId + 1,
      hits: [...t.hits.filter((x) => now - x.at < 1500), { id: t.hitId + 1, x: h.x, y: h.y, at: now }],
    };
    for (let i = 0; i < lost; i++) t = addCoin(t, 1, [h.x, h.y]);
  }
  // Coins.
  const left: Coin[] = [];
  let picked = 0;
  for (const c of t.coins) {
    const owner = live.find((p) => t.heroes[p].x === c.x && t.heroes[p].y === c.y);
    if (owner) {
      t = { ...t, heroes: { ...t.heroes, [owner]: { ...t.heroes[owner], coins: t.heroes[owner].coins + c.v } } };
      picked++;
    } else left.push(c);
  }
  t = { ...t, coins: left };
  for (let i = 0; i < picked && t.coins.filter((c) => c.v === 1).length < coinTarget(t.order.length); i++) t = addCoin(t, 1);
  return t;
}

export function tick(s: GecmisState, now: number): GecmisState {
  if (s.done) return s;
  let t = s;
  if (!t.endAt) t = { ...t, startAt: now, stepAt: now + STEP_MS, endAt: now + LEVELS[t.level].seconds * 1000, nextStar: now + STAR_EVERY_MS };
  t = runSteps(t, now, STEP_MS, step);
  if (now >= t.nextStar) {
    t = { ...t, nextStar: now + STAR_EVERY_MS };
    if (!t.coins.some((c) => c.v === STAR_VALUE)) t = addCoin(t, STAR_VALUE, [6, 6]);
  }
  if (now >= t.endAt) t = { ...t, done: true, heroes: Object.fromEntries(Object.entries(t.heroes).map(([p, h]) => [p, { ...h, dir: null }])) };
  return t;
}

export function drop(s: GecmisState, id: PlayerId): GecmisState {
  if (s.gone.includes(id) || !s.order.includes(id)) return s;
  const t: GecmisState = { ...s, gone: [...s.gone, id] };
  return active(t).length < 2 ? { ...t, done: true } : t;
}

export function result(s: GecmisState): GameResult | null {
  if (!s.done) return null;
  return rankByScore(active(s), Object.fromEntries(s.order.map((p) => [p, s.heroes[p].coins])), s.gone);
}
