import { createRng, shuffle, type Rng } from '../../core/rng';
import { rankByScore } from '../../core/ranking';
import { cleanText } from '../../core/text';
import type { GameResult, PlayerId } from '../../core/types';
import { preferFresh, remember } from '../../core/recent';
import { CHARGES, EVIDENCE } from './cases';

/**
 * Mahkeme: each round one player stands trial for an absurd charge and another
 * is the prosecutor. They argue in the court log, then the jury (everyone
 * else) votes in secret. The two sides split the case's points
 * by the votes they won, and jurors who sided with the majority +1.
 */

export const MIN_PLAYERS = 3;
export const MAX_TEXT = 160;
export const MAX_LOG = 60;
export const VOTE_MS = 20_000;
export const VERDICT_MS = 8_000;
/**
 * Points a case is worth to the two sides together, split by the jury's votes.
 * A fixed pot keeps a trial before eight jurors worth as much as one before three.
 */
export const CASE_POINTS = 6;

export const LEVELS = [
  { trialMs: 100_000, maxRounds: 4 },
  { trialMs: 80_000, maxRounds: 6 },
  { trialMs: 60_000, maxRounds: 10 },
];

export type Vote = 'suclu' | 'sucsuz';
export type Phase = 'trial' | 'vote' | 'verdict' | 'over';
export type Side = 'savunma' | 'iddia' | 'juri' | 'info';

export interface Entry {
  n: number;
  by: PlayerId | null;
  side: Side;
  text: string;
}

export interface Verdict {
  guilty: number;
  innocent: number;
  outcome: 'suclu' | 'sucsuz' | 'asili';
  points: Record<PlayerId, number>;
  votes: Record<PlayerId, Vote>;
}

export interface MahkemeState {
  level: number;
  order: PlayerId[];
  gone: PlayerId[];
  rounds: number;
  turn: number;
  defendant: PlayerId;
  prosecutor: PlayerId;
  charge: string;
  evidence: string[];
  phase: Phase;
  phaseEnd: number;
  log: Entry[];
  logN: number;
  /** Sealed votes. Null in the public copy. */
  votes: Record<PlayerId, Vote> | null;
  voted: PlayerId[];
  scores: Record<PlayerId, number>;
  verdict: Verdict | null;
  seed: number;
}

export type MahkemeAction = { t: 'say'; text: string } | { t: 'vote'; v: Vote };

const levelOf = (l: number) => LEVELS[l] ?? LEVELS[1];
export const active = (s: MahkemeState) => s.order.filter((p) => !s.gone.includes(p));
export const jurors = (s: MahkemeState) => active(s).filter((p) => p !== s.defendant && p !== s.prosecutor);

function entry(s: MahkemeState, by: PlayerId | null, side: Side, text: string) {
  const n = s.logN + 1;
  return { logN: n, log: [...s.log, { n, by, side, text }].slice(-MAX_LOG) };
}

/**
 * Everyone prosecutes as often as the others: first the players who will not
 * stand trial (big rooms do not have a case for everyone), then around the table.
 */
export function prosecutorFor(s: MahkemeState, turn: number): PlayerId {
  const n = s.order.length;
  const shift = s.rounds % n || Math.floor(n / 2);
  for (let k = 0; k < n; k++) {
    const p = s.order[(turn + shift + k) % n];
    if (p !== s.order[turn % n] && !s.gone.includes(p)) return p;
  }
  return s.order[(turn + 1) % n];
}

function startCase(s: MahkemeState, turn: number, now: number): MahkemeState {
  if (turn >= s.rounds || active(s).length < 3) return { ...s, phase: 'over', phaseEnd: 0 };
  const defendant = s.order[turn % s.order.length];
  if (s.gone.includes(defendant)) return startCase(s, turn + 1, now);
  const rng = createRng((s.seed ^ Math.imul(turn + 1, 0x9e3779b1)) >>> 0);
  const prosecutor = prosecutorFor(s, turn);
  const charge = preferFresh('mahkeme', shuffle(rng, CHARGES), (c) => c)[0];
  remember('mahkeme', [charge]);
  const evidence = shuffle(rng, EVIDENCE).slice(0, 2);
  const base: MahkemeState = {
    ...s,
    turn,
    defendant,
    prosecutor,
    charge,
    evidence,
    phase: 'trial',
    phaseEnd: now ? now + levelOf(s.level).trialMs : 0,
    votes: {},
    voted: [],
    verdict: null,
    log: [],
  };
  return { ...base, ...entry(base, null, 'info', `Dava ${turn + 1}: ${charge}`) };
}

export function init(players: PlayerId[], rng: Rng, level: number, now = 0): MahkemeState {
  const lvl = Math.max(0, Math.min(2, level | 0));
  const order = shuffle(rng, players);
  const s: MahkemeState = {
    level: lvl,
    order,
    gone: [],
    rounds: Math.min(order.length, levelOf(lvl).maxRounds),
    turn: 0,
    defendant: order[0],
    prosecutor: order[1],
    charge: '',
    evidence: [],
    phase: 'trial',
    phaseEnd: 0,
    log: [],
    logN: 0,
    votes: {},
    voted: [],
    scores: Object.fromEntries(players.map((p) => [p, 0])),
    verdict: null,
    seed: Math.floor(rng() * 0xffffffff) >>> 0,
  };
  return startCase(s, 0, now);
}

/** Counts the votes. Exported for tests. */
export function judge(votes: Record<PlayerId, Vote>, defendant: PlayerId, prosecutor: PlayerId): Verdict {
  const ids = Object.keys(votes);
  const guilty = ids.filter((p) => votes[p] === 'suclu').length;
  const innocent = ids.length - guilty;
  const outcome = guilty > innocent ? 'suclu' : innocent > guilty ? 'sucsuz' : 'asili';
  const forDefence = ids.length ? Math.round((CASE_POINTS * innocent) / ids.length) : 0;
  const points: Record<PlayerId, number> = { [defendant]: forDefence, [prosecutor]: ids.length ? CASE_POINTS - forDefence : 0 };
  for (const p of ids) if (outcome !== 'asili' && votes[p] === outcome) points[p] = (points[p] ?? 0) + 1;
  return { guilty, innocent, outcome, points, votes };
}

function closeVote(s: MahkemeState, now: number): MahkemeState {
  const votes = Object.fromEntries(Object.entries(s.votes ?? {}).filter(([p]) => jurors(s).includes(p)));
  const verdict = judge(votes, s.defendant, s.prosecutor);
  const scores = { ...s.scores };
  for (const [p, n] of Object.entries(verdict.points)) scores[p] = (scores[p] ?? 0) + n;
  const text = verdict.outcome === 'suclu' ? 'SUÇLU! 🔨' : verdict.outcome === 'sucsuz' ? 'SUÇSUZ! 🕊️' : 'Jüri bölündü, karar çıkmadı.';
  return { ...s, scores, verdict, votes: {}, phase: 'verdict', phaseEnd: now + VERDICT_MS, ...entry(s, null, 'info', `Karar: ${text}`) };
}

export function act(s: MahkemeState, by: PlayerId, a: MahkemeAction, now = 0): MahkemeState | null {
  if (!a || !active(s).includes(by)) return null;
  if (a.t === 'say') {
    if (s.phase !== 'trial') return null;
    const text = cleanText(a.text, MAX_TEXT);
    if (!text) return null;
    const side: Side = by === s.defendant ? 'savunma' : by === s.prosecutor ? 'iddia' : 'juri';
    return { ...s, ...entry(s, by, side, text) };
  }
  if (a.t === 'vote') {
    if (s.phase !== 'vote' || s.votes === null || !jurors(s).includes(by)) return null;
    if (a.v !== 'suclu' && a.v !== 'sucsuz') return null;
    const votes = { ...s.votes, [by]: a.v };
    const voted = s.voted.includes(by) ? s.voted : [...s.voted, by];
    const next = { ...s, votes, voted };
    return jurors(s).every((p) => voted.includes(p)) ? closeVote(next, now) : next;
  }
  return null;
}

export function tick(s: MahkemeState, now: number): MahkemeState {
  if (s.phase === 'over') return s;
  if (s.phaseEnd === 0) {
    const len = s.phase === 'trial' ? levelOf(s.level).trialMs : s.phase === 'vote' ? VOTE_MS : VERDICT_MS;
    return { ...s, phaseEnd: now + len };
  }
  if (now < s.phaseEnd) return s;
  if (s.phase === 'trial') return { ...s, phase: 'vote', phaseEnd: now + VOTE_MS, votes: {}, voted: [], ...entry(s, null, 'info', 'Jüri oylamaya çekildi.') };
  if (s.phase === 'vote') return closeVote(s, now);
  return startCase(s, s.turn + 1, now);
}

export function drop(s: MahkemeState, id: PlayerId, now: number): MahkemeState {
  if (s.gone.includes(id) || !s.order.includes(id)) return s;
  const next: MahkemeState = { ...s, gone: [...s.gone, id], voted: s.voted.filter((p) => p !== id) };
  if (next.phase === 'over') return next;
  if (active(next).length < 3) return { ...next, phase: 'over', phaseEnd: 0 };
  if (id === s.defendant || id === s.prosecutor) {
    if (next.phase === 'verdict') return next;
    return startCase({ ...next, ...entry(next, id, 'info', 'mahkemeyi terk etti, dava düştü.') }, s.turn + 1, now);
  }
  if (next.phase === 'vote' && jurors(next).every((p) => next.voted.includes(p))) return closeVote(next, now);
  return next;
}

export function result(s: MahkemeState): GameResult | null {
  if (s.phase !== 'over') return null;
  return rankByScore(active(s), s.scores, s.gone);
}

export function publicView(s: MahkemeState): MahkemeState {
  return { ...s, votes: null };
}

export function restore(pub: MahkemeState): MahkemeState {
  if (pub.votes !== null) return pub;
  return { ...pub, votes: {}, voted: [] };
}
