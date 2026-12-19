import type { Rng } from '../../core/rng';
import { splitAlternate, teamOf, teamResult, teamLabel } from '../../core/teams';
import type { GameResult, PlayerId } from '../../core/types';
import { FLASH_MS, H, TASK_MAX, W, drawError, isDraw, points, tapError, tasks, thin, type Pt, type Task } from '../gozkarari/logic';

/**
 * Göz Kararı Takım Savaşı: two teams get the same Göz Kararı tasks at the
 * same time. Everyone answers secretly; when all have answered (or time is
 * up) the answers open together.
 *
 * Tap tasks: the team's mark is the average of its members' taps, and the
 * mark is scored (errors can cancel out, one wild tap drags the team). Draw
 * tasks: the team scores the average of its members' points. Either way a
 * member who did not answer counts as a miss. The single most accurate player
 * of a task earns their team a bonus; the most bonuses make the MVP.
 *
 * Taps stay on the host until the reveal.
 */

export const TASK_COUNT = [8, 10, 12] as const;
export const AIM_MS = [20_000, 15_000, 12_000] as const;
export const READY_MS = 3_000;
export const REVEAL_MS = 6_000;
/** Bonus for the team of the most accurate player of a task. */
export const BONUS = 20;
const MAX_STROKE = 600;

export type Phase = 'aim' | 'reveal' | 'over';

export interface Shot {
  tap?: Pt;
  stroke?: Pt[];
  pts: number;
}

export interface Reveal {
  index: number;
  picks: Record<PlayerId, Shot>;
  /** Average tap per team (tap tasks only). */
  marks: (Pt | null)[];
  /** Team points for the task before the bonus. */
  teamPts: [number, number];
  /** Most accurate player(s) of the task; empty when nobody scored. */
  best: PlayerId[];
  gained: [number, number];
}

export interface GozSavasState {
  level: number;
  teams: PlayerId[][];
  gone: PlayerId[];
  seed: number;
  count: number;
  index: number;
  phase: Phase;
  /** Answers are accepted from here (host clock). */
  phaseStart: number;
  phaseEnd: number;
  /** Host only until the reveal; null in the public copy. */
  picks: Record<PlayerId, Shot> | null;
  answered: PlayerId[];
  score: [number, number];
  /** Bonuses won and individual points, per player. */
  bonus: Record<PlayerId, number>;
  total: Record<PlayerId, number>;
  /** The last reveal in full (taps and strokes). */
  last: Reveal | null;
  /** Points each team got per task. */
  history: [number, number][];
}

export type GozSavasAction = { t: 'tap'; i: number; p: Pt } | { t: 'draw'; i: number; s: Pt[] };

const lvlOf = (level: number) => Math.max(0, Math.min(2, Math.round(level) || 0));

/** The game's tasks (the same on every device). */
const taskCache = new Map<string, Task[]>();
export function taskList(s: Pick<GozSavasState, 'seed' | 'count'>): Task[] {
  const key = `${s.seed}:${s.count}`;
  let list = taskCache.get(key);
  if (!list) {
    list = tasks(s.seed, s.count);
    if (taskCache.size > 20) taskCache.clear();
    taskCache.set(key, list);
  }
  return list;
}
export const currentTask = (s: GozSavasState) => taskList(s)[Math.min(s.index, s.count - 1)];

export function initTeams(teams: PlayerId[][], rng: Rng, level = 1, now = 0): GozSavasState {
  const lvl = lvlOf(level);
  const all = teams.flat();
  return {
    level: lvl,
    teams: teams.map((t) => t.slice()),
    gone: [],
    seed: Math.floor(rng() * 0xffffffff) >>> 0,
    count: TASK_COUNT[lvl],
    index: 0,
    phase: 'aim',
    phaseStart: now + READY_MS,
    phaseEnd: now ? now + READY_MS + AIM_MS[lvl] : 0,
    picks: {},
    answered: [],
    score: [0, 0],
    bonus: Object.fromEntries(all.map((p) => [p, 0])),
    total: Object.fromEntries(all.map((p) => [p, 0])),
    last: null,
    history: [],
  };
}

export const init = (players: PlayerId[], rng: Rng, level = 1, now = 0) => initTeams(splitAlternate(players), rng, level, now);

export const active = (s: GozSavasState) => s.teams.flat().filter((p) => !s.gone.includes(p));
const live = (s: GozSavasState, t: number) => s.teams[t].filter((p) => !s.gone.includes(p));

const okPt = (p: unknown): p is Pt =>
  !!p && typeof p === 'object' && Number.isFinite((p as Pt).x) && Number.isFinite((p as Pt).y) && Math.abs((p as Pt).x) < 1e4 && Math.abs((p as Pt).y) < 1e4;
const clampPt = (p: Pt): Pt => ({ x: Math.round(Math.max(-5, Math.min(W + 5, p.x)) * 10) / 10, y: Math.round(Math.max(-5, Math.min(H + 5, p.y)) * 10) / 10 });

/** Scores a task from everyone's picks. Exported for tests. */
export function scoreTask(s: GozSavasState, picks: Record<PlayerId, Shot>): Reveal {
  const t = currentTask(s);
  const marks: (Pt | null)[] = [];
  const teamPts: [number, number] = [0, 0];
  for (let k = 0; k < 2; k++) {
    const ids = live(s, k);
    const mine = ids.filter((p) => picks[p]);
    if (!ids.length || !mine.length) {
      marks.push(null);
      continue;
    }
    if (isDraw(t.kind)) {
      marks.push(null);
      teamPts[k] = Math.round(mine.reduce((sum, p) => sum + picks[p].pts, 0) / ids.length);
    } else {
      const taps = mine.map((p) => picks[p].tap!).filter(Boolean);
      const mark = { x: taps.reduce((a, p) => a + p.x, 0) / taps.length, y: taps.reduce((a, p) => a + p.y, 0) / taps.length };
      marks.push(mark);
      // Missing members count as misses: the mark only earns their share.
      teamPts[k] = Math.round((points(t.kind, tapError(t, mark), s.level) * mine.length) / ids.length);
    }
  }
  const top = Math.max(0, ...Object.values(picks).map((p) => p.pts));
  const best = top > 0 ? active(s).filter((p) => picks[p]?.pts === top) : [];
  const gained: [number, number] = [teamPts[0], teamPts[1]];
  for (let k = 0; k < 2; k++) if (best.some((p) => teamOf(s.teams, p) === k)) gained[k] += BONUS;
  return { index: s.index, picks, marks, teamPts, best, gained };
}

function reveal(s: GozSavasState, now: number): GozSavasState {
  const picks: Record<PlayerId, Shot> = {};
  for (const p of active(s)) if (s.picks?.[p]) picks[p] = s.picks[p];
  const r = scoreTask(s, picks);
  const bonus = { ...s.bonus };
  for (const p of r.best) bonus[p] = (bonus[p] ?? 0) + 1;
  const total = { ...s.total };
  for (const [p, k] of Object.entries(picks)) total[p] = (total[p] ?? 0) + k.pts;
  return {
    ...s,
    score: [s.score[0] + r.gained[0], s.score[1] + r.gained[1]],
    bonus,
    total,
    last: r,
    history: [...s.history, r.gained],
    picks: {},
    answered: [],
    phase: 'reveal',
    phaseStart: now,
    phaseEnd: now + REVEAL_MS,
  };
}

function nextTask(s: GozSavasState, now: number): GozSavasState {
  if (s.index + 1 >= s.count) return { ...s, phase: 'over', phaseStart: 0, phaseEnd: 0 };
  return { ...s, index: s.index + 1, phase: 'aim', phaseStart: now, phaseEnd: now + AIM_MS[s.level], picks: {}, answered: [] };
}

/** Answers open when the flashed dot of a memory task has gone. */
export function opensAt(s: GozSavasState): number {
  return s.phaseStart + (currentTask(s).kind === 'flash' ? (FLASH_MS[s.level] ?? FLASH_MS[1]) : 0);
}

export function act(s: GozSavasState, by: PlayerId, a: GozSavasAction, now = 0): GozSavasState | null {
  if (s.phase !== 'aim' || s.picks === null || !active(s).includes(by) || !a || a.i !== s.index) return null;
  if (s.answered.includes(by) || now < opensAt(s)) return null;
  const t = currentTask(s);
  let pick: Shot;
  if (a.t === 'tap' && !isDraw(t.kind)) {
    if (!okPt(a.p)) return null;
    const p = clampPt(a.p);
    pick = { tap: p, pts: points(t.kind, tapError(t, p), s.level) };
  } else if (a.t === 'draw' && isDraw(t.kind)) {
    if (!Array.isArray(a.s) || a.s.length < 2 || a.s.length > MAX_STROKE || !a.s.every(okPt)) return null;
    const stroke = a.s.map(clampPt);
    pick = { stroke: thin(stroke, 60), pts: points(t.kind, drawError(t, stroke), s.level) };
  } else return null;
  const next = { ...s, picks: { ...s.picks, [by]: pick }, answered: [...s.answered, by] };
  return active(next).every((p) => next.answered.includes(p)) ? reveal(next, now) : next;
}

export function tick(s: GozSavasState, now: number): GozSavasState {
  if (s.phase === 'over') return s;
  // Restored by a new host: the phase clock starts again.
  if (!s.phaseEnd) return { ...s, phaseStart: now, phaseEnd: now + (s.phase === 'aim' ? AIM_MS[s.level] : REVEAL_MS) };
  if (now < s.phaseEnd) return s;
  return s.phase === 'aim' ? reveal(s, now) : nextTask(s, now);
}

export function drop(s: GozSavasState, id: PlayerId, now = 0): GozSavasState {
  if (s.gone.includes(id) || teamOf(s.teams, id) < 0) return s;
  const t: GozSavasState = { ...s, gone: [...s.gone, id], answered: s.answered.filter((p) => p !== id) };
  if (t.phase === 'over') return t;
  if (live(t, 0).length === 0 || live(t, 1).length === 0) return { ...t, phase: 'over', phaseStart: 0, phaseEnd: 0 };
  if (t.phase === 'aim' && t.picks && active(t).every((p) => t.answered.includes(p))) return reveal(t, now);
  return t;
}

/** Most bonuses, then most individual points. Null before anyone scored. */
export function mvp(s: GozSavasState): PlayerId | null {
  let best: PlayerId | null = null;
  for (const p of active(s)) {
    const k = (s.bonus[p] ?? 0) * 10_000 + (s.total[p] ?? 0);
    if (k > 0 && (best === null || k > (s.bonus[best] ?? 0) * 10_000 + (s.total[best] ?? 0))) best = p;
  }
  return best;
}

export function result(s: GozSavasState): GameResult | null {
  if (s.phase !== 'over') return null;
  const score: [number, number] = [...s.score];
  // A team that walked out entirely loses.
  if (live(s, 0).length === 0 && score[0] >= score[1]) score[0] = score[1] - 1;
  if (live(s, 1).length === 0 && score[1] >= score[0]) score[1] = score[0] - 1;
  const r = teamResult(s.teams, score, s.gone);
  const m = mvp(s);
  if (m) r.summary = `${r.summary} · 🏅 MVP: ${teamLabel(teamOf(s.teams, m))} takımdan ${s.bonus[m] ?? 0} keskin göz`;
  return r;
}

export function publicView(s: GozSavasState): GozSavasState {
  return { ...s, picks: null };
}

/** The new host lost this task's answers: everyone answers it again. */
export function restore(pub: GozSavasState): GozSavasState {
  if (pub.picks !== null) return pub;
  return { ...pub, picks: {}, answered: [], phaseEnd: 0 };
}

/** Highest score a team can reach in one task. */
export const TASK_TOP = TASK_MAX + BONUS;
