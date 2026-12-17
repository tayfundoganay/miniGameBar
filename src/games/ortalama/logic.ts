import { shuffle, type Rng } from '../../core/rng';
import type { GameResult, PlayerId } from '../../core/types';

/**
 * Ortalama Avı: every round each player secretly picks a whole number 0-100.
 * The target is the average of all picks times the round's multiplier (e.g.
 * 2/3). Whoever is closest to the target scores. You are not guessing a
 * number, you are guessing how far ahead your friends think.
 */

export const MIN_PLAYERS = 3;
export const MAX_PICK = 100;
export const ROUNDS = [5, 7, 9];
export const PICK_MS = 30_000;
export const REVEAL_MS = 8_000;
export const FIRST_POINTS = 3;
export const SECOND_POINTS = 1;
export const EXACT_BONUS = 2;

export interface Factor {
  num: number;
  den: number;
}

export const FACTORS: Factor[] = [
  { num: 2, den: 3 },
  { num: 1, den: 2 },
  { num: 3, den: 4 },
  { num: 4, den: 5 },
  { num: 5, den: 4 },
];

export const factorLabel = (f: Factor) => (f.den === 1 ? `${f.num}` : `${f.num}/${f.den}`);

export interface Reveal {
  round: number;
  factor: Factor;
  picks: Record<PlayerId, number>;
  average: number;
  target: number;
  /** Players whose pick was cancelled because someone else picked the same number (Efsane). */
  clashed: PlayerId[];
  points: Record<PlayerId, number>;
}

export type Phase = 'pick' | 'reveal' | 'over';

export interface OrtalamaState {
  level: number;
  players: PlayerId[];
  gone: PlayerId[];
  rounds: number;
  /** 1-based. */
  round: number;
  factors: Factor[];
  phase: Phase;
  phaseEnd: number;
  /** Sealed picks of the current round. Null in the public copy. */
  picks: Record<PlayerId, number> | null;
  /** Who has picked this round (public). */
  picked: PlayerId[];
  scores: Record<PlayerId, number>;
  history: Reveal[];
}

export type OrtalamaAction = { pick: number };

export function init(players: PlayerId[], rng: Rng, level: number, now = 0): OrtalamaState {
  const lvl = Math.max(0, Math.min(2, level | 0));
  const rounds = ROUNDS[lvl];
  // Çaylak always plays 2/3. Usta and Efsane start with 2/3 then mix the others in.
  const factors: Factor[] = [FACTORS[0]];
  while (factors.length < rounds) {
    factors.push(...(lvl === 0 ? [FACTORS[0]] : shuffle(rng, FACTORS)));
  }
  return {
    level: lvl,
    players: players.slice(),
    gone: [],
    rounds,
    round: 1,
    factors: factors.slice(0, rounds),
    phase: 'pick',
    phaseEnd: now ? now + PICK_MS : 0,
    picks: {},
    picked: [],
    scores: Object.fromEntries(players.map((p) => [p, 0])),
    history: [],
  };
}

export const active = (s: OrtalamaState) => s.players.filter((p) => !s.gone.includes(p));
export const factorOf = (s: OrtalamaState) => s.factors[Math.min(s.round, s.rounds) - 1];

const round1 = (x: number) => Math.round(x * 10) / 10;

/** Scores a round. Exported for tests. */
export function score(picks: Record<PlayerId, number>, factor: Factor, exactRule: boolean) {
  const ids = Object.keys(picks);
  const values = ids.map((p) => picks[p]);
  const average = values.length ? values.reduce((a, b) => a + b, 0) / values.length : 0;
  const target = Math.min(MAX_PICK, (average * factor.num) / factor.den);
  const count = new Map<number, number>();
  for (const v of values) count.set(v, (count.get(v) ?? 0) + 1);
  const clashed = exactRule ? ids.filter((p) => (count.get(picks[p]) ?? 0) > 1) : [];
  const valid = ids.filter((p) => !clashed.includes(p));
  const dist = (p: PlayerId) => Math.abs(picks[p] - target);
  const distances = [...new Set(valid.map(dist))].sort((a, b) => a - b);
  const points: Record<PlayerId, number> = Object.fromEntries(ids.map((p) => [p, 0]));
  for (const p of valid) {
    const d = dist(p);
    if (d === distances[0]) points[p] = FIRST_POINTS + (Math.round(target) === picks[p] ? EXACT_BONUS : 0);
    else if (valid.length > 2 && d === distances[1]) points[p] = SECOND_POINTS;
  }
  return { average: round1(average), target: round1(target), clashed, points };
}

function reveal(s: OrtalamaState, now: number): OrtalamaState {
  const picks = Object.fromEntries(Object.entries(s.picks ?? {}).filter(([p]) => active(s).includes(p)));
  const factor = factorOf(s);
  const r = score(picks, factor, s.level === 2);
  const scores = { ...s.scores };
  for (const [p, n] of Object.entries(r.points)) scores[p] += n;
  const last = s.round >= s.rounds;
  return {
    ...s,
    scores,
    history: [...s.history, { round: s.round, factor, picks, ...r }],
    picks: {},
    picked: [],
    phase: last ? 'over' : 'reveal',
    phaseEnd: last ? 0 : now + REVEAL_MS,
  };
}

export function act(s: OrtalamaState, by: PlayerId, a: OrtalamaAction, now = 0): OrtalamaState | null {
  if (s.phase !== 'pick' || s.picks === null || !active(s).includes(by)) return null;
  const n = a?.pick;
  if (!Number.isInteger(n) || n < 0 || n > MAX_PICK) return null;
  if (s.picks[by] === n) return null;
  const picks = { ...s.picks, [by]: n };
  const picked = s.picked.includes(by) ? s.picked : [...s.picked, by];
  const next = { ...s, picks, picked };
  return active(s).every((p) => picked.includes(p)) ? reveal(next, now) : next;
}

export function tick(s: OrtalamaState, now: number): OrtalamaState {
  if (s.phase === 'over') return s;
  if (s.phaseEnd === 0) return { ...s, phaseEnd: now + (s.phase === 'pick' ? PICK_MS : REVEAL_MS) };
  if (now < s.phaseEnd) return s;
  if (s.phase === 'pick') {
    // Nobody picked (everyone away): skip the round without points.
    return reveal(s, now);
  }
  return { ...s, phase: 'pick', round: s.round + 1, phaseEnd: now + PICK_MS, picks: {}, picked: [] };
}

export function drop(s: OrtalamaState, id: PlayerId, now: number): OrtalamaState {
  if (s.gone.includes(id) || !s.players.includes(id)) return s;
  const next: OrtalamaState = { ...s, gone: [...s.gone, id], picked: s.picked.filter((p) => p !== id) };
  if (next.phase === 'over') return next;
  if (active(next).length < 2) return { ...next, phase: 'over', phaseEnd: 0 };
  if (next.phase === 'pick' && next.picks && active(next).every((p) => next.picked.includes(p))) return reveal(next, now);
  return next;
}

export function result(s: OrtalamaState): GameResult | null {
  if (s.phase !== 'over') return null;
  const stayed = active(s).sort((a, b) => s.scores[b] - s.scores[a]);
  const ranking: PlayerId[][] = [];
  for (const id of stayed) {
    const last = ranking[ranking.length - 1];
    if (last && s.scores[last[0]] === s.scores[id]) last.push(id);
    else ranking.push([id]);
  }
  if (s.gone.length) ranking.push(s.gone.slice());
  const top = stayed[0] ? s.scores[stayed[0]] : 0;
  return { ranking, scores: Object.fromEntries(stayed.map((p) => [p, s.scores[p]])), summary: ranking[0]?.length > 1 ? `${top} puanla berabere` : `Kazanan ${top} puan topladı` };
}

export function publicView(s: OrtalamaState): OrtalamaState {
  return { ...s, picks: null };
}

/** The sealed picks left with the old host: everyone picks again this round. */
export function restore(pub: OrtalamaState): OrtalamaState {
  if (pub.picks !== null) return pub;
  return { ...pub, picks: {}, picked: [] };
}
