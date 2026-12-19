import { shuffle, type Rng } from '../../core/rng';
import { splitAlternate, teamOf, teamResult } from '../../core/teams';
import { cleanText, editDistance, fold } from '../../core/text';
import type { GameResult, PlayerId } from '../../core/types';
import { preferFresh, remember } from '../../core/recent';
import { PROMPTS } from './prompts';

/**
 * Aynı Kafa: everyone gets the same prompt ("Kahvaltıda olmazsa olmaz?") and
 * secretly writes one answer. Teams score when their members wrote the same
 * thing: the whole team alike is 3 points, at least two alike is 1. At Efsane
 * a team also has to stay away from the other team's answer.
 *
 * Answers stay on the host until everyone wrote (or time ran out).
 */

export const ROUNDS = [5, 7, 9] as const;
export const WRITE_MS = [40_000, 30_000, 25_000] as const;
export const REVEAL_MS = 9_000;
export const MAX_LEN = 30;
export const FULL_POINTS = 3;
export const PART_POINTS = 1;

export type Phase = 'write' | 'reveal' | 'over';

export interface TeamReveal {
  /** Biggest group of matching answers in the team. */
  group: PlayerId[];
  points: number;
  /** Efsane: the team's answer matched the other team's, points burned. */
  clash: boolean;
}

export interface Reveal {
  prompt: string;
  answers: Record<PlayerId, string>;
  teams: TeamReveal[];
}

export interface AyniState {
  level: number;
  teams: PlayerId[][];
  gone: PlayerId[];
  rounds: number;
  round: number;
  prompts: string[];
  phase: Phase;
  phaseEnd: number;
  /** Host only until the reveal; null in the public copy. */
  answers: Record<PlayerId, string> | null;
  written: PlayerId[];
  score: [number, number];
  history: Reveal[];
}

export type AyniAction = { t: 'write'; text: string };

/** Same answer, forgiving a typo, Turkish letters or a suffix ("simit" = "simitler" = "smit"). */
export function same(a: string, b: string): boolean {
  const x = fold(a);
  const y = fold(b);
  if (!x || !y) return false;
  if (x === y) return true;
  const [s, l] = x.length <= y.length ? [x, y] : [y, x];
  if (s.length >= 4 && l.startsWith(s)) return true;
  return s.length >= 4 && editDistance(x, y) <= 1;
}

/** Biggest group of players whose answers match each other. */
export function biggestGroup(ids: PlayerId[], answers: Record<PlayerId, string>): PlayerId[] {
  let best: PlayerId[] = [];
  for (const p of ids) {
    if (!answers[p]) continue;
    const g = ids.filter((q) => answers[q] && same(answers[p], answers[q]));
    if (g.length > best.length) best = g;
  }
  return best;
}

/** Prompts for one game, the ones this device has not shown lately first. */
function freshPrompts(rng: Rng, n: number): string[] {
  const out = preferFresh('aynikafa', shuffle(rng, PROMPTS), (p) => p).slice(0, n);
  remember('aynikafa', out);
  return out;
}

export function initTeams(teams: PlayerId[][], rng: Rng, level = 1, now = 0): AyniState {
  const lvl = Math.max(0, Math.min(2, Math.round(level) || 0));
  return {
    level: lvl,
    teams: teams.map((t) => t.slice()),
    gone: [],
    rounds: ROUNDS[lvl],
    round: 1,
    prompts: freshPrompts(rng, ROUNDS[lvl]),
    phase: 'write',
    phaseEnd: now ? now + WRITE_MS[lvl] : 0,
    answers: {},
    written: [],
    score: [0, 0],
    history: [],
  };
}

export const init = (players: PlayerId[], rng: Rng, level = 1, now = 0) => initTeams(splitAlternate(players), rng, level, now);

export const active = (s: AyniState) => s.teams.flat().filter((p) => !s.gone.includes(p));
const live = (s: AyniState, t: number) => s.teams[t].filter((p) => !s.gone.includes(p));

/** Scores the round. Exported for tests. */
export function scoreRound(s: AyniState, answers: Record<PlayerId, string>): TeamReveal[] {
  const out = s.teams.map((_, t) => {
    const ids = live(s, t);
    const group = biggestGroup(ids, answers);
    const points = ids.length >= 2 && group.length === ids.length ? FULL_POINTS : group.length >= 2 ? PART_POINTS : 0;
    return { group: group.length >= 2 ? group : [], points, clash: false };
  });
  if (s.level === 2 && out[0].group.length && out[1].group.length && same(answers[out[0].group[0]], answers[out[1].group[0]])) {
    for (const r of out) {
      r.clash = true;
      r.points = 0;
    }
  }
  return out;
}

function reveal(s: AyniState, now: number): AyniState {
  const answers: Record<PlayerId, string> = {};
  for (const p of active(s)) if (s.answers?.[p]) answers[p] = s.answers[p];
  const teams = scoreRound(s, answers);
  const score: [number, number] = [s.score[0] + teams[0].points, s.score[1] + teams[1].points];
  const last = s.round >= s.rounds;
  return {
    ...s,
    score,
    history: [...s.history, { prompt: s.prompts[s.round - 1], answers, teams }],
    answers: {},
    written: [],
    phase: last ? 'over' : 'reveal',
    phaseEnd: last ? 0 : now + REVEAL_MS,
  };
}

export function act(s: AyniState, by: PlayerId, a: AyniAction, now = 0): AyniState | null {
  if (s.phase !== 'write' || s.answers === null || !active(s).includes(by) || !a || a.t !== 'write') return null;
  const text = cleanText(String(a.text ?? ''), MAX_LEN);
  if (!fold(text) || s.answers[by] === text) return null;
  const written = s.written.includes(by) ? s.written : [...s.written, by];
  const next = { ...s, answers: { ...s.answers, [by]: text }, written };
  return active(s).every((p) => written.includes(p)) ? reveal(next, now) : next;
}

export function tick(s: AyniState, now: number): AyniState {
  if (s.phase === 'over') return s;
  if (!s.phaseEnd) return { ...s, phaseEnd: now + (s.phase === 'write' ? WRITE_MS[s.level] : REVEAL_MS) };
  if (now < s.phaseEnd) return s;
  if (s.phase === 'write') return reveal(s, now);
  return { ...s, phase: 'write', round: s.round + 1, phaseEnd: now + WRITE_MS[s.level], answers: {}, written: [] };
}

export function drop(s: AyniState, id: PlayerId, now: number): AyniState {
  if (s.gone.includes(id) || teamOf(s.teams, id) < 0) return s;
  const t: AyniState = { ...s, gone: [...s.gone, id], written: s.written.filter((p) => p !== id) };
  if (t.phase === 'over') return t;
  if (live(t, 0).length === 0 || live(t, 1).length === 0) return { ...t, phase: 'over', phaseEnd: 0 };
  if (t.phase === 'write' && t.answers && active(t).every((p) => t.written.includes(p))) return reveal(t, now);
  return t;
}

export function result(s: AyniState): GameResult | null {
  if (s.phase !== 'over') return null;
  const score: [number, number] = [...s.score];
  // A team that walked out entirely loses.
  if (live(s, 0).length === 0 && score[0] >= score[1]) score[0] = score[1] - 1;
  if (live(s, 1).length === 0 && score[1] >= score[0]) score[1] = score[0] - 1;
  return teamResult(s.teams, score, s.gone);
}

export function publicView(s: AyniState): AyniState {
  return { ...s, answers: null };
}

/** The new host lost the answers: everyone writes this round again. */
export function restore(pub: AyniState): AyniState {
  if (pub.answers !== null) return pub;
  return { ...pub, answers: {}, written: [], phaseEnd: 0 };
}
