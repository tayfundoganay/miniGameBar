import { createRng, type Rng } from '../../core/rng';
import { NIGHTMARE, type GameResult, type PlayerId } from '../../core/types';
import { MAX_POWERS, POWER_EVERY_MS, applyPower, noPowers, spawnPower, steer, type Power, type PowerTimers } from './powers';

/**
 * Kaos Meydanı: every player steers a character around a small arena at the
 * same time, collects gems and messes with the others.
 *
 * - A character keeps walking in the chosen direction until something blocks it.
 * - 🧱 Duvar: drops a wall on the cell you just left, so whoever chases you is
 *   blocked. Walls crumble after a few seconds.
 * - ⚡ Şok: stuns everyone next to you (8 neighbours). A stunned player cannot
 *   move for a moment and drops one of their gems next to them.
 * - 💎 gems are worth 1, the 🌟 star that appears in the middle every now and
 *   then is worth 3. Most gems when the clock runs out wins.
 *
 * The host moves everyone on its clock (`tick`, every STEP_MS); players only
 * send direction changes and ability presses, so the state stays small.
 */

export const STEP_MS = 250;
/** Countdown before anyone can move. */
export const READY_MS = 3_000;
export const WALL_MS = 7_000;
export const WALL_COOLDOWN_MS = 2_500;
export const SHOCK_COOLDOWN_MS = 5_000;
export const STUN_MS = 1_500;
export const STAR_EVERY_MS = 15_000;
export const STAR_VALUE = 3;
export const SIZE = 11;
/** Round length per level (seconds). */
export const DURATION = [60, 90, 120, 90] as const;
/** Kâbus: the outer ring collapses this often, up to MAX_RINGS times, after a warning. */
export const SHRINK_EVERY_MS = 22_000;
export const SHRINK_WARN_MS = 4_000;
export const MAX_RINGS = 3;

export type Dir = 'u' | 'd' | 'l' | 'r';
export const DIRS: Record<Dir, [number, number]> = { u: [0, -1], d: [0, 1], l: [-1, 0], r: [1, 0] };
export const OPPOSITE: Record<Dir, Dir> = { u: 'd', d: 'u', l: 'r', r: 'l' };

export interface Hero extends PowerTimers {
  x: number;
  y: number;
  /** Direction it keeps walking in, null when standing. */
  dir: Dir | null;
  /** Last direction it walked or faced (walls are dropped behind it). */
  face: Dir;
  score: number;
  stunUntil: number;
  wallReady: number;
  shockReady: number;
}

export interface Wall {
  x: number;
  y: number;
  by: PlayerId;
  until: number;
}

export interface Gem {
  x: number;
  y: number;
  v: number;
}

/** Short-lived effect for the view (shock rings, stun stars). */
export interface Fx {
  id: number;
  kind: 'shock' | 'star' | 'wall' | 'power';
  x: number;
  y: number;
  by: PlayerId;
  at: number;
}

export type KaosAction = { t: 'dir'; d: Dir | null } | { t: 'wall' } | { t: 'shock' };

export interface KaosState {
  level: number;
  order: PlayerId[];
  gone: PlayerId[];
  /** Fixed obstacles, row by row: '#' rock, '.' free. */
  map: string;
  heroes: Record<PlayerId, Hero>;
  walls: Wall[];
  gems: Gem[];
  /** Time of the next movement step (host clock). */
  stepAt: number;
  startAt: number;
  endAt: number;
  nextStar: number;
  /** Counter for gem spawns, keeps random spawns deterministic. */
  spawns: number;
  seed: number;
  fx: Fx[];
  fxId: number;
  /** Power-ups lying on the board. */
  powers: Power[];
  nextPower: number;
  /** Kâbus: outer rings gone so far, and when the next one goes (0: never). */
  ring: number;
  nextShrink: number;
  done: boolean;
}

const key = (x: number, y: number) => y * SIZE + x;
const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < SIZE && y < SIZE;
export const rock = (s: Pick<KaosState, 'map'>, x: number, y: number) => !inside(x, y) || s.map[key(x, y)] === '#';

/** Start corners and edge midpoints, far from each other. */
export const SPAWNS: [number, number][] = [
  [0, 0],
  [SIZE - 1, SIZE - 1],
  [SIZE - 1, 0],
  [0, SIZE - 1],
  [5, 0],
  [5, SIZE - 1],
  [0, 5],
  [SIZE - 1, 5],
  [5, 2],
  [5, SIZE - 3],
];

/** Symmetric random rocks; spawn points and the middle stay free and everything stays reachable. */
export function makeMap(rng: Rng): string {
  const half = Math.ceil(SIZE / 2);
  for (let attempt = 0; attempt < 50; attempt++) {
    const cells = Array<string>(SIZE * SIZE).fill('.');
    for (let y = 0; y < half; y++)
      for (let x = 0; x < half; x++) {
        if (rng() >= 0.2) continue;
        for (const [mx, my] of [
          [x, y],
          [SIZE - 1 - x, y],
          [x, SIZE - 1 - y],
          [SIZE - 1 - x, SIZE - 1 - y],
        ])
          cells[key(mx, my)] = '#';
      }
    const keepFree = (x: number, y: number) => {
      for (const [dx, dy] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) if (inside(x + dx, y + dy)) cells[key(x + dx, y + dy)] = '.';
    };
    for (const [x, y] of SPAWNS) keepFree(x, y);
    keepFree(5, 5);
    const map = cells.join('');
    // Too open is boring: retry for a few rocks to hide behind.
    if (connected(map) && ([...map].filter((c) => c === '#').length >= 8 || attempt > 40)) return map;
  }
  return '.'.repeat(SIZE * SIZE);
}

function connected(map: string): boolean {
  const free = [...map].filter((c) => c === '.').length;
  const first = map.indexOf('.');
  const seen = new Set<number>([first]);
  const queue = [first];
  while (queue.length) {
    const k = queue.pop()!;
    const x = k % SIZE;
    const y = Math.floor(k / SIZE);
    for (const [dx, dy] of Object.values(DIRS)) {
      const nx = x + dx;
      const ny = y + dy;
      if (!inside(nx, ny) || map[key(nx, ny)] === '#' || seen.has(key(nx, ny))) continue;
      seen.add(key(nx, ny));
      queue.push(key(nx, ny));
    }
  }
  return seen.size === free;
}

/** Is the cell in one of the outer `rings` rings? */
export const inRings = (x: number, y: number, rings: number) => Math.min(x, y, SIZE - 1 - x, SIZE - 1 - y) < rings;

const collapse = (map: string, rings: number) => [...map].map((c, k) => (inRings(k % SIZE, Math.floor(k / SIZE), rings) ? '#' : c)).join('');

/** A map that stays in one piece however far it shrinks. */
export function makeShrinkingMap(rng: Rng): string {
  for (let i = 0; i < 80; i++) {
    const map = makeMap(rng);
    if ([1, 2, 3].every((r) => connected(collapse(map, r)))) return map;
  }
  return '.'.repeat(SIZE * SIZE);
}

export const active = (s: KaosState) => s.order.filter((p) => !s.gone.includes(p) && s.heroes[p]);

function occupied(s: KaosState, x: number, y: number, ignore?: PlayerId): boolean {
  if (rock(s, x, y)) return true;
  if (s.walls.some((w) => w.x === x && w.y === y)) return true;
  return active(s).some((p) => p !== ignore && s.heroes[p].x === x && s.heroes[p].y === y);
}

function spawnRng(s: KaosState): Rng {
  return createRng((s.seed ^ Math.imul(s.spawns + 1, 0x9e3779b1)) >>> 0);
}

/** A free cell for a gem (no rock, wall, hero or gem), or null when the board is full. */
function freeCell(s: KaosState, rng: Rng, near?: [number, number]): [number, number] | null {
  const ok = (x: number, y: number) => !occupied(s, x, y) && !s.gems.some((g) => g.x === x && g.y === y) && !s.powers.some((g) => g.x === x && g.y === y);
  if (near) {
    const around: [number, number][] = [];
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if ((dx || dy) && ok(near[0] + dx, near[1] + dy)) around.push([near[0] + dx, near[1] + dy]);
    return around.length ? around[Math.floor(rng() * around.length)] : null;
  }
  for (let i = 0; i < 40; i++) {
    const x = Math.floor(rng() * SIZE);
    const y = Math.floor(rng() * SIZE);
    if (ok(x, y)) return [x, y];
  }
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) if (ok(x, y)) return [x, y];
  return null;
}

function addGem(s: KaosState, v: number, near?: [number, number]): KaosState {
  const cell = freeCell(s, spawnRng(s), near);
  const t = { ...s, spawns: s.spawns + 1 };
  return cell ? { ...t, gems: [...t.gems, { x: cell[0], y: cell[1], v }] } : t;
}

/** Gems kept on the board at the same time. */
export const gemTarget = (players: number) => players + 3;

export function init(players: PlayerId[], rng: Rng, level = 1, now = 0): KaosState {
  const lvl = Math.max(0, Math.min(NIGHTMARE, Math.round(level) || 0));
  const seed = Math.floor(rng() * 0xffffffff) >>> 0;
  const heroes: Record<PlayerId, Hero> = {};
  players.forEach((p, i) => {
    const [x, y] = SPAWNS[i % SPAWNS.length];
    heroes[p] = { x, y, dir: null, face: y === 0 ? 'd' : 'u', score: 0, stunUntil: 0, wallReady: 0, shockReady: 0, ...noPowers() };
  });
  let s: KaosState = {
    level: lvl,
    order: players.slice(),
    gone: [],
    map: lvl === NIGHTMARE ? makeShrinkingMap(rng) : makeMap(rng),
    heroes,
    walls: [],
    gems: [],
    stepAt: now + READY_MS + STEP_MS,
    startAt: now + READY_MS,
    endAt: now ? now + READY_MS + DURATION[lvl] * 1000 : 0,
    nextStar: now + READY_MS + STAR_EVERY_MS,
    spawns: 0,
    seed,
    fx: [],
    fxId: 0,
    powers: [],
    nextPower: now + READY_MS + POWER_EVERY_MS,
    ring: 0,
    nextShrink: lvl === NIGHTMARE ? now + READY_MS + SHRINK_EVERY_MS : 0,
    done: false,
  };
  while (s.gems.length < gemTarget(players.length)) {
    const before = s.gems.length;
    s = addGem(s, 1);
    if (s.gems.length === before) break;
  }
  return s;
}

function pushFx(s: KaosState, kind: Fx['kind'], x: number, y: number, by: PlayerId, now: number): KaosState {
  const fx = [...s.fx.filter((f) => now - f.at < 1_500), { id: s.fxId + 1, kind, x, y, by, at: now }];
  return { ...s, fx, fxId: s.fxId + 1 };
}

export function act(s: KaosState, id: PlayerId, a: KaosAction, now = 0): KaosState | null {
  if (s.done || !a || typeof a !== 'object' || !active(s).includes(id)) return null;
  const h = s.heroes[id];
  if (a.t === 'dir') {
    if (a.d !== null && !(a.d in DIRS)) return null;
    const d = steer(a.d, h, now);
    if (d === h.dir) return null;
    return { ...s, heroes: { ...s.heroes, [id]: { ...h, dir: d, face: d ?? h.face } } };
  }
  if (now < h.stunUntil || now < s.startAt) return null;
  if (a.t === 'wall') {
    if (now < h.wallReady) return null;
    const [dx, dy] = DIRS[OPPOSITE[h.face]];
    const x = h.x + dx;
    const y = h.y + dy;
    if (occupied(s, x, y) || s.gems.some((g) => g.x === x && g.y === y) || s.powers.some((g) => g.x === x && g.y === y)) return null;
    const t: KaosState = {
      ...s,
      walls: [...s.walls, { x, y, by: id, until: now + WALL_MS }],
      heroes: { ...s.heroes, [id]: { ...h, wallReady: now + WALL_COOLDOWN_MS } },
    };
    return pushFx(t, 'wall', x, y, id, now);
  }
  if (a.t === 'shock') {
    if (now < h.shockReady) return null;
    let t: KaosState = { ...s, heroes: { ...s.heroes, [id]: { ...h, shockReady: now + SHOCK_COOLDOWN_MS } } };
    t = pushFx(t, 'shock', h.x, h.y, id, now);
    for (const p of active(s)) {
      const o = t.heroes[p];
      if (p === id || Math.max(Math.abs(o.x - h.x), Math.abs(o.y - h.y)) > 1 || now < o.stunUntil || now < o.shieldUntil) continue;
      const lost = o.score > 0 ? 1 : 0;
      t = { ...t, heroes: { ...t.heroes, [p]: { ...o, dir: null, stunUntil: now + STUN_MS, score: o.score - lost } } };
      t = pushFx(t, 'star', o.x, o.y, p, now);
      if (lost) t = addGem(t, 1, [o.x, o.y]);
    }
    return t;
  }
  return null;
}

/** Moves every walking hero one cell (`fastOnly`: only those with 👟). Two heroes heading for the same cell both stay. */
function step(s: KaosState, now: number, fastOnly = false): KaosState {
  const live = active(s);
  const want = new Map<PlayerId, [number, number]>();
  for (const p of live) {
    const h = s.heroes[p];
    if (!h.dir || now < h.stunUntil || (fastOnly && now >= h.speedUntil)) continue;
    const [dx, dy] = DIRS[h.dir];
    want.set(p, [h.x + dx, h.y + dy]);
  }
  const heroes = { ...s.heroes };
  const targets = [...want.values()].map(([x, y]) => key(x, y));
  for (const [p, [x, y]] of want) {
    const h = heroes[p];
    const clash = targets.filter((k) => k === key(x, y)).length > 1;
    if (clash || occupied(s, x, y, p)) {
      // Blocked by a rock, a wall or the edge: stop. Blocked by a hero or a clash: keep trying.
      const byHero = clash || live.some((q) => q !== p && s.heroes[q].x === x && s.heroes[q].y === y);
      if (!byHero) heroes[p] = { ...h, dir: null };
      continue;
    }
    heroes[p] = { ...h, x, y };
  }
  let t: KaosState = { ...s, heroes };
  // Pick up gems.
  const left: Gem[] = [];
  for (const g of t.gems) {
    const owner = live.find((p) => heroes[p].x === g.x && heroes[p].y === g.y);
    if (owner) heroes[owner] = { ...heroes[owner], score: heroes[owner].score + g.v };
    else left.push(g);
  }
  const picked = t.gems.length - left.length;
  t = { ...t, gems: left };
  // Pick up power-ups.
  for (const pw of t.powers) {
    const owner = live.find((p) => t.heroes[p].x === pw.x && t.heroes[p].y === pw.y);
    if (!owner) continue;
    t = { ...t, heroes: applyPower(t.heroes, owner, pw.k, now, live), powers: t.powers.filter((x) => x !== pw) };
    t = pushFx(t, 'power', pw.x, pw.y, owner, now);
  }
  const normal = () => t.gems.filter((g) => g.v === 1).length;
  for (let i = 0; i < picked && normal() < gemTarget(t.order.length); i++) t = addGem(t, 1);
  return t;
}

/** Kâbus: the next outer ring is gone. Whoever stood there lands inside, stunned and one gem poorer. */
function shrink(s: KaosState, now: number): KaosState {
  const ring = s.ring + 1;
  const kept = <T extends { x: number; y: number }>(list: T[]) => list.filter((c) => !inRings(c.x, c.y, ring));
  let t: KaosState = {
    ...s,
    ring,
    map: collapse(s.map, ring),
    walls: kept(s.walls),
    gems: kept(s.gems),
    powers: kept(s.powers),
    nextShrink: ring < MAX_RINGS ? now + SHRINK_EVERY_MS : 0,
  };
  for (const p of active(t)) {
    const h = t.heroes[p];
    if (!inRings(h.x, h.y, ring)) continue;
    let to: [number, number] | undefined;
    for (let y = 0; y < SIZE; y++)
      for (let x = 0; x < SIZE; x++)
        if (!occupied(t, x, y) && (!to || Math.hypot(x - h.x, y - h.y) < Math.hypot(to[0] - h.x, to[1] - h.y))) to = [x, y];
    if (!to) continue;
    const [x, y] = to;
    t = { ...t, heroes: { ...t.heroes, [p]: { ...h, x, y, dir: null, stunUntil: now + STUN_MS, score: Math.max(0, h.score - 1) } } };
    t = pushFx(t, 'star', x, y, p, now);
  }
  for (let i = t.gems.filter((g) => g.v === 1).length; i < gemTarget(active(t).length); i++) t = addGem(t, 1);
  return t;
}

export function tick(s: KaosState, now: number): KaosState {
  if (s.done) return s;
  let t = s;
  // Restored by a new host: clocks start again from now.
  if (!t.endAt) t = { ...t, nextPower: now + POWER_EVERY_MS, nextShrink: t.level === NIGHTMARE && t.ring < MAX_RINGS ? now + SHRINK_EVERY_MS : 0, startAt: now, endAt: now + DURATION[t.level] * 1000, stepAt: now + STEP_MS, nextStar: now + STAR_EVERY_MS };
  const walls = t.walls.filter((w) => w.until > now);
  if (walls.length !== t.walls.length) t = { ...t, walls };
  for (let i = 0; i < 3 && now >= t.stepAt; i++) t = { ...step(step(t, t.stepAt), t.stepAt, true), stepAt: t.stepAt + STEP_MS };
  if (now >= t.stepAt) t = { ...t, stepAt: now + STEP_MS };
  if (t.nextShrink && now >= t.nextShrink) t = shrink(t, now);
  if (now >= t.nextPower) {
    t = { ...t, nextPower: now + POWER_EVERY_MS };
    if (t.powers.length < MAX_POWERS) {
      const pw = spawnPower(spawnRng(t), SIZE, (x, y) => !occupied(t, x, y) && !t.gems.some((g) => g.x === x && g.y === y) && !t.powers.some((g) => g.x === x && g.y === y));
      t = { ...t, spawns: t.spawns + 1, ...(pw ? { powers: [...t.powers, pw] } : {}) };
    }
  }
  if (now >= t.nextStar) {
    t = { ...t, nextStar: now + STAR_EVERY_MS };
    if (!t.gems.some((g) => g.v === STAR_VALUE)) {
      const mid: [number, number] = [5, 5];
      const free = !occupied(t, 5, 5) && !t.gems.some((g) => g.x === 5 && g.y === 5);
      t = free ? { ...t, gems: [...t.gems, { x: 5, y: 5, v: STAR_VALUE }] } : addGem(t, STAR_VALUE, mid);
    }
  }
  if (now >= t.endAt) t = { ...t, done: true, heroes: Object.fromEntries(Object.entries(t.heroes).map(([p, h]) => [p, { ...h, dir: null }])) };
  if (t.fx.length && t.fx.every((f) => now - f.at >= 1_500)) t = { ...t, fx: [] };
  return t;
}

export function drop(s: KaosState, id: PlayerId): KaosState {
  if (s.gone.includes(id) || !s.order.includes(id)) return s;
  const t: KaosState = { ...s, gone: [...s.gone, id] };
  return active(t).length < 2 ? { ...t, done: true } : t;
}

export function result(s: KaosState): GameResult | null {
  if (!s.done) return null;
  const stayed = active(s).sort((a, b) => s.heroes[b].score - s.heroes[a].score);
  const ranking: PlayerId[][] = [];
  for (const id of stayed) {
    const last = ranking[ranking.length - 1];
    if (last && s.heroes[last[0]].score === s.heroes[id].score) last.push(id);
    else ranking.push([id]);
  }
  if (s.gone.length) ranking.push(s.gone.slice());
  const scores = Object.fromEntries(stayed.map((p) => [p, s.heroes[p].score]));
  const top = stayed[0];
  const summary = top === undefined ? undefined : ranking[0].length > 1 ? `${s.heroes[top].score} taşla berabere.` : `Kazanan ${s.heroes[top].score} taş topladı.`;
  return { ranking, scores, summary };
}
