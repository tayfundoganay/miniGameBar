import { createRng, shuffle, type Rng } from '../../core/rng';
import { rankByScore } from '../../core/ranking';
import type { GameResult, PlayerId } from '../../core/types';
import { DIRS, isDir, runSteps, type Dir } from '../arena/kit';

/**
 * Karanlık Labirent: a pitch dark maze full of gems. With your torch on you
 * see far, but everyone sees you. With it off you only see the cells next to
 * you and stay hidden. Walk into someone to snatch a gem from them.
 *
 * Note: positions travel in the shared state like in the other action games;
 * the view only draws what your torch shows (a friendly honour system that
 * keeps the realtime traffic as small as Kaos Meydanı's).
 */

export const SIZE = 15;
export const STEP_MS = 250;
export const READY_MS = 3_000;
export const BATTERY = 32;
export const STUN_MS = 1_200;
export const CATCH_COOLDOWN_MS = 3_000;

export const LEVELS = [
  { seconds: 75, lit: 4, dark: 2, showMaze: true },
  { seconds: 90, lit: 3, dark: 1, showMaze: false },
  { seconds: 105, lit: 2, dark: 1, showMaze: false },
];

export interface Explorer {
  x: number;
  y: number;
  dir: Dir | null;
  lit: boolean;
  battery: number;
  gems: number;
  stunUntil: number;
  catchReady: number;
}

export interface KaranlikState {
  level: number;
  order: PlayerId[];
  gone: PlayerId[];
  /** Row by row: '#' wall, '.' floor. */
  maze: string;
  heroes: Record<PlayerId, Explorer>;
  gems: number[];
  stepAt: number;
  startAt: number;
  endAt: number;
  /** Steps taken, for the battery recharge rhythm. */
  steps: number;
  seed: number;
  spawns: number;
  catches: { id: number; x: number; y: number; at: number }[];
  catchId: number;
  done: boolean;
}

export type KaranlikAction = { t: 'dir'; d: Dir | null } | { t: 'light'; on: boolean };

export const active = (s: KaranlikState) => s.order.filter((p) => !s.gone.includes(p));
export const wall = (s: Pick<KaranlikState, 'maze'>, x: number, y: number) => x < 0 || y < 0 || x >= SIZE || y >= SIZE || s.maze[y * SIZE + x] === '#';
const SPAWNS: [number, number][] = [
  [1, 1], [SIZE - 2, SIZE - 2], [SIZE - 2, 1], [1, SIZE - 2], [7, 1], [7, SIZE - 2], [1, 7], [SIZE - 2, 7],
];
const gemTarget = (n: number) => n + 5;

/** A maze on odd cells (depth-first), with some extra openings so there are loops to hide in. */
export function makeMaze(rng: Rng): string {
  const g = Array.from({ length: SIZE * SIZE }, () => '#');
  const open = (x: number, y: number) => (g[y * SIZE + x] = '.');
  const stack: [number, number][] = [[1, 1]];
  open(1, 1);
  while (stack.length) {
    const [x, y] = stack[stack.length - 1];
    const next = shuffle(rng, [
      [2, 0],
      [-2, 0],
      [0, 2],
      [0, -2],
    ]).find(([dx, dy]) => x + dx > 0 && y + dy > 0 && x + dx < SIZE - 1 && y + dy < SIZE - 1 && g[(y + dy) * SIZE + x + dx] === '#');
    if (!next) {
      stack.pop();
      continue;
    }
    open(x + next[0] / 2, y + next[1] / 2);
    open(x + next[0], y + next[1]);
    stack.push([x + next[0], y + next[1]]);
  }
  // Knock out extra walls between two floor cells.
  for (let y = 1; y < SIZE - 1; y++)
    for (let x = 1; x < SIZE - 1; x++) {
      if (g[y * SIZE + x] !== '#' || rng() > 0.14) continue;
      const h = g[y * SIZE + x - 1] === '.' && g[y * SIZE + x + 1] === '.';
      const v = g[(y - 1) * SIZE + x] === '.' && g[(y + 1) * SIZE + x] === '.';
      if (h !== v) open(x, y);
    }
  for (const [x, y] of SPAWNS) open(x, y);
  return g.join('');
}

function addGem(s: KaranlikState): KaranlikState {
  const rng = createRng((s.seed ^ Math.imul(s.spawns + 1, 0xc2b2ae35)) >>> 0);
  for (let i = 0; i < 80; i++) {
    const x = Math.floor(rng() * SIZE);
    const y = Math.floor(rng() * SIZE);
    const k = y * SIZE + x;
    if (wall(s, x, y) || s.gems.includes(k) || active(s).some((p) => s.heroes[p].x === x && s.heroes[p].y === y)) continue;
    return { ...s, spawns: s.spawns + 1, gems: [...s.gems, k] };
  }
  return { ...s, spawns: s.spawns + 1 };
}

export function init(players: PlayerId[], rng: Rng, level = 1, now = 0): KaranlikState {
  const lvl = Math.max(0, Math.min(2, Math.round(level) || 0));
  const heroes: Record<PlayerId, Explorer> = {};
  players.forEach((p, i) => {
    const [x, y] = SPAWNS[i % SPAWNS.length];
    heroes[p] = { x, y, dir: null, lit: false, battery: BATTERY, gems: 0, stunUntil: 0, catchReady: 0 };
  });
  let s: KaranlikState = {
    level: lvl,
    order: players.slice(),
    gone: [],
    maze: makeMaze(rng),
    heroes,
    gems: [],
    stepAt: now + READY_MS + STEP_MS,
    startAt: now + READY_MS,
    endAt: now ? now + READY_MS + LEVELS[lvl].seconds * 1000 : 0,
    steps: 0,
    seed: Math.floor(rng() * 0xffffffff) >>> 0,
    spawns: 0,
    catches: [],
    catchId: 0,
    done: false,
  };
  while (s.gems.length < gemTarget(players.length) && s.spawns < 100) s = addGem(s);
  return s;
}

/** How far a player sees right now. */
export const sight = (s: KaranlikState, h: Explorer) => (h.lit ? LEVELS[s.level].lit : LEVELS[s.level].dark);
export const sees = (s: KaranlikState, h: Explorer, x: number, y: number) => Math.max(Math.abs(x - h.x), Math.abs(y - h.y)) <= sight(s, h);

export function act(s: KaranlikState, id: PlayerId, a: KaranlikAction, now = 0): KaranlikState | null {
  if (s.done || !a || !active(s).includes(id)) return null;
  const h = s.heroes[id];
  if (a.t === 'dir') {
    if (a.d !== null && !isDir(a.d)) return null;
    if (a.d === h.dir) return null;
    return { ...s, heroes: { ...s.heroes, [id]: { ...h, dir: a.d } } };
  }
  if (a.t === 'light') {
    const on = !!a.on;
    if (on === h.lit || (on && h.battery <= 0) || now < s.startAt) return null;
    return { ...s, heroes: { ...s.heroes, [id]: { ...h, lit: on } } };
  }
  return null;
}

function step(s: KaranlikState, now: number): KaranlikState {
  if (now < s.startAt) return s;
  const live = active(s);
  let t: KaranlikState = { ...s, steps: s.steps + 1 };
  const heroes = { ...t.heroes };
  // Torches.
  for (const p of live) {
    const h = heroes[p];
    if (h.lit) {
      const battery = h.battery - 1;
      heroes[p] = { ...h, battery: Math.max(0, battery), lit: battery > 0 };
    } else if (t.steps % 2 === 0 && h.battery < BATTERY) heroes[p] = { ...h, battery: h.battery + 1 };
  }
  // Moves and catches.
  const want = new Map<PlayerId, [number, number]>();
  for (const p of live) {
    const h = heroes[p];
    if (!h.dir || now < h.stunUntil) continue;
    const [dx, dy] = DIRS[h.dir];
    if (wall(t, h.x + dx, h.y + dy)) heroes[p] = { ...h, dir: null };
    else want.set(p, [h.x + dx, h.y + dy]);
  }
  const caught: { by: PlayerId; who: PlayerId }[] = [];
  for (const [p, [x, y]] of want) {
    const clash = [...want].some(([q, [qx, qy]]) => q !== p && qx === x && qy === y);
    const other = live.find((q) => q !== p && heroes[q].x === x && heroes[q].y === y);
    if (other) {
      if (now >= heroes[p].catchReady && now >= heroes[other].stunUntil) caught.push({ by: p, who: other });
      continue;
    }
    if (!clash) heroes[p] = { ...heroes[p], x, y };
  }
  for (const { by, who } of caught) {
    const v = heroes[who];
    const took = v.gems > 0 ? 1 : 0;
    heroes[who] = { ...v, gems: v.gems - took, stunUntil: now + STUN_MS, dir: null };
    heroes[by] = { ...heroes[by], gems: heroes[by].gems + took, catchReady: now + CATCH_COOLDOWN_MS };
    t = { ...t, catchId: t.catchId + 1, catches: [...t.catches.filter((c) => now - c.at < 1500), { id: t.catchId + 1, x: v.x, y: v.y, at: now }] };
  }
  t = { ...t, heroes };
  // Gems.
  let picked = 0;
  const left = t.gems.filter((k) => {
    const owner = live.find((p) => t.heroes[p].y * SIZE + t.heroes[p].x === k);
    if (!owner) return true;
    t.heroes[owner] = { ...t.heroes[owner], gems: t.heroes[owner].gems + 1 };
    picked++;
    return false;
  });
  t = { ...t, gems: left };
  for (let i = 0; i < picked; i++) t = addGem(t);
  return t;
}

export function tick(s: KaranlikState, now: number): KaranlikState {
  if (s.done) return s;
  let t = s;
  if (!t.endAt) t = { ...t, startAt: now, stepAt: now + STEP_MS, endAt: now + LEVELS[t.level].seconds * 1000 };
  t = runSteps(t, now, STEP_MS, step);
  if (now >= t.endAt) t = { ...t, done: true, heroes: Object.fromEntries(Object.entries(t.heroes).map(([p, h]) => [p, { ...h, dir: null, lit: true }])) };
  return t;
}

export function drop(s: KaranlikState, id: PlayerId): KaranlikState {
  if (s.gone.includes(id) || !s.order.includes(id)) return s;
  const t: KaranlikState = { ...s, gone: [...s.gone, id] };
  return active(t).length < 2 ? { ...t, done: true } : t;
}

export function result(s: KaranlikState): GameResult | null {
  if (!s.done) return null;
  return rankByScore(active(s), Object.fromEntries(s.order.map((p) => [p, s.heroes[p].gems])), s.gone);
}
