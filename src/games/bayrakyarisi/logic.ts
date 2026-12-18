import { shuffle, type Rng } from '../../core/rng';
import { splitAlternate, teamOf, teamResult } from '../../core/teams';
import type { GameResult, PlayerId } from '../../core/types';

/**
 * Takım Bayrak Yarışı: a relay of the site's score races. Each leg one runner
 * of each team plays the same short race (same puzzle seed) at the same time
 * while their teammates watch the live scores. The better score wins the leg;
 * the team with the most legs wins (ties: the closer total margin).
 */

/** Race games used for legs, with the leg length in seconds. */
export const LEG_GAMES: { id: string; sec: number }[] = [
  { id: 'hizhesap', sec: 30 },
  { id: 'hedef', sec: 30 },
  { id: 'renktuzagi', sec: 30 },
  { id: 'kule', sec: 35 },
  { id: 'yilan', sec: 35 },
  { id: 'hafizazinciri', sec: 40 },
  { id: 'refleks', sec: 40 },
];

export const LEGS = [3, 4, 5] as const;
/** Leg intro: who runs and which game (the last seconds are the countdown). */
export const INTRO_MS = 6_000;
/** Late scores are still taken this long after a leg ends. */
export const GRACE_MS = 2_500;
/** Results of a leg stay on screen. */
export const RESULT_MS = 4_000;

export type Phase = 'intro' | 'run' | 'result' | 'over';

export interface Leg {
  gameId: string;
  sec: number;
  seed: number;
  runners: [PlayerId, PlayerId];
  scores: [number, number];
  done: [boolean, boolean];
  /** 0/1, -1 for a draw, null while running. */
  winner: number | null;
}

export interface RelayState {
  level: number;
  teams: PlayerId[][];
  gone: PlayerId[];
  legs: Leg[];
  leg: number;
  phase: Phase;
  phaseEnd: number;
  /** Legs won per team. */
  won: [number, number];
  /** Sum of each leg's score share (tiebreak). */
  share: [number, number];
}

export type RelayAction = { t: 'score'; leg: number; score: number; done: boolean };

const live = (s: RelayState, t: number) => s.teams[t].filter((p) => !s.gone.includes(p));

function runnerOf(s: RelayState, t: number, i: number): PlayerId {
  const members = live(s, t);
  return members.length ? members[i % members.length] : s.teams[t][0];
}

export function initTeams(teams: PlayerId[][], rng: Rng, level = 1, now = 0): RelayState {
  const lvl = Math.max(0, Math.min(2, Math.round(level) || 0));
  const n = LEGS[lvl];
  let order = shuffle(rng, LEG_GAMES);
  while (order.length < n) order = [...order, ...shuffle(rng, LEG_GAMES)];
  const s: RelayState = {
    level: lvl,
    teams: teams.map((t) => t.slice()),
    gone: [],
    legs: [],
    leg: 0,
    phase: 'intro',
    phaseEnd: now ? now + INTRO_MS : 0,
    won: [0, 0],
    share: [0, 0],
  };
  s.legs = order.slice(0, n).map((g, i) => ({
    gameId: g.id,
    sec: g.sec,
    seed: Math.floor(rng() * 0xffffffff) >>> 0,
    runners: [runnerOf(s, 0, i), runnerOf(s, 1, i)],
    scores: [0, 0],
    done: [false, false],
    winner: null,
  }));
  return s;
}

export const init = (players: PlayerId[], rng: Rng, level = 1, now = 0) => initTeams(splitAlternate(players), rng, level, now);

export const current = (s: RelayState): Leg | undefined => s.legs[s.leg];

function setLeg(s: RelayState, leg: Leg): RelayState {
  return { ...s, legs: s.legs.map((l, i) => (i === s.leg ? leg : l)) };
}

/** Decides the current leg and shows its result. */
function closeLeg(s: RelayState, now: number): RelayState {
  const leg = current(s)!;
  const [a, b] = leg.scores;
  const winner: number = a === b ? -1 : a > b ? 0 : 1;
  const top = Math.max(a, b);
  const won: [number, number] = [...s.won];
  if (winner >= 0) won[winner] += 1;
  const share: [number, number] = top > 0 ? [s.share[0] + a / top, s.share[1] + b / top] : [...s.share];
  return { ...setLeg(s, { ...leg, winner }), won, share, phase: 'result', phaseEnd: now + RESULT_MS };
}

export function act(s: RelayState, by: PlayerId, a: RelayAction, now = 0): RelayState | null {
  if (s.phase !== 'run' || !a || a.t !== 'score' || a.leg !== s.leg) return null;
  const leg = current(s);
  const side = leg ? leg.runners.indexOf(by) : -1;
  if (!leg || side < 0 || leg.done[side]) return null;
  const score = Number.isFinite(a.score) ? Math.max(0, Math.min(100_000, Math.floor(a.score))) : 0;
  if (score === leg.scores[side] && !a.done) return null;
  const scores: [number, number] = [...leg.scores];
  const done: [boolean, boolean] = [...leg.done];
  scores[side] = score;
  done[side] = !!a.done;
  const next = setLeg(s, { ...leg, scores, done });
  return done[0] && done[1] ? closeLeg(next, now) : next;
}

/** Re-picks runners of legs not run yet (someone left). */
function reseat(s: RelayState): RelayState {
  return {
    ...s,
    legs: s.legs.map((l, i) => (i < s.leg || (i === s.leg && s.phase !== 'intro') ? l : { ...l, runners: [runnerOf(s, 0, i), runnerOf(s, 1, i)] as [PlayerId, PlayerId] })),
  };
}

export function tick(s: RelayState, now: number): RelayState {
  if (s.phase === 'over') return s;
  if (!s.phaseEnd) {
    // Restored by a new host: a leg in progress starts again.
    if (s.phase === 'run') {
      const leg = current(s)!;
      return { ...setLeg(s, { ...leg, scores: [0, 0], done: [false, false] }), phase: 'intro', phaseEnd: now + INTRO_MS };
    }
    return { ...s, phaseEnd: now + (s.phase === 'intro' ? INTRO_MS : RESULT_MS) };
  }
  if (now < s.phaseEnd) return s;
  if (s.phase === 'intro') return { ...s, phase: 'run', phaseEnd: now + current(s)!.sec * 1000 + GRACE_MS };
  if (s.phase === 'run') return closeLeg(s, now);
  // Result shown: next leg or the end.
  if (s.leg + 1 >= s.legs.length) return { ...s, phase: 'over', phaseEnd: 0 };
  return { ...s, leg: s.leg + 1, phase: 'intro', phaseEnd: now + INTRO_MS };
}

/** When the running part of the current leg ends (host clock). */
export function runEnd(s: RelayState): number {
  return s.phase === 'run' ? s.phaseEnd - GRACE_MS : 0;
}

export function drop(s: RelayState, id: PlayerId, now: number): RelayState {
  if (s.gone.includes(id) || teamOf(s.teams, id) < 0) return s;
  let t: RelayState = { ...s, gone: [...s.gone, id] };
  if (live(t, 0).length === 0 || live(t, 1).length === 0) return { ...t, phase: 'over', phaseEnd: 0 };
  t = reseat(t);
  // A runner left mid-leg: their score so far stands.
  const leg = current(t);
  if (t.phase === 'run' && leg) {
    const side = leg.runners.indexOf(id);
    if (side >= 0) {
      const done: [boolean, boolean] = [...leg.done];
      done[side] = true;
      t = setLeg(t, { ...leg, done });
      if (done[0] && done[1]) t = closeLeg(t, now);
    }
  }
  return t;
}

export function result(s: RelayState): GameResult | null {
  if (s.phase !== 'over') return null;
  const score: [number, number] = [...s.won];
  if (score[0] === score[1] && Math.abs(s.share[0] - s.share[1]) > 0.001) {
    // Same number of legs: the team that stayed closer overall wins by half a leg.
    score[s.share[0] > s.share[1] ? 0 : 1] += 0.5;
  }
  if (live(s, 0).length === 0 && score[0] >= score[1]) score[0] = score[1] - 1;
  if (live(s, 1).length === 0 && score[1] >= score[0]) score[1] = score[0] - 1;
  return teamResult(s.teams, score, s.gone, 'ayak');
}
