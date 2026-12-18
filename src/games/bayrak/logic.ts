import type { Rng } from '../../core/rng';
import { splitAlternate, teamOf, teamResult } from '../../core/teams';
import type { GameResult, PlayerId } from '../../core/types';

/**
 * Bayrak Kapmaca: capture the flag for two teams on a small arena.
 *
 * - The left half belongs to team 0 (red), the right half to team 1 (blue);
 *   the middle column is neutral.
 * - Walk onto the other team's 🚩 to pick it up, carry it back to your own
 *   base (the two outer columns of your side) to score.
 * - In your own half you are the guard: an opponent who ends up next to you
 *   (up, down, left or right) is caught. A caught player goes back to their
 *   base, is frozen for a moment and drops the flag (it flies home).
 * - 🧱 Duvar: drops a wall behind you, like in Kaos Meydanı.
 *
 * The host moves everyone on its clock (`tick`); players only send direction
 * changes and wall presses.
 */

export const W = 13;
export const H = 9;
export const MID = 6;
export const STEP_MS = 250;
export const READY_MS = 3_000;
export const WALL_MS = 6_000;
export const WALL_COOLDOWN_MS = 3_000;
export const JAIL_MS = 1_500;
export const DURATION = [120, 180, 240] as const;
export const CAPS_TO_WIN = [2, 3, 3] as const;

export type Dir = 'u' | 'd' | 'l' | 'r';
export const DIRS: Record<Dir, [number, number]> = { u: [0, -1], d: [0, 1], l: [-1, 0], r: [1, 0] };
const OPPOSITE: Record<Dir, Dir> = { u: 'd', d: 'u', l: 'r', r: 'l' };

export interface Runner {
  x: number;
  y: number;
  dir: Dir | null;
  face: Dir;
  team: number;
  /** Carries the other team's flag. */
  flag: boolean;
  stunUntil: number;
  wallReady: number;
  caps: number;
  tags: number;
}

export interface Wall {
  x: number;
  y: number;
  by: PlayerId;
  until: number;
}

export interface Fx {
  id: number;
  kind: 'tag' | 'cap' | 'grab' | 'wall';
  x: number;
  y: number;
  team: number;
  at: number;
}

export interface BayrakState {
  level: number;
  teams: PlayerId[][];
  gone: PlayerId[];
  map: string;
  runners: Record<PlayerId, Runner>;
  walls: Wall[];
  score: [number, number];
  /** Flag homes per team. */
  homes: [number, number][];
  steps: number;
  stepAt: number;
  startAt: number;
  endAt: number;
  fx: Fx[];
  fxId: number;
  done: boolean;
}

export type BayrakAction = { t: 'dir'; d: Dir | null } | { t: 'wall' };

const key = (x: number, y: number) => y * W + x;
const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < H;
export const rock = (s: Pick<BayrakState, 'map'>, x: number, y: number) => !inside(x, y) || s.map[key(x, y)] === '#';
/** Which team's half a column is (-1 for the neutral middle). */
export const sideOf = (x: number) => (x < MID ? 0 : x > MID ? 1 : -1);
/** Scoring zone of a team: its two outer columns. */
export const inBase = (team: number, x: number) => (team === 0 ? x <= 1 : x >= W - 2);

const SPAWN_ROWS = [4, 2, 6, 0, 8];
export const spawnOf = (team: number, i: number): [number, number] => [team === 0 ? 0 : W - 1, SPAWN_ROWS[i % SPAWN_ROWS.length]];
export const HOMES: [number, number][] = [
  [1, 4],
  [W - 2, 4],
];

/** Rocks mirrored left-right; bases, flags and the middle row stay open and everything stays reachable. */
export function makeMap(rng: Rng): string {
  for (let attempt = 0; attempt < 60; attempt++) {
    const cells = Array<string>(W * H).fill('.');
    for (let y = 0; y < H; y++)
      for (let x = 2; x <= MID; x++) {
        if (y === 4 || rng() >= 0.2) continue;
        cells[key(x, y)] = '#';
        cells[key(W - 1 - x, y)] = '#';
      }
    for (const [hx, hy] of HOMES) for (const [dx, dy] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) if (inside(hx + dx, hy + dy)) cells[key(hx + dx, hy + dy)] = '.';
    const map = cells.join('');
    if (connected(map) && ([...map].filter((c) => c === '#').length >= 10 || attempt > 50)) return map;
  }
  return '.'.repeat(W * H);
}

function connected(map: string): boolean {
  const free = [...map].filter((c) => c === '.').length;
  const seen = new Set<number>([0]);
  const queue = [0];
  while (queue.length) {
    const k = queue.pop()!;
    const x = k % W;
    const y = Math.floor(k / W);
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

export const active = (s: BayrakState) => s.teams.flat().filter((p) => !s.gone.includes(p) && s.runners[p]);

function occupied(s: BayrakState, x: number, y: number, ignore?: PlayerId): boolean {
  if (rock(s, x, y) || s.walls.some((w) => w.x === x && w.y === y)) return true;
  return active(s).some((p) => p !== ignore && s.runners[p].x === x && s.runners[p].y === y);
}

/** Is the flag of `team` at home (not carried)? */
export const flagHome = (s: BayrakState, team: number) => !active(s).some((p) => s.runners[p].team !== team && s.runners[p].flag);

export function initTeams(teams: PlayerId[][], rng: Rng, level = 1, now = 0): BayrakState {
  const lvl = Math.max(0, Math.min(2, Math.round(level) || 0));
  const runners: Record<PlayerId, Runner> = {};
  teams.forEach((members, t) =>
    members.forEach((p, i) => {
      const [x, y] = spawnOf(t, i);
      runners[p] = { x, y, dir: null, face: t === 0 ? 'r' : 'l', team: t, flag: false, stunUntil: 0, wallReady: 0, caps: 0, tags: 0 };
    }),
  );
  return {
    level: lvl,
    teams: teams.map((t) => t.slice()),
    gone: [],
    map: makeMap(rng),
    runners,
    walls: [],
    score: [0, 0],
    homes: HOMES.map((h) => [...h] as [number, number]),
    steps: 0,
    stepAt: now + READY_MS + STEP_MS,
    startAt: now + READY_MS,
    endAt: now ? now + READY_MS + DURATION[lvl] * 1000 : 0,
    fx: [],
    fxId: 0,
    done: false,
  };
}

export const init = (players: PlayerId[], rng: Rng, level = 1, now = 0) => initTeams(splitAlternate(players), rng, level, now);

function pushFx(s: BayrakState, kind: Fx['kind'], x: number, y: number, team: number, now: number): BayrakState {
  return { ...s, fx: [...s.fx.filter((f) => now - f.at < 1_500), { id: s.fxId + 1, kind, x, y, team, at: now }], fxId: s.fxId + 1 };
}

export function act(s: BayrakState, id: PlayerId, a: BayrakAction, now = 0): BayrakState | null {
  if (s.done || !a || typeof a !== 'object' || !active(s).includes(id)) return null;
  const r = s.runners[id];
  if (a.t === 'dir') {
    if (a.d !== null && !(a.d in DIRS)) return null;
    if (a.d === r.dir) return null;
    return { ...s, runners: { ...s.runners, [id]: { ...r, dir: a.d, face: a.d ?? r.face } } };
  }
  if (a.t === 'wall') {
    if (now < s.startAt || now < r.stunUntil || now < r.wallReady) return null;
    const [dx, dy] = DIRS[OPPOSITE[r.face]];
    const x = r.x + dx;
    const y = r.y + dy;
    if (occupied(s, x, y) || s.homes.some(([hx, hy]) => hx === x && hy === y)) return null;
    const t: BayrakState = {
      ...s,
      walls: [...s.walls, { x, y, by: id, until: now + WALL_MS }],
      runners: { ...s.runners, [id]: { ...r, wallReady: now + WALL_COOLDOWN_MS } },
    };
    return pushFx(t, 'wall', x, y, r.team, now);
  }
  return null;
}

/** Sends a caught player back to their base: frozen, flag dropped. */
function jail(s: BayrakState, id: PlayerId, by: PlayerId, now: number): BayrakState {
  const r = s.runners[id];
  const i = s.teams[r.team].indexOf(id);
  let [x, y] = spawnOf(r.team, i);
  for (let k = 0; k < H && occupied(s, x, y, id); k++) y = (y + 1) % H;
  if (occupied(s, x, y, id)) [x, y] = [r.x, r.y];
  let t: BayrakState = pushFx(s, 'tag', r.x, r.y, s.runners[by].team, now);
  t = {
    ...t,
    runners: {
      ...t.runners,
      [id]: { ...r, x, y, dir: null, flag: false, stunUntil: now + JAIL_MS },
      [by]: { ...t.runners[by], tags: t.runners[by].tags + 1 },
    },
  };
  return t;
}

function step(s: BayrakState, now: number): BayrakState {
  const live = active(s);
  const slow = s.level === 2 && s.steps % 2 === 1;
  const want = new Map<PlayerId, [number, number]>();
  for (const p of live) {
    const r = s.runners[p];
    if (!r.dir || now < r.stunUntil || (slow && r.flag)) continue;
    const [dx, dy] = DIRS[r.dir];
    want.set(p, [r.x + dx, r.y + dy]);
  }
  const runners = { ...s.runners };
  const targets = [...want.values()].map(([x, y]) => key(x, y));
  for (const [p, [x, y]] of want) {
    const r = runners[p];
    const clash = targets.filter((k) => k === key(x, y)).length > 1;
    // Nobody may stand on their own flag (no camping on it); a flag carrier may pass to reach the base.
    const ownFlag = !r.flag && s.homes[r.team][0] === x && s.homes[r.team][1] === y;
    if (clash || ownFlag || occupied(s, x, y, p)) {
      const byRunner = clash || live.some((q) => q !== p && s.runners[q].x === x && s.runners[q].y === y);
      if (!byRunner) runners[p] = { ...r, dir: null };
      continue;
    }
    runners[p] = { ...r, x, y };
  }
  let t: BayrakState = { ...s, runners, steps: s.steps + 1 };

  // Grab the other flag.
  for (const p of live) {
    const r = t.runners[p];
    const [hx, hy] = t.homes[1 - r.team];
    if (!r.flag && now >= r.stunUntil && r.x === hx && r.y === hy && flagHome(t, 1 - r.team)) {
      t = pushFx({ ...t, runners: { ...t.runners, [p]: { ...r, flag: true } } }, 'grab', r.x, r.y, r.team, now);
    }
  }

  // Tags: an opponent next to a guard in the guard's half is caught.
  for (const p of live) {
    for (const q of live) {
      const a = t.runners[p];
      const b = t.runners[q];
      if (a.team === b.team || now < a.stunUntil || now < b.stunUntil) continue;
      if (Math.abs(a.x - b.x) + Math.abs(a.y - b.y) !== 1) continue;
      // q is caught when standing in p's half.
      if (sideOf(b.x) === a.team) t = jail(t, q, p, now);
    }
  }

  // Bring it home.
  for (const p of live) {
    const r = t.runners[p];
    if (!r.flag || !inBase(r.team, r.x)) continue;
    const score: [number, number] = [...t.score];
    score[r.team] += 1;
    t = pushFx({ ...t, score, runners: { ...t.runners, [p]: { ...r, flag: false, caps: r.caps + 1 } } }, 'cap', r.x, r.y, r.team, now);
    if (score[r.team] >= CAPS_TO_WIN[t.level]) t = { ...t, done: true };
  }
  return t;
}

export function tick(s: BayrakState, now: number): BayrakState {
  if (s.done) return s;
  let t = s;
  if (!t.endAt) t = { ...t, startAt: now + READY_MS, endAt: now + READY_MS + DURATION[t.level] * 1000, stepAt: now + READY_MS + STEP_MS };
  const walls = t.walls.filter((w) => w.until > now);
  if (walls.length !== t.walls.length) t = { ...t, walls };
  for (let i = 0; i < 3 && now >= t.stepAt && !t.done; i++) t = { ...step(t, t.stepAt), stepAt: t.stepAt + STEP_MS };
  if (now >= t.stepAt) t = { ...t, stepAt: now + STEP_MS };
  if (now >= t.endAt) t = { ...t, done: true };
  if (t.done) t = { ...t, runners: Object.fromEntries(Object.entries(t.runners).map(([p, r]) => [p, { ...r, dir: null }])) };
  if (t.fx.length && t.fx.every((f) => now - f.at >= 1_500)) t = { ...t, fx: [] };
  return t;
}

export function drop(s: BayrakState, id: PlayerId): BayrakState {
  if (s.gone.includes(id) || teamOf(s.teams, id) < 0) return s;
  const r = s.runners[id];
  const t: BayrakState = { ...s, gone: [...s.gone, id], runners: r ? { ...s.runners, [id]: { ...r, flag: false, dir: null } } : s.runners };
  const left = (k: number) => t.teams[k].filter((p) => !t.gone.includes(p)).length;
  return left(0) === 0 || left(1) === 0 ? { ...t, done: true } : t;
}

export function result(s: BayrakState): GameResult | null {
  if (!s.done) return null;
  const score: [number, number] = [...s.score];
  for (const k of [0, 1]) {
    if (s.teams[k].every((p) => s.gone.includes(p)) && score[k] >= score[1 - k]) score[k] = score[1 - k] - 1;
  }
  return teamResult(s.teams, score, s.gone, 'bayrak');
}
