import { createRng, secretSeed, type Rng } from '../../core/rng';
import type { GameResult, PlayerId } from '../../core/types';
import { MAX_POWERS, POWER_EVERY_MS, applyPower, noPowers, spawnPower, steer, type Power, type PowerTimers } from '../kaos/powers';
import { DIRS, OPPOSITE, SIZE, SPAWNS, makeMap, rock, type Dir } from '../kaos/logic';

/**
 * Sıcak Bomba: a hot-potato chase for up to ten players in the Kaos arena.
 *
 * One player carries a lit bomb. The carrier passes it by bumping into
 * someone (walking into their cell, or someone walking into the carrier).
 * The fuse length is secret; when it goes off the carrier is out and a new
 * bomb goes to a random survivor. The last one standing wins.
 *
 * Everyone can drop a 🧱 wall behind them to block the carrier, and use a
 * ⚡ shock to freeze neighbours for a moment (the carrier uses it to catch
 * runners, runners use it to escape).
 *
 * The fuse and the seed that draws it are host-only (`hidden`).
 */

export const STEP_MS = 250;
export const READY_MS = 3_000;
/** Pause after a blast before the next bomb is lit. */
export const BLAST_MS = 3_000;
export const WALL_MS = 6_000;
export const WALL_COOLDOWN_MS = 3_000;
export const SHOCK_COOLDOWN_MS = 6_000;
export const STUN_MS = 1_200;
/** The previous carrier cannot get the bomb straight back for this long. */
export const NO_RETURN_MS = 1_500;
/** Fuse range per level (ms). */
export const FUSE: [number, number][] = [
  [20_000, 30_000],
  [14_000, 24_000],
  [10_000, 18_000],
];

export interface Runner extends PowerTimers {
  x: number;
  y: number;
  dir: Dir | null;
  face: Dir;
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

export interface Fx {
  id: number;
  kind: 'shock' | 'pass' | 'boom' | 'power';
  x: number;
  y: number;
  by: PlayerId;
  at: number;
}

export type BombaAction = { t: 'dir'; d: Dir | null } | { t: 'wall' } | { t: 'shock' };

export interface BombaState {
  level: number;
  order: PlayerId[];
  gone: PlayerId[];
  /** Blown up, in order. */
  out: PlayerId[];
  map: string;
  runners: Record<PlayerId, Runner>;
  walls: Wall[];
  /** 1-based bomb number. */
  bomb: number;
  carrier: PlayerId | null;
  /** Who passed it last, and when (no straight return). */
  from: PlayerId | null;
  passedAt: number;
  /** When this bomb was lit (public: the view speeds up the ticking). */
  litAt: number;
  /** Host only: when it goes off. 0 in the public copy. */
  fuseAt: number;
  /** Nobody moves before this (start and after a blast). */
  goAt: number;
  stepAt: number;
  seed: number;
  fx: Fx[];
  fxId: number;
  /** Power-ups lying on the board. */
  powers: Power[];
  nextPower: number;
  done: boolean;
}

const key = (x: number, y: number) => y * SIZE + x;
export const alive = (s: BombaState) => s.order.filter((p) => !s.gone.includes(p) && !s.out.includes(p));

function rngFor(s: BombaState, salt: number): Rng {
  return createRng((s.seed ^ Math.imul(s.bomb + 1, 0x9e3779b1) ^ salt) >>> 0);
}

function pushFx(s: BombaState, kind: Fx['kind'], x: number, y: number, by: PlayerId, now: number): BombaState {
  const fx = [...s.fx.filter((f) => now - f.at < 1_500), { id: s.fxId + 1, kind, x, y, by, at: now }];
  return { ...s, fx, fxId: s.fxId + 1 };
}

/** Lights bomb number `bomb` in a random survivor's hands. */
function light(s: BombaState, bomb: number, now: number): BombaState {
  const live = alive(s);
  if (live.length <= 1) return { ...s, carrier: null, fuseAt: 0, done: true };
  const t = { ...s, bomb };
  const rng = rngFor(t, 1);
  const carrier = live[Math.floor(rng() * live.length)];
  const [lo, hi] = FUSE[s.level];
  const goAt = now + (bomb === 1 ? READY_MS : BLAST_MS);
  return {
    ...t,
    carrier,
    from: null,
    passedAt: 0,
    litAt: goAt,
    fuseAt: goAt + lo + Math.floor(rng() * (hi - lo)),
    goAt,
    stepAt: goAt + STEP_MS,
  };
}

export function init(players: PlayerId[], rng: Rng, level = 1, now = 0, seed = secretSeed()): BombaState {
  const lvl = Math.max(0, Math.min(2, Math.round(level) || 0));
  const runners: Record<PlayerId, Runner> = {};
  players.forEach((p, i) => {
    const [x, y] = SPAWNS[i % SPAWNS.length];
    runners[p] = { x, y, dir: null, face: y < SIZE / 2 ? 'd' : 'u', stunUntil: 0, wallReady: 0, shockReady: 0, ...noPowers() };
  });
  const s: BombaState = {
    level: lvl,
    order: players.slice(),
    gone: [],
    out: [],
    map: makeMap(rng),
    runners,
    walls: [],
    bomb: 0,
    carrier: null,
    from: null,
    passedAt: 0,
    litAt: 0,
    fuseAt: 0,
    goAt: 0,
    stepAt: 0,
    seed,
    fx: [],
    fxId: 0,
    powers: [],
    nextPower: now + READY_MS + POWER_EVERY_MS,
    done: false,
  };
  return light(s, 1, now);
}

function heroAt(s: BombaState, x: number, y: number, ignore?: PlayerId): PlayerId | undefined {
  return alive(s).find((p) => p !== ignore && s.runners[p].x === x && s.runners[p].y === y);
}

function blocked(s: BombaState, x: number, y: number, ignore?: PlayerId): boolean {
  return rock(s, x, y) || s.walls.some((w) => w.x === x && w.y === y) || !!heroAt(s, x, y, ignore);
}

export function act(s: BombaState, id: PlayerId, a: BombaAction, now = 0): BombaState | null {
  if (s.done || !a || typeof a !== 'object' || !alive(s).includes(id)) return null;
  const r = s.runners[id];
  if (a.t === 'dir') {
    if (a.d !== null && !(a.d in DIRS)) return null;
    const d = steer(a.d, r, now);
    if (d === r.dir) return null;
    return { ...s, runners: { ...s.runners, [id]: { ...r, dir: d, face: d ?? r.face } } };
  }
  if (now < r.stunUntil || now < s.goAt) return null;
  if (a.t === 'wall') {
    if (now < r.wallReady) return null;
    const [dx, dy] = DIRS[OPPOSITE[r.face]];
    const x = r.x + dx;
    const y = r.y + dy;
    if (blocked(s, x, y) || s.powers.some((g) => g.x === x && g.y === y)) return null;
    return {
      ...s,
      walls: [...s.walls, { x, y, by: id, until: now + WALL_MS }],
      runners: { ...s.runners, [id]: { ...r, wallReady: now + WALL_COOLDOWN_MS } },
    };
  }
  if (a.t === 'shock') {
    if (now < r.shockReady) return null;
    let t: BombaState = { ...s, runners: { ...s.runners, [id]: { ...r, shockReady: now + SHOCK_COOLDOWN_MS } } };
    t = pushFx(t, 'shock', r.x, r.y, id, now);
    for (const p of alive(s)) {
      const o = t.runners[p];
      if (p === id || Math.max(Math.abs(o.x - r.x), Math.abs(o.y - r.y)) > 1 || now < o.shieldUntil) continue;
      t = { ...t, runners: { ...t.runners, [p]: { ...o, dir: null, stunUntil: now + STUN_MS } } };
    }
    return t;
  }
  return null;
}

/** The carrier hands the bomb to `to` (unless `to` just passed it). */
function pass(s: BombaState, to: PlayerId, now: number): BombaState {
  if (!s.carrier || to === s.carrier) return s;
  if (to === s.from && now - s.passedAt < NO_RETURN_MS) return s;
  const r = s.runners[to];
  if (now < r.shieldUntil) return s;
  return pushFx({ ...s, carrier: to, from: s.carrier, passedAt: now }, 'pass', r.x, r.y, to, now);
}

function step(s: BombaState, now: number, fastOnly = false): BombaState {
  const live = alive(s);
  const want = new Map<PlayerId, [number, number]>();
  for (const p of live) {
    const r = s.runners[p];
    if (!r.dir || now < r.stunUntil || (fastOnly && now >= r.speedUntil)) continue;
    const [dx, dy] = DIRS[r.dir];
    want.set(p, [r.x + dx, r.y + dy]);
  }
  const runners = { ...s.runners };
  const targets = [...want.values()].map(([x, y]) => key(x, y));
  let bump: PlayerId | null = null;
  const carrier = s.carrier;
  for (const [p, [x, y]] of want) {
    const r = runners[p];
    const clashWith = [...want.entries()].find(([q, [qx, qy]]) => q !== p && qx === x && qy === y)?.[0];
    const hit = heroAt(s, x, y, p);
    // Contact with the carrier passes the bomb.
    if (carrier) {
      if (p === carrier && (hit ?? clashWith)) bump ??= (hit ?? clashWith)!;
      else if (p !== carrier && (hit === carrier || clashWith === carrier)) bump ??= p;
    }
    if (targets.filter((k) => k === key(x, y)).length > 1 || blocked(s, x, y, p)) {
      if (!hit && !clashWith) runners[p] = { ...r, dir: null };
      continue;
    }
    runners[p] = { ...r, x, y };
  }
  let t: BombaState = { ...s, runners };
  for (const pw of t.powers) {
    const owner = live.find((p) => t.runners[p].x === pw.x && t.runners[p].y === pw.y);
    if (!owner) continue;
    t = { ...t, runners: applyPower(t.runners, owner, pw.k, now, live), powers: t.powers.filter((x) => x !== pw) };
    t = pushFx(t, 'power', pw.x, pw.y, owner, now);
  }
  return bump ? pass(t, bump, now) : t;
}

function blast(s: BombaState, now: number): BombaState {
  const victim = s.carrier!;
  const r = s.runners[victim];
  let t: BombaState = pushFx({ ...s, out: [...s.out, victim], carrier: null, fuseAt: 0 }, 'boom', r.x, r.y, victim, now);
  // Everyone stops for the break.
  t = { ...t, runners: Object.fromEntries(Object.entries(t.runners).map(([p, x]) => [p, { ...x, dir: null }])) };
  return light(t, s.bomb + 1, now);
}

export function tick(s: BombaState, now: number): BombaState {
  if (s.done) return s;
  let t = s;
  // Restored by a new host: a fresh fuse is drawn by `restore`; clocks restart here.
  if (!t.fuseAt && t.carrier) {
    const [lo, hi] = FUSE[t.level];
    const rng = rngFor(t, 2);
    t = { ...t, goAt: now, litAt: now, stepAt: now + STEP_MS, nextPower: now + POWER_EVERY_MS, fuseAt: now + lo + Math.floor(rng() * (hi - lo)) };
  }
  const walls = t.walls.filter((w) => w.until > now);
  if (walls.length !== t.walls.length) t = { ...t, walls };
  if (now >= t.goAt) {
    for (let i = 0; i < 3 && now >= t.stepAt; i++) t = { ...step(step(t, t.stepAt), t.stepAt, true), stepAt: t.stepAt + STEP_MS };
    if (now >= t.stepAt) t = { ...t, stepAt: now + STEP_MS };
    if (now >= t.nextPower) {
      const u = t;
      const pw = u.powers.length < MAX_POWERS ? spawnPower(rngFor(u, 1000 + u.fxId), SIZE, (x, y) => !blocked(u, x, y) && !u.powers.some((g) => g.x === x && g.y === y)) : null;
      t = { ...t, nextPower: now + POWER_EVERY_MS, ...(pw ? { powers: [...t.powers, pw] } : {}) };
    }
  }
  if (t.carrier && now >= t.fuseAt) t = blast(t, now);
  if (t.fx.length && t.fx.every((f) => now - f.at >= 1_500)) t = { ...t, fx: [] };
  return t;
}

export function drop(s: BombaState, id: PlayerId, now: number): BombaState {
  if (s.gone.includes(id) || !s.order.includes(id)) return s;
  const t: BombaState = { ...s, gone: [...s.gone, id] };
  if (t.done) return t;
  if (alive(t).length <= 1) return { ...t, carrier: null, fuseAt: 0, done: true };
  // The bomb leaves with them: light a new one.
  return s.carrier === id ? light({ ...t, carrier: null }, t.bomb + 1, now) : t;
}

export function result(s: BombaState): GameResult | null {
  if (!s.done) return null;
  const ranking: PlayerId[][] = [];
  const left = alive(s);
  if (left.length) ranking.push(left);
  for (let i = s.out.length - 1; i >= 0; i--) ranking.push([s.out[i]]);
  if (s.gone.length) ranking.push(s.gone.slice());
  return { ranking, summary: left.length === 1 ? `${s.out.length} bomba patladı, son kalan kazandı.` : undefined };
}

// ---------- Hidden info ----------

export function publicView(s: BombaState): BombaState {
  return { ...s, fuseAt: 0, seed: 0 };
}

/** A new host does not know the fuse: a new one is drawn on the next tick. */
export function restore(pub: BombaState, seed = secretSeed()): BombaState {
  return { ...pub, seed, fuseAt: 0 };
}
