import { shuffle, type Rng } from '../../core/rng';
import { rankByScore } from '../../core/ranking';
import type { GameResult, PlayerId } from '../../core/types';

/**
 * Seçim Gecesi: every round each candidate secretly spreads a campaign budget
 * over the cities. Each city goes to whoever spent the most there and pays its
 * vote value. A city you hold wins ties next round (incumbent advantage).
 */

export const MIN_PLAYERS = 2;
export const BUDGET = 12;
export const PICK_MS = 45_000;
export const REVEAL_MS = 9_000;

export const CITY_NAMES = ['Dereköy', 'Tepeli', 'Kumsal', 'Çamlık', 'Değirmen', 'Liman', 'Bağlar', 'Kaleiçi', 'Yaylacık', 'Ovacık'];

/** Per level: cities, rounds, whether unspent money carries over. */
export const LEVELS = [
  { cities: 5, rounds: 3, carry: false },
  { cities: 7, rounds: 3, carry: false },
  { cities: 9, rounds: 4, carry: true },
];

export interface City {
  name: string;
  votes: number;
}

export interface Reveal {
  round: number;
  spend: Record<PlayerId, number[]>;
  /** Winner per city, null when tied without an incumbent or nobody spent. */
  winners: (PlayerId | null)[];
  points: Record<PlayerId, number>;
}

export type Phase = 'pick' | 'reveal' | 'over';

export interface SecimState {
  level: number;
  players: PlayerId[];
  gone: PlayerId[];
  cities: City[];
  rounds: number;
  round: number;
  phase: Phase;
  phaseEnd: number;
  /** Money each player has this round (carries over at Efsane). */
  budget: Record<PlayerId, number>;
  /** Who holds each city (from the last round it was won). */
  holder: (PlayerId | null)[];
  /** Sealed spending. Null in the public copy. */
  plans: Record<PlayerId, number[]> | null;
  ready: PlayerId[];
  scores: Record<PlayerId, number>;
  history: Reveal[];
}

export type SecimAction = { spend: number[] };

const levelOf = (l: number) => LEVELS[l] ?? LEVELS[1];

export function init(players: PlayerId[], rng: Rng, level: number, now = 0): SecimState {
  const lvl = Math.max(0, Math.min(2, level | 0));
  const L = levelOf(lvl);
  const names = shuffle(rng, CITY_NAMES).slice(0, L.cities);
  const cities = names.map((name) => ({ name, votes: 2 + Math.floor(rng() * 7) }));
  return {
    level: lvl,
    players: players.slice(),
    gone: [],
    cities,
    rounds: L.rounds,
    round: 1,
    phase: 'pick',
    phaseEnd: now ? now + PICK_MS : 0,
    budget: Object.fromEntries(players.map((p) => [p, BUDGET])),
    holder: cities.map(() => null),
    plans: {},
    ready: [],
    scores: Object.fromEntries(players.map((p) => [p, 0])),
    history: [],
  };
}

export const active = (s: SecimState) => s.players.filter((p) => !s.gone.includes(p));

/** Decides every city. Exported for tests. */
export function decide(cities: City[], spend: Record<PlayerId, number[]>, holder: (PlayerId | null)[]) {
  const ids = Object.keys(spend);
  const points: Record<PlayerId, number> = Object.fromEntries(ids.map((p) => [p, 0]));
  const winners = cities.map((c, i) => {
    let best = 0;
    let top: PlayerId[] = [];
    for (const p of ids) {
      const v = spend[p][i] ?? 0;
      if (v > best) {
        best = v;
        top = [p];
      } else if (v === best && v > 0) top.push(p);
    }
    let w: PlayerId | null = null;
    if (top.length === 1) w = top[0];
    else if (top.length > 1 && holder[i] && top.includes(holder[i]!)) w = holder[i];
    if (w) points[w] += c.votes;
    return w;
  });
  return { winners, points };
}

function reveal(s: SecimState, now: number): SecimState {
  const spend: Record<PlayerId, number[]> = {};
  for (const p of active(s)) spend[p] = s.plans?.[p] ?? s.cities.map(() => 0);
  const { winners, points } = decide(s.cities, spend, s.holder);
  const scores = { ...s.scores };
  for (const [p, n] of Object.entries(points)) scores[p] += n;
  const holder = s.holder.map((h, i) => winners[i] ?? h);
  const carry = levelOf(s.level).carry;
  const budget = Object.fromEntries(
    s.players.map((p) => [p, BUDGET + (carry ? s.budget[p] - (spend[p]?.reduce((a, b) => a + b, 0) ?? 0) : 0)]),
  );
  const last = s.round >= s.rounds;
  return {
    ...s,
    scores,
    holder,
    budget,
    history: [...s.history, { round: s.round, spend, winners, points }],
    plans: {},
    ready: [],
    phase: last ? 'over' : 'reveal',
    phaseEnd: last ? 0 : now + REVEAL_MS,
  };
}

export function act(s: SecimState, by: PlayerId, a: SecimAction, now = 0): SecimState | null {
  if (s.phase !== 'pick' || s.plans === null || !active(s).includes(by)) return null;
  const spend = a?.spend;
  if (!Array.isArray(spend) || spend.length !== s.cities.length) return null;
  if (!spend.every((v) => Number.isInteger(v) && v >= 0)) return null;
  if (spend.reduce((x, y) => x + y, 0) > s.budget[by]) return null;
  const plans = { ...s.plans, [by]: spend.slice() };
  const ready = s.ready.includes(by) ? s.ready : [...s.ready, by];
  const next = { ...s, plans, ready };
  return active(s).every((p) => ready.includes(p)) ? reveal(next, now) : next;
}

export function tick(s: SecimState, now: number): SecimState {
  if (s.phase === 'over') return s;
  if (s.phaseEnd === 0) return { ...s, phaseEnd: now + (s.phase === 'pick' ? PICK_MS : REVEAL_MS) };
  if (now < s.phaseEnd) return s;
  if (s.phase === 'pick') return reveal(s, now);
  return { ...s, phase: 'pick', round: s.round + 1, phaseEnd: now + PICK_MS, plans: {}, ready: [] };
}

export function drop(s: SecimState, id: PlayerId, now: number): SecimState {
  if (s.gone.includes(id) || !s.players.includes(id)) return s;
  const next: SecimState = { ...s, gone: [...s.gone, id], ready: s.ready.filter((p) => p !== id), holder: s.holder.map((h) => (h === id ? null : h)) };
  if (next.phase === 'over') return next;
  if (active(next).length < 2) return { ...next, phase: 'over', phaseEnd: 0 };
  if (next.phase === 'pick' && next.plans && active(next).every((p) => next.ready.includes(p))) return reveal(next, now);
  return next;
}

export function result(s: SecimState): GameResult | null {
  if (s.phase !== 'over') return null;
  return rankByScore(active(s), s.scores, s.gone);
}

export function publicView(s: SecimState): SecimState {
  return { ...s, plans: null };
}

export function restore(pub: SecimState): SecimState {
  if (pub.plans !== null) return pub;
  return { ...pub, plans: {}, ready: [] };
}
