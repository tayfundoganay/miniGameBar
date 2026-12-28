import { createRng, type Rng } from '../../core/rng';
import { interleave, splitAlternate, teamOf, teamResult } from '../../core/teams';
import type { GameResult, PlayerId } from '../../core/types';

/**
 * Top Savaşı: turn-based artillery for two teams. Every player has a cannon
 * on a hilly field, red on the left, blue on the right. On your turn pick an
 * angle and a power and fire; the wind pushes the shell. The blast digs a
 * crater and hurts every cannon nearby (your own team's too). A team whose
 * cannons are all destroyed loses; after the last round the team with more
 * health left wins.
 *
 * The host simulates the shot (`fire`) and stores its path so every screen
 * plays the same flight.
 */

export const W = 200;
export const H = 100;
export const G = 0.06;
/** Shell speed per power point. */
export const SPEED = 0.0363;
/** Wind acceleration per wind point. */
export const WIND_K = 0.00083;
export const CRATER = 8;
export const BLAST = 12;
export const MAX_DMG = 45;
export const HIT_RADIUS = 3.5;
export const HP = 100;
export const AIM_MS = 30_000;
/** Shells fly for at most this long on screen. */
export const FLY_MS = 2_600;
/** Shots per player per level. */
export const SHOTS = [3, 4, 5] as const;
/** One against one: a turn comes around fast, so everyone gets more shots. */
export const DUEL_SHOTS = [6, 7, 8] as const;
export const WIND_MAX = [0, 6, 10] as const;

export interface Cannon {
  x: number;
  hp: number;
  team: number;
  dealt: number;
}

export interface Shot {
  id: number;
  by: PlayerId;
  angle: number;
  power: number;
  /** Points of the flight, every few steps. */
  path: [number, number][];
  hit: [number, number] | null;
  damage: Record<PlayerId, number>;
  /** Ground before the blast, so screens can show the crater when the shell lands. */
  before: number[];
}

export type Phase = 'aim' | 'fly' | 'over';

export interface TopState {
  level: number;
  teams: PlayerId[][];
  gone: PlayerId[];
  /** Firing order (teams alternate). */
  seq: PlayerId[];
  ground: number[];
  cannons: Record<PlayerId, Cannon>;
  turn: PlayerId | null;
  /** Turns played. */
  turns: number;
  maxTurns: number;
  wind: number;
  seed: number;
  phase: Phase;
  phaseEnd: number;
  last: Shot | null;
  shotId: number;
}

export type TopAction = { t: 'fire'; angle: number; power: number };

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const round1 = (n: number) => Math.round(n * 10) / 10;

/** Hilly ground, the same on both sides, with a hill in the middle. */
export function makeGround(rng: Rng): number[] {
  const waves = [0, 1, 2].map(() => ({ a: 4 + rng() * 7, f: 0.02 + rng() * 0.05, p: rng() * Math.PI * 2 }));
  const hill = 10 + rng() * 16;
  const half: number[] = [];
  for (let x = 0; x <= W / 2; x++) {
    let h = 26 + waves.reduce((s, w) => s + w.a * Math.sin(x * w.f + w.p), 0);
    h += hill * Math.exp(-(((x - W / 2) / 20) ** 2));
    half.push(round1(clamp(h, 8, 72)));
  }
  return [...half, ...half.slice(0, -1).reverse()];
}

export function groundAt(ground: number[], x: number): number {
  const i = clamp(Math.floor(x), 0, W - 1);
  const f = clamp(x - i, 0, 1);
  return ground[i] * (1 - f) + ground[i + 1] * f;
}

function windFor(seed: number, turn: number, level: number): number {
  const max = WIND_MAX[level];
  if (!max) return 0;
  return Math.round((createRng((seed ^ Math.imul(turn + 7, 0x9e3779b1)) >>> 0)() * 2 - 1) * max);
}

/** Cannon spots: red spread over the left part, blue mirrored. */
export function spots(n: number): number[] {
  if (n <= 1) return [36];
  return Array.from({ length: n }, (_, i) => Math.round(14 + (i * 56) / (n - 1)));
}

export function initTeams(teams: PlayerId[][], rng: Rng, level = 1, now = 0): TopState {
  const lvl = Math.max(0, Math.min(2, Math.round(level) || 0));
  const cannons: Record<PlayerId, Cannon> = {};
  teams.forEach((members, t) => {
    const xs = spots(members.length);
    members.forEach((p, i) => (cannons[p] = { x: t === 0 ? xs[i] : W - xs[i], hp: HP, team: t, dealt: 0 }));
  });
  const seq = interleave(teams);
  const seed = Math.floor(rng() * 0xffffffff) >>> 0;
  return {
    level: lvl,
    teams: teams.map((t) => t.slice()),
    gone: [],
    seq,
    ground: makeGround(rng),
    cannons,
    turn: seq[0] ?? null,
    turns: 0,
    maxTurns: (seq.length <= 2 ? DUEL_SHOTS : SHOTS)[lvl] * seq.length,
    wind: windFor(seed, 0, lvl),
    seed,
    phase: 'aim',
    phaseEnd: now ? now + AIM_MS : 0,
    last: null,
    shotId: 0,
  };
}

export const init = (players: PlayerId[], rng: Rng, level = 1, now = 0) => initTeams(splitAlternate(players), rng, level, now);

export const alive = (s: TopState, p: PlayerId) => !s.gone.includes(p) && (s.cannons[p]?.hp ?? 0) > 0;
const teamAlive = (s: TopState, t: number) => s.teams[t].some((p) => alive(s, p));
export const teamHp = (s: TopState, t: number) => s.teams[t].reduce((n, p) => n + (alive(s, p) ? s.cannons[p].hp : 0), 0);
/**
 * Health a team has left, in percent of what it started with. Teams may differ
 * by one player, so the raw total would favour the bigger one.
 */
export const teamHpPct = (s: TopState, t: number) => hpPct(teamHp(s, t), s.teams[t].length);
export const hpPct = (hp: number, members: number) => round1((hp / Math.max(1, HP * members)) * 100);
/** Where a cannon's barrel starts. */
export const muzzle = (s: Pick<TopState, 'ground'>, c: Cannon): [number, number] => [c.x, groundAt(s.ground, c.x) + 3];

/** Flies a shell. Pure: used by the host to fire and by the view to preview the start of the arc. */
export function fly(s: Pick<TopState, 'ground' | 'cannons' | 'gone'>, by: PlayerId, angle: number, power: number, wind: number, maxSteps = 900) {
  const c = s.cannons[by];
  const dir = c.team === 0 ? 1 : -1;
  const a = (angle * Math.PI) / 180;
  let [x, y] = muzzle(s, c);
  let vx = dir * Math.cos(a) * power * SPEED;
  let vy = Math.sin(a) * power * SPEED;
  const path: [number, number][] = [[round1(x), round1(y)]];
  let hit: [number, number] | null = null;
  for (let i = 1; i <= maxSteps; i++) {
    x += vx;
    y += vy;
    vx += wind * WIND_K;
    vy -= G;
    if (i % 2 === 0) path.push([round1(x), round1(y)]);
    if (x < 0 || x > W) break;
    const g = groundAt(s.ground, x);
    const target = Object.entries(s.cannons).find(([p, o]) => p !== by && o.hp > 0 && !s.gone.includes(p) && Math.hypot(o.x - x, groundAt(s.ground, o.x) + 1.5 - y) < HIT_RADIUS);
    if (y <= g || target) {
      hit = [round1(x), round1(Math.max(y, g))];
      path.push(hit);
      break;
    }
  }
  return { path, hit };
}

function nextTurn(s: TopState, now: number): TopState {
  const turns = s.turns + 1;
  const live = (t: number) => teamAlive(s, t);
  if (!live(0) || !live(1) || turns >= s.maxTurns) return { ...s, turns, turn: null, phase: 'over', phaseEnd: 0 };
  const i = s.turn ? s.seq.indexOf(s.turn) : -1;
  let turn: PlayerId | null = null;
  for (let k = 1; k <= s.seq.length; k++) {
    const p = s.seq[(i + k) % s.seq.length];
    if (alive(s, p)) {
      turn = p;
      break;
    }
  }
  return { ...s, turns, turn, wind: windFor(s.seed, turns, s.level), phase: 'aim', phaseEnd: now + AIM_MS };
}

export function fire(s: TopState, by: PlayerId, angle: number, power: number, now: number): TopState {
  const { path, hit } = fly(s, by, angle, power, s.wind);
  let ground = s.ground;
  const cannons = { ...s.cannons };
  const damage: Record<PlayerId, number> = {};
  if (hit) {
    const [hx, hy] = hit;
    ground = s.ground.map((h, x) => {
      const dx = Math.abs(x - hx);
      if (dx >= CRATER) return h;
      const depth = Math.sqrt(CRATER * CRATER - dx * dx);
      return round1(Math.min(h, Math.max(0, hy - depth)));
    });
    let dealt = 0;
    for (const [p, c] of Object.entries(s.cannons)) {
      if (c.hp <= 0 || s.gone.includes(p)) continue;
      const d = Math.hypot(c.x - hx, groundAt(s.ground, c.x) + 1.5 - hy);
      if (d >= BLAST) continue;
      const dmg = Math.min(c.hp, Math.round(MAX_DMG * (1 - d / BLAST)));
      if (dmg <= 0) continue;
      damage[p] = dmg;
      cannons[p] = { ...c, hp: c.hp - dmg };
      if (c.team !== s.cannons[by].team) dealt += dmg;
    }
    cannons[by] = { ...cannons[by], dealt: cannons[by].dealt + dealt };
  }
  const shot: Shot = { id: s.shotId + 1, by, angle, power, path, hit, damage, before: s.ground };
  return { ...s, ground, cannons, last: shot, shotId: shot.id, phase: 'fly', phaseEnd: now + FLY_MS };
}

export function act(s: TopState, by: PlayerId, a: TopAction, now = 0): TopState | null {
  if (s.phase !== 'aim' || s.turn !== by || !alive(s, by) || !a || a.t !== 'fire') return null;
  if (!Number.isFinite(a.angle) || !Number.isFinite(a.power)) return null;
  return fire(s, by, clamp(Math.round(a.angle), 5, 85), clamp(Math.round(a.power), 10, 100), now);
}

export function tick(s: TopState, now: number): TopState {
  if (s.phase === 'over') return s;
  if (!s.phaseEnd) return { ...s, phaseEnd: now + (s.phase === 'aim' ? AIM_MS : FLY_MS) };
  if (now < s.phaseEnd) return s;
  // Out of time while aiming: the turn is lost.
  return nextTurn({ ...s, last: s.phase === 'aim' ? null : s.last }, now);
}

export function drop(s: TopState, id: PlayerId, now: number): TopState {
  if (s.gone.includes(id) || teamOf(s.teams, id) < 0) return s;
  const t: TopState = { ...s, gone: [...s.gone, id] };
  if (t.phase === 'over') return t;
  if (!teamAlive(t, 0) || !teamAlive(t, 1)) return { ...t, turn: null, phase: 'over', phaseEnd: 0 };
  return t.turn === id && t.phase === 'aim' ? nextTurn(t, now) : t;
}

export function result(s: TopState): GameResult | null {
  if (s.phase !== 'over') return null;
  // Each team scores the share of enemy health it took: the team with more of
  // its own left still wins, and a team that lost narrowly is paid for it.
  const taken = (enemy: number) => round1(100 - teamHpPct(s, enemy));
  return teamResult(s.teams, [taken(1), taken(0)], s.gone, '% hasar');
}
