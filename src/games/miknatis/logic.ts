import { createRng, type Rng } from '../../core/rng';
import { rankByScore } from '../../core/ranking';
import type { GameResult, PlayerId } from '../../core/types';
import { DIRS, isDir, runSteps, type Dir } from '../arena/kit';

/**
 * Mıknatıs Arenası: every player is a magnet on a round island. One button
 * flips your pole (N / S). Equal poles push each other away, opposite poles
 * pull together. Walk and flip at the right moment to throw the others into
 * the water. A knock-out pays 2, falling in costs 1.
 *
 * Grid game on the host clock: every STEP_MS each hero walks one cell, then
 * the magnets push or pull everyone at most one more cell.
 */

export const SIZE = 11;
export const STEP_MS = 250;
export const READY_MS = 3_000;
export const FLIP_COOLDOWN_MS = 600;
export const RESPAWN_MS = 2_000;
/** A fall counts as a knock-out for whoever pushed you in this long ago. */
export const CREDIT_MS = 2_500;
export const KO_POINTS = 2;
export const FALL_COST = 1;
/** Magnets reach this far (Chebyshev distance). */
export const REACH = 3;
/** Net force needed to move someone one cell. */
export const PUSH_AT = 2;

export const LEVELS = [
  { seconds: 60, holes: 0, shrinkEvery: 0 },
  { seconds: 90, holes: 4, shrinkEvery: 0 },
  { seconds: 90, holes: 4, shrinkEvery: 20_000 },
];

export interface Magnet {
  x: number;
  y: number;
  dir: Dir | null;
  /** 0 = N (red), 1 = S (blue). */
  pole: 0 | 1;
  flipReady: number;
  /** In the water until this time (0 = on the island). */
  outUntil: number;
  kos: number;
  falls: number;
  lastPush: { by: PlayerId; at: number } | null;
}

export interface MiknatisState {
  level: number;
  order: PlayerId[];
  gone: PlayerId[];
  /** Island radius (shrinks at Efsane). */
  radius: number;
  holes: number[];
  heroes: Record<PlayerId, Magnet>;
  stepAt: number;
  startAt: number;
  endAt: number;
  nextShrink: number;
  seed: number;
  spawns: number;
  /** Splash effects for the view. */
  splashes: { id: number; x: number; y: number; at: number }[];
  splashId: number;
  done: boolean;
}

export type MiknatisAction = { t: 'dir'; d: Dir | null } | { t: 'flip' };

const C = (SIZE - 1) / 2;
export const active = (s: MiknatisState) => s.order.filter((p) => !s.gone.includes(p));

/** Is (x, y) solid ground? */
export function ground(s: Pick<MiknatisState, 'radius' | 'holes'>, x: number, y: number): boolean {
  if (x < 0 || y < 0 || x >= SIZE || y >= SIZE) return false;
  if ((x - C) ** 2 + (y - C) ** 2 > (s.radius + 0.5) ** 2) return false;
  return !s.holes.includes(y * SIZE + x);
}

const onIsland = (h: Magnet) => h.outUntil === 0;

function freeSpot(s: MiknatisState, avoid: PlayerId | null): [number, number] {
  const rng = createRng((s.seed ^ Math.imul(s.spawns + 1, 0x9e3779b1)) >>> 0);
  for (let i = 0; i < 80; i++) {
    const x = Math.floor(rng() * SIZE);
    const y = Math.floor(rng() * SIZE);
    if (!ground(s, x, y) || (x - C) ** 2 + (y - C) ** 2 > (s.radius - 1) ** 2) continue;
    if (active(s).some((p) => p !== avoid && onIsland(s.heroes[p]) && s.heroes[p].x === x && s.heroes[p].y === y)) continue;
    return [x, y];
  }
  return [C, C];
}

export function init(players: PlayerId[], rng: Rng, level = 1, now = 0): MiknatisState {
  const lvl = Math.max(0, Math.min(2, Math.round(level) || 0));
  const L = LEVELS[lvl];
  const seed = Math.floor(rng() * 0xffffffff) >>> 0;
  // Symmetric holes on the ring between the middle and the shore.
  const holes: number[] = [];
  if (L.holes) {
    const d = 2 + Math.floor(rng() * 2);
    for (const [x, y] of [[C - d, C - d], [C + d, C + d], [C + d, C - d], [C - d, C + d]].slice(0, L.holes)) holes.push(y * SIZE + x);
  }
  const heroes: Record<PlayerId, Magnet> = {};
  players.forEach((p, i) => {
    const a = (i / players.length) * Math.PI * 2;
    const x = Math.round(C + Math.cos(a) * 3);
    const y = Math.round(C + Math.sin(a) * 3);
    heroes[p] = { x, y, dir: null, pole: (i % 2) as 0 | 1, flipReady: 0, outUntil: 0, kos: 0, falls: 0, lastPush: null };
  });
  return {
    level: lvl,
    order: players.slice(),
    gone: [],
    radius: C,
    holes,
    heroes,
    stepAt: now + READY_MS + STEP_MS,
    startAt: now + READY_MS,
    endAt: now ? now + READY_MS + L.seconds * 1000 : 0,
    nextShrink: L.shrinkEvery ? now + READY_MS + L.shrinkEvery : 0,
    seed,
    spawns: 0,
    splashes: [],
    splashId: 0,
    done: false,
  };
}

export const points = (h: Magnet) => Math.max(0, h.kos * KO_POINTS - h.falls * FALL_COST);

export function act(s: MiknatisState, id: PlayerId, a: MiknatisAction, now = 0): MiknatisState | null {
  if (s.done || !a || !active(s).includes(id)) return null;
  const h = s.heroes[id];
  if (a.t === 'dir') {
    if (a.d !== null && !isDir(a.d)) return null;
    if (a.d === h.dir) return null;
    return { ...s, heroes: { ...s.heroes, [id]: { ...h, dir: a.d } } };
  }
  if (a.t === 'flip') {
    if (now < h.flipReady || now < s.startAt || !onIsland(h)) return null;
    return { ...s, heroes: { ...s.heroes, [id]: { ...h, pole: (1 - h.pole) as 0 | 1, flipReady: now + FLIP_COOLDOWN_MS } } };
  }
  return null;
}

/** Net magnetic pull/push on each hero: one cell along the strongest axis, and who did most of it. */
export function forces(heroes: Record<PlayerId, Magnet>, ids: PlayerId[]): Map<PlayerId, { dx: number; dy: number; by: PlayerId }> {
  const out = new Map<PlayerId, { dx: number; dy: number; by: PlayerId }>();
  for (const a of ids) {
    const A = heroes[a];
    let fx = 0;
    let fy = 0;
    let best = 0;
    let by = a;
    for (const b of ids) {
      if (a === b) continue;
      const B = heroes[b];
      const d = Math.max(Math.abs(B.x - A.x), Math.abs(B.y - A.y));
      if (d === 0 || d > REACH) continue;
      const same = A.pole === B.pole;
      // Opposite poles that already touch just stick together.
      if (!same && d === 1) continue;
      const str = REACH + 1 - d;
      const sx = Math.sign(B.x - A.x) * (same ? -1 : 1);
      const sy = Math.sign(B.y - A.y) * (same ? -1 : 1);
      fx += sx * str;
      fy += sy * str;
      if (str > best) {
        best = str;
        by = b;
      }
    }
    if (Math.max(Math.abs(fx), Math.abs(fy)) < PUSH_AT) continue;
    if (Math.abs(fx) >= Math.abs(fy)) out.set(a, { dx: Math.sign(fx), dy: 0, by });
    else out.set(a, { dx: 0, dy: Math.sign(fy), by });
  }
  return out;
}

/** Moves heroes to their targets; two heroes heading for the same cell (or a taken one) stay. */
function moveAll(s: MiknatisState, want: Map<PlayerId, [number, number]>): Record<PlayerId, Magnet> {
  const heroes = { ...s.heroes };
  const ids = [...want.keys()];
  for (const p of ids) {
    const [x, y] = want.get(p)!;
    const clash = ids.some((q) => q !== p && want.get(q)![0] === x && want.get(q)![1] === y);
    const taken = active(s).some((q) => q !== p && !want.has(q) && onIsland(s.heroes[q]) && s.heroes[q].x === x && s.heroes[q].y === y);
    if (!clash && !taken) heroes[p] = { ...heroes[p], x, y };
  }
  return heroes;
}

function step(s: MiknatisState, now: number): MiknatisState {
  if (now < s.startAt) return s;
  let t = s;
  const live = active(t).filter((p) => onIsland(t.heroes[p]));
  // 1. Walking.
  // You never walk into the water yourself: walking stops at the shore.
  const walk = new Map<PlayerId, [number, number]>();
  const stopped = { ...t.heroes };
  for (const p of live) {
    const h = t.heroes[p];
    if (!h.dir) continue;
    const [dx, dy] = DIRS[h.dir];
    if (ground(t, h.x + dx, h.y + dy)) walk.set(p, [h.x + dx, h.y + dy]);
    else stopped[p] = { ...h, dir: null };
  }
  t = { ...t, heroes: stopped };
  t = { ...t, heroes: moveAll(t, walk) };
  // 2. Magnets.
  const f = forces(t.heroes, live);
  const pushed = new Map<PlayerId, [number, number]>();
  const heroes = { ...t.heroes };
  for (const [p, v] of f) {
    pushed.set(p, [heroes[p].x + v.dx, heroes[p].y + v.dy]);
    heroes[p] = { ...heroes[p], lastPush: { by: v.by, at: now } };
  }
  t = { ...t, heroes };
  t = { ...t, heroes: moveAll(t, pushed) };
  // 3. Splash: anyone off the ground falls in.
  for (const p of live) {
    const h = t.heroes[p];
    if (ground(t, h.x, h.y)) continue;
    const credit = h.lastPush && h.lastPush.by !== p && now - h.lastPush.at <= CREDIT_MS ? h.lastPush.by : null;
    const hs = { ...t.heroes, [p]: { ...h, outUntil: now + RESPAWN_MS, falls: h.falls + 1, dir: null, lastPush: null } };
    if (credit && hs[credit]) hs[credit] = { ...hs[credit], kos: hs[credit].kos + 1 };
    t = {
      ...t,
      heroes: hs,
      splashId: t.splashId + 1,
      splashes: [...t.splashes.filter((x) => now - x.at < 1500), { id: t.splashId + 1, x: h.x, y: h.y, at: now }],
    };
  }
  // 4. Back from the water.
  for (const p of active(t)) {
    const h = t.heroes[p];
    if (h.outUntil && now >= h.outUntil) {
      const [x, y] = freeSpot(t, p);
      t = { ...t, spawns: t.spawns + 1, heroes: { ...t.heroes, [p]: { ...h, x, y, outUntil: 0 } } };
    }
  }
  return t;
}

export function tick(s: MiknatisState, now: number): MiknatisState {
  if (s.done) return s;
  let t = s;
  if (!t.endAt) {
    const L = LEVELS[t.level];
    t = { ...t, startAt: now, stepAt: now + STEP_MS, endAt: now + L.seconds * 1000, nextShrink: L.shrinkEvery ? now + L.shrinkEvery : 0 };
  }
  if (t.nextShrink && now >= t.nextShrink && t.radius > 3) {
    t = { ...t, radius: t.radius - 1, nextShrink: now + LEVELS[t.level].shrinkEvery };
  }
  t = runSteps(t, now, STEP_MS, step);
  if (now >= t.endAt) t = { ...t, done: true, heroes: Object.fromEntries(Object.entries(t.heroes).map(([p, h]) => [p, { ...h, dir: null }])) };
  return t;
}

export function drop(s: MiknatisState, id: PlayerId): MiknatisState {
  if (s.gone.includes(id) || !s.order.includes(id)) return s;
  const t: MiknatisState = { ...s, gone: [...s.gone, id] };
  return active(t).length < 2 ? { ...t, done: true } : t;
}

export function result(s: MiknatisState): GameResult | null {
  if (!s.done) return null;
  const scores = Object.fromEntries(s.order.map((p) => [p, points(s.heroes[p])]));
  return rankByScore(active(s), scores, s.gone);
}
