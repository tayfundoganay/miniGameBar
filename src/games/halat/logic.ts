import { createRng, shuffle } from '../../core/rng';
import { splitAlternate, teamOf, teamResult } from '../../core/teams';
import type { GameResult, PlayerId } from '../../core/types';

/**
 * Halat Çekme: two teams pull one rope. Every player gets their own stream of
 * quick questions (four choices); each right answer pulls the rope one notch
 * toward their team, a wrong one locks them for a moment. The rope reaching a
 * team's line ends the game at once; otherwise the side the knot is on when
 * the clock runs out wins.
 *
 * Questions come from the public seed, the player and a counter, so the host
 * can check an answer without sending anything secret.
 */

export const READY_MS = 3_000;
export const WRONG_LOCK_MS = 1_200;
/** The rope is won at ±ROPE_END. */
export const ROPE_END = 100;
/** Rope moved by one right answer (for a team of average size). */
export const PULL = 4;
/** Round length per level (seconds). */
export const DURATION = [60, 75, 90] as const;

export interface Question {
  text: string;
  answer: number;
  choices: number[];
}

export interface Pull {
  id: number;
  by: PlayerId;
  ok: boolean;
  at: number;
}

export interface HalatState {
  level: number;
  teams: PlayerId[][];
  gone: PlayerId[];
  seed: number;
  /** Knot position: positive is toward team 0 (left), negative toward team 1. */
  rope: number;
  /** Weighted right answers per team. */
  pulls: [number, number];
  /** Question number each player is on. */
  qi: Record<PlayerId, number>;
  lockUntil: Record<PlayerId, number>;
  right: Record<PlayerId, number>;
  startAt: number;
  endAt: number;
  log: Pull[];
  logId: number;
  done: boolean;
}

export type HalatAction = { t: 'ans'; i: number; c: number };

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** The `i`th question of a player (same on every device). */
export function question(seed: number, player: PlayerId, i: number, level: number): Question {
  const rng = createRng((seed ^ hash(player) ^ Math.imul(i + 1, 0x9e3779b1)) >>> 0);
  const r = (a: number, b: number) => a + Math.floor(rng() * (b - a + 1));
  let text: string;
  let answer: number;
  const kind = level === 0 ? r(0, 1) : level === 1 ? r(0, 2) : r(0, 4);
  if (kind === 0) {
    const a = r(2, level === 0 ? 20 : 60);
    const b = r(2, level === 0 ? 20 : 40);
    text = `${a} + ${b}`;
    answer = a + b;
  } else if (kind === 1) {
    const a = r(5, level === 0 ? 20 : 70);
    const b = r(1, a - 1);
    text = `${a} − ${b}`;
    answer = a - b;
  } else if (kind === 2) {
    const a = r(2, 9);
    const b = r(2, level === 2 ? 12 : 9);
    text = `${a} × ${b}`;
    answer = a * b;
  } else if (kind === 3) {
    const a = r(2, 9);
    const b = r(2, 9);
    const c = r(1, 20);
    text = `${a} × ${b} + ${c}`;
    answer = a * b + c;
  } else {
    const b = r(2, 9);
    const q = r(2, 12);
    text = `${b * q} ÷ ${b}`;
    answer = q;
  }
  const set = new Set<number>([answer]);
  const near = [1, 2, 10, -1, -2, -10, 3, -3, 5, -5];
  while (set.size < 4) {
    const d = near[Math.floor(rng() * near.length)];
    if (answer + d >= 0) set.add(answer + d);
  }
  const choices = shuffle(rng, [...set]);
  return { text, answer, choices };
}

export function initTeams(teams: PlayerId[][], rng: () => number, level = 1, now = 0): HalatState {
  const lvl = Math.max(0, Math.min(2, Math.round(level) || 0));
  const all = teams.flat();
  return {
    level: lvl,
    teams: teams.map((t) => t.slice()),
    gone: [],
    seed: Math.floor(rng() * 0xffffffff) >>> 0,
    rope: 0,
    pulls: [0, 0],
    qi: Object.fromEntries(all.map((p) => [p, 0])),
    lockUntil: Object.fromEntries(all.map((p) => [p, 0])),
    right: Object.fromEntries(all.map((p) => [p, 0])),
    startAt: now + READY_MS,
    endAt: now ? now + READY_MS + DURATION[lvl] * 1000 : 0,
    log: [],
    logId: 0,
    done: false,
  };
}

export const init = (players: PlayerId[], rng: () => number, level = 1, now = 0) => initTeams(splitAlternate(players), rng, level, now);

const live = (s: HalatState, t: number) => s.teams[t].filter((p) => !s.gone.includes(p));

/** Rope moved by one right answer of team `t`: smaller teams pull harder, so 2 vs 3 stays fair. */
export function pullOf(s: HalatState, t: number): number {
  const sizes = s.teams.map((_, i) => Math.max(1, live(s, i).length));
  const mean = (sizes[0] + sizes[1]) / 2;
  return mean / sizes[t];
}

const round1 = (n: number) => Math.round(n * 10) / 10;

export function act(s: HalatState, by: PlayerId, a: HalatAction, now = 0): HalatState | null {
  const t = teamOf(s.teams, by);
  if (s.done || t < 0 || s.gone.includes(by) || !a || a.t !== 'ans') return null;
  if (now < s.startAt || now < (s.lockUntil[by] ?? 0) || a.i !== s.qi[by] || !Number.isFinite(a.c)) return null;
  const q = question(s.seed, by, s.qi[by], s.level);
  const ok = a.c === q.answer;
  const log = [...s.log.slice(-7), { id: s.logId + 1, by, ok, at: now }];
  const base = { ...s, qi: { ...s.qi, [by]: s.qi[by] + 1 }, log, logId: s.logId + 1 };
  if (!ok) return { ...base, lockUntil: { ...s.lockUntil, [by]: now + WRONG_LOCK_MS } };
  const w = pullOf(s, t);
  const pulls: [number, number] = [...s.pulls];
  pulls[t] = round1(pulls[t] + w);
  const rope = Math.max(-ROPE_END, Math.min(ROPE_END, round1(s.rope + (t === 0 ? 1 : -1) * w * PULL)));
  return { ...base, pulls, rope, right: { ...s.right, [by]: s.right[by] + 1 }, done: Math.abs(rope) >= ROPE_END };
}

export function tick(s: HalatState, now: number): HalatState {
  if (s.done) return s;
  // Restored by a new host: the clock starts again.
  if (!s.endAt) return { ...s, startAt: now + READY_MS, endAt: now + READY_MS + DURATION[s.level] * 1000 };
  return now >= s.endAt ? { ...s, done: true } : s;
}

export function drop(s: HalatState, id: PlayerId): HalatState {
  if (s.gone.includes(id) || teamOf(s.teams, id) < 0) return s;
  const t = { ...s, gone: [...s.gone, id] };
  return live(t, 0).length === 0 || live(t, 1).length === 0 ? { ...t, done: true } : t;
}

/** Which team holds the rope: 0, 1, or -1 for dead centre. */
export function leader(s: HalatState): number {
  if (live(s, 0).length === 0 && live(s, 1).length > 0) return 1;
  if (live(s, 1).length === 0 && live(s, 0).length > 0) return 0;
  return s.rope > 0 ? 0 : s.rope < 0 ? 1 : -1;
}

export function result(s: HalatState): GameResult | null {
  if (!s.done) return null;
  const w = leader(s);
  // The knot decides; the pull counts carry how close it was.
  const score: [number, number] = [s.pulls[0], s.pulls[1]];
  if (w === -1) score[1] = score[0];
  else if (score[w] <= score[1 - w]) score[w] = score[1 - w] + 0.1;
  const r = teamResult(s.teams, [round1(score[0]), round1(score[1])], s.gone, 'çekiş');
  if (Math.abs(s.rope) >= ROPE_END) r.summary = `${r.summary} · halat çizgiye ulaştı!`;
  return r;
}
