import type { Rng } from '../../core/rng';
import { rankByScore } from '../../core/ranking';
import type { GameResult, PlayerId } from '../../core/types';

/**
 * Gizli Labirent: both players secretly build a maze for the other (walls on
 * a grid, a way out must stay open). Then both run through the other's maze
 * at the same time without seeing the walls: bumping into one reveals it.
 * Fewer steps wins. Walls stay on the host; only bumped walls are public.
 */

export const BUILD_MS = 90_000;
export const RUN_MS = 150_000;
export const LEVELS = [
  { n: 5, walls: 10, bumpHome: false },
  { n: 6, walls: 16, bumpHome: false },
  { n: 7, walls: 24, bumpHome: true },
];
export const DIRS = [
  { dr: -1, dc: 0, name: 'Yukarı', key: 'ArrowUp' },
  { dr: 0, dc: 1, name: 'Sağ', key: 'ArrowRight' },
  { dr: 1, dc: 0, name: 'Aşağı', key: 'ArrowDown' },
  { dr: 0, dc: -1, name: 'Sol', key: 'ArrowLeft' },
];

/** A wall id: cell index × 2 + (0 = wall on its right side, 1 = wall below it). */
export type Wall = number;
export type Phase = 'build' | 'run' | 'over';

export interface Runner {
  pos: number;
  steps: number;
  bumps: number;
  /** Walls this runner found in the maze they run (public). */
  found: Wall[];
  trail: number[];
  doneAt: number;
}

export interface LabState {
  level: number;
  n: number;
  maxWalls: number;
  seats: PlayerId[];
  phase: Phase;
  phaseEnd: number;
  /** Host-only: walls each player built. Null in the public copy. */
  mazes: Record<PlayerId, Wall[]> | null;
  /** Public: how many walls each builder placed, and who is ready. */
  counts: Record<PlayerId, number>;
  ready: PlayerId[];
  runners: Record<PlayerId, Runner>;
  /** Revealed after the run. */
  shown: Record<PlayerId, Wall[]> | null;
  maxSteps: number;
}

export type LabAction = { t: 'wall'; w: Wall } | { t: 'ready' } | { t: 'move'; d: number };

export const exitOf = (n: number) => n * n - 1;
export const other = (s: LabState, id: PlayerId) => s.seats.find((p) => p !== id)!;

/** The wall between two neighbouring cells, or -1 when they are not neighbours. */
export function wallBetween(n: number, a: number, b: number): Wall {
  const [lo, hi] = a < b ? [a, b] : [b, a];
  if (hi - lo === 1 && Math.floor(lo / n) === Math.floor(hi / n)) return lo * 2;
  if (hi - lo === n) return lo * 2 + 1;
  return -1;
}

/** Is a wall id on the board (not on the outer edge)? */
export function validWall(n: number, w: Wall): boolean {
  if (!Number.isInteger(w) || w < 0 || w >= n * n * 2) return false;
  const cell = w >> 1;
  return w % 2 === 0 ? cell % n < n - 1 : Math.floor(cell / n) < n - 1;
}

export function step(n: number, from: number, d: number): number {
  const D = DIRS[d];
  if (!D) return -1;
  const r = Math.floor(from / n) + D.dr;
  const c = (from % n) + D.dc;
  return r < 0 || c < 0 || r >= n || c >= n ? -1 : r * n + c;
}

/** Shortest way through a maze (number of steps), or -1 when there is none. */
export function shortest(n: number, walls: Wall[]): number {
  const blocked = new Set(walls);
  const dist = new Array(n * n).fill(-1);
  dist[0] = 0;
  const queue = [0];
  while (queue.length) {
    const i = queue.shift()!;
    for (let d = 0; d < 4; d++) {
      const j = step(n, i, d);
      if (j < 0 || dist[j] >= 0 || blocked.has(wallBetween(n, i, j))) continue;
      dist[j] = dist[i] + 1;
      queue.push(j);
    }
  }
  return dist[exitOf(n)];
}

const runner = (): Runner => ({ pos: 0, steps: 0, bumps: 0, found: [], trail: [0], doneAt: 0 });

export function init(seats: PlayerId[], _rng: Rng, level: number, now = 0): LabState {
  const lvl = Math.max(0, Math.min(2, level | 0));
  const L = LEVELS[lvl];
  const two = seats.slice(0, 2);
  return {
    level: lvl,
    n: L.n,
    maxWalls: L.walls,
    seats: two,
    phase: 'build',
    phaseEnd: now ? now + BUILD_MS : 0,
    mazes: Object.fromEntries(two.map((p) => [p, []])),
    counts: Object.fromEntries(two.map((p) => [p, 0])),
    ready: [],
    runners: Object.fromEntries(two.map((p) => [p, runner()])),
    shown: null,
    maxSteps: L.n * L.n * 3,
  };
}

function startRun(s: LabState, now: number): LabState {
  return { ...s, phase: 'run', phaseEnd: now + RUN_MS, ready: [] };
}

const finished = (s: LabState, id: PlayerId) => s.runners[id].pos === exitOf(s.n) || s.runners[id].steps >= s.maxSteps;

function end(s: LabState): LabState {
  return { ...s, phase: 'over', phaseEnd: 0, shown: s.mazes ? { ...s.mazes } : s.shown };
}

export function act(s: LabState, by: PlayerId, a: LabAction, now = 0): LabState | null {
  if (!a || !s.seats.includes(by)) return null;
  if (s.phase === 'build') {
    if (!s.mazes || s.ready.includes(by)) return null;
    if (a.t === 'ready') {
      const ready = [...s.ready, by];
      const next = { ...s, ready };
      return s.seats.every((p) => ready.includes(p)) ? startRun(next, now) : next;
    }
    if (a.t !== 'wall' || !validWall(s.n, a.w)) return null;
    const mine = s.mazes[by];
    const walls = mine.includes(a.w) ? mine.filter((w) => w !== a.w) : [...mine, a.w];
    if (walls.length > s.maxWalls) return null;
    // A way out must always stay open.
    if (shortest(s.n, walls) < 0) return null;
    return { ...s, mazes: { ...s.mazes, [by]: walls }, counts: { ...s.counts, [by]: walls.length } };
  }
  if (s.phase === 'run' && a.t === 'move') {
    if (!s.mazes || finished(s, by)) return null;
    const r = s.runners[by];
    const to = step(s.n, r.pos, a.d);
    if (to < 0) return null;
    const maze = s.mazes[other(s, by)];
    const w = wallBetween(s.n, r.pos, to);
    let next: Runner;
    if (maze.includes(w)) {
      // Bump: the wall shows up and the step still counts. At Efsane you are sent home.
      const home = LEVELS[s.level].bumpHome;
      next = {
        ...r,
        steps: r.steps + 1,
        bumps: r.bumps + 1,
        found: r.found.includes(w) ? r.found : [...r.found, w],
        pos: home ? 0 : r.pos,
        trail: home ? [...r.trail, 0] : r.trail,
      };
    } else {
      next = { ...r, pos: to, steps: r.steps + 1, trail: [...r.trail, to].slice(-200) };
    }
    if (next.pos === exitOf(s.n)) next.doneAt = now || 1;
    const ns = { ...s, runners: { ...s.runners, [by]: next } };
    return s.seats.every((p) => finished(ns, p)) ? end(ns) : ns;
  }
  return null;
}

export function tick(s: LabState, now: number): LabState {
  if (s.phase === 'over') return s;
  if (s.phaseEnd === 0) return { ...s, phaseEnd: now + (s.phase === 'build' ? BUILD_MS : RUN_MS) };
  if (now < s.phaseEnd) return s;
  return s.phase === 'build' ? startRun(s, now) : end(s);
}

/** Score: reaching the exit pays more for fewer steps; otherwise closeness counts a little. */
export function scoreOf(s: LabState, id: PlayerId): number {
  const r = s.runners[id];
  const n = s.n;
  if (r.pos === exitOf(n)) return Math.max(10, s.maxSteps + 10 - r.steps);
  const dist = n - 1 - Math.floor(r.pos / n) + (n - 1 - (r.pos % n));
  return Math.max(0, 2 * (n - 1) - dist);
}

export function result(s: LabState): GameResult | null {
  if (s.phase !== 'over') return null;
  const scores = Object.fromEntries(s.seats.map((p) => [p, scoreOf(s, p)]));
  const [a, b] = s.seats;
  // Equal scores: whoever reached the exit first wins.
  if (b && scores[a] === scores[b] && s.runners[a].doneAt && s.runners[b].doneAt && s.runners[a].doneAt !== s.runners[b].doneAt) {
    const first = s.runners[a].doneAt < s.runners[b].doneAt ? a : b;
    scores[first] += 1;
  }
  const txt = s.seats.map((p) => (s.runners[p].pos === exitOf(s.n) ? `${s.runners[p].steps} adım` : 'çıkamadı')).join(' - ');
  return rankByScore(s.seats, scores, [], txt);
}

export function publicView(s: LabState): LabState {
  return { ...s, mazes: null };
}

export function privateView(s: LabState, id: PlayerId): { walls: Wall[] } | null {
  if (!s.mazes || !s.mazes[id]) return null;
  return { walls: s.mazes[id] };
}

/** The mazes left with the old host: both build again (the run starts over). */
export function restore(pub: LabState): LabState {
  if (pub.mazes !== null || pub.phase === 'over') return { ...pub, mazes: pub.mazes ?? {} };
  return {
    ...pub,
    phase: 'build',
    phaseEnd: 0,
    mazes: Object.fromEntries(pub.seats.map((p) => [p, []])),
    counts: Object.fromEntries(pub.seats.map((p) => [p, 0])),
    ready: [],
    runners: Object.fromEntries(pub.seats.map((p) => [p, runner()])),
  };
}
