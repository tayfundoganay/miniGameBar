import { createRng, secretSeed, shuffle, type Rng } from '../../core/rng';
import { rankByScore } from '../../core/ranking';
import { cleanText } from '../../core/text';
import type { GameResult, PlayerId } from '../../core/types';
import { preferFresh, remember } from '../../core/recent';
import { THEMES, type Theme } from './themes';

/**
 * Termometre (team game): everyone gets a secret number 1-100 and the round's
 * scale (e.g. Korku). Each player writes something that is as scary as their
 * number, then the team puts the clues in order from low to high without
 * saying numbers. Every correctly ordered neighbour pair scores for everyone.
 */

export const MIN_PLAYERS = 3;
export const MAX_CLUE = 40;
export const REVEAL_MS = 10_000;
export const EXACT_BONUS = 1;

export const LEVELS = [
  { rounds: 2, playMs: 150_000, words: 0 },
  { rounds: 3, playMs: 120_000, words: 0 },
  { rounds: 3, playMs: 100_000, words: 3 },
];

export type Phase = 'play' | 'reveal' | 'over';

export interface Reveal {
  round: number;
  theme: Theme;
  order: PlayerId[];
  numbers: Record<PlayerId, number>;
  clues: Record<PlayerId, string>;
  /** Correctly ordered neighbour pairs. */
  pairs: number;
  points: Record<PlayerId, number>;
}

export interface TermoState {
  level: number;
  players: PlayerId[];
  gone: PlayerId[];
  rounds: number;
  round: number;
  themes: Theme[];
  phase: Phase;
  phaseEnd: number;
  /** Host-only secret numbers. Null in the public copy. */
  numbers: Record<PlayerId, number> | null;
  /** Seed for dealing numbers (host only, 0 in the public copy). */
  seed: number;
  clues: Record<PlayerId, string>;
  /** The team's line, low to high. */
  order: PlayerId[];
  /** Players happy with the current order. */
  locked: PlayerId[];
  scores: Record<PlayerId, number>;
  history: Reveal[];
}

export type TermoAction = { t: 'clue'; text: string } | { t: 'move'; id: PlayerId; to: number } | { t: 'lock'; on: boolean };

const levelOf = (l: number) => LEVELS[l] ?? LEVELS[1];
export const active = (s: TermoState) => s.players.filter((p) => !s.gone.includes(p));

/** Distinct numbers 1-100 for the players. */
export function deal(players: PlayerId[], seed: number): Record<PlayerId, number> {
  const rng = createRng(seed);
  const pool = shuffle(rng, Array.from({ length: 100 }, (_, i) => i + 1));
  return Object.fromEntries(players.map((p, i) => [p, pool[i]]));
}

/** Scales for one game, the ones this device has not shown lately first. */
function freshThemes(rng: Rng, n: number): Theme[] {
  const out = preferFresh('termometre', shuffle(rng, THEMES), (t) => t.name).slice(0, n);
  remember('termometre', out.map((t) => t.name));
  return out;
}

export function init(players: PlayerId[], rng: Rng, level: number, now = 0): TermoState {
  const lvl = Math.max(0, Math.min(2, level | 0));
  const L = levelOf(lvl);
  const seed = secretSeed();
  return {
    level: lvl,
    players: players.slice(),
    gone: [],
    rounds: L.rounds,
    round: 1,
    themes: freshThemes(rng, L.rounds),
    phase: 'play',
    phaseEnd: now ? now + L.playMs : 0,
    numbers: deal(players, seed),
    seed,
    clues: {},
    order: shuffle(rng, players),
    locked: [],
    scores: Object.fromEntries(players.map((p) => [p, 0])),
    history: [],
  };
}

/** Scores a finished line. Exported for tests. */
export function score(order: PlayerId[], numbers: Record<PlayerId, number>) {
  let pairs = 0;
  for (let i = 0; i + 1 < order.length; i++) if (numbers[order[i]] < numbers[order[i + 1]]) pairs++;
  const sorted = order.slice().sort((a, b) => numbers[a] - numbers[b]);
  const points: Record<PlayerId, number> = {};
  order.forEach((p, i) => (points[p] = pairs + (sorted[i] === p ? EXACT_BONUS : 0)));
  return { pairs, points };
}

function reveal(s: TermoState, now: number): TermoState {
  const order = s.order.filter((p) => active(s).includes(p));
  const numbers = Object.fromEntries(order.map((p) => [p, s.numbers?.[p] ?? 0]));
  const { pairs, points } = score(order, numbers);
  const scores = { ...s.scores };
  for (const [p, n] of Object.entries(points)) scores[p] += n;
  const last = s.round >= s.rounds;
  return {
    ...s,
    scores,
    history: [...s.history, { round: s.round, theme: s.themes[s.round - 1], order, numbers, clues: { ...s.clues }, pairs, points }],
    phase: last ? 'over' : 'reveal',
    phaseEnd: last ? 0 : now + REVEAL_MS,
  };
}

function nextRound(s: TermoState, now: number): TermoState {
  const seed = (s.seed * 31 + s.round + 7) >>> 0 || secretSeed();
  const rng = createRng(seed ^ 0x51);
  return {
    ...s,
    round: s.round + 1,
    phase: 'play',
    phaseEnd: now + levelOf(s.level).playMs,
    seed,
    numbers: deal(active(s), seed),
    clues: {},
    order: shuffle(rng, active(s)),
    locked: [],
  };
}

/** Clue rules: up to MAX_CLUE characters, at Efsane at most three words, no digits. */
export function cleanClue(text: unknown, level: number): string {
  let t = cleanText(text, MAX_CLUE).replace(/[0-9]/g, '');
  const words = levelOf(level).words;
  if (words) t = t.split(' ').slice(0, words).join(' ');
  return t.trim();
}

export function act(s: TermoState, by: PlayerId, a: TermoAction, now = 0): TermoState | null {
  if (s.phase !== 'play' || !active(s).includes(by) || !a) return null;
  if (a.t === 'clue') {
    const text = cleanClue(a.text, s.level);
    if (!text || s.clues[by] === text) return null;
    return { ...s, clues: { ...s.clues, [by]: text }, locked: [] };
  }
  if (a.t === 'move') {
    const from = s.order.indexOf(a.id);
    const to = a.to;
    if (from < 0 || !Number.isInteger(to) || to < 0 || to >= s.order.length || to === from) return null;
    const order = s.order.slice();
    order.splice(from, 1);
    order.splice(to, 0, a.id);
    return { ...s, order, locked: [] };
  }
  if (a.t === 'lock') {
    const on = !!a.on;
    if (on === s.locked.includes(by)) return null;
    if (on && !s.clues[by]) return null;
    const locked = on ? [...s.locked, by] : s.locked.filter((p) => p !== by);
    const next = { ...s, locked };
    return active(s).every((p) => locked.includes(p)) ? reveal(next, now) : next;
  }
  return null;
}

export function tick(s: TermoState, now: number): TermoState {
  if (s.phase === 'over') return s;
  if (s.phaseEnd === 0) return { ...s, phaseEnd: now + (s.phase === 'play' ? levelOf(s.level).playMs : REVEAL_MS) };
  if (now < s.phaseEnd) return s;
  return s.phase === 'play' ? reveal(s, now) : nextRound(s, now);
}

export function drop(s: TermoState, id: PlayerId, now: number): TermoState {
  if (s.gone.includes(id) || !s.players.includes(id)) return s;
  const next: TermoState = { ...s, gone: [...s.gone, id], order: s.order.filter((p) => p !== id), locked: s.locked.filter((p) => p !== id) };
  if (next.phase === 'over') return next;
  if (active(next).length < 2) return { ...next, phase: 'over', phaseEnd: 0 };
  if (next.phase === 'play' && active(next).every((p) => next.locked.includes(p))) return reveal(next, now);
  return next;
}

export function result(s: TermoState): GameResult | null {
  if (s.phase !== 'over') return null;
  const best = s.history.reduce((m, h) => Math.max(m, h.pairs), 0);
  const right = s.history.reduce((n, h) => n + h.pairs, 0);
  const all = s.history.reduce((n, h) => n + Math.max(0, h.order.length - 1), 0);
  return { ...rankByScore(active(s), s.scores, s.gone, `Takım ${all} komşunun ${right} tanesini doğru dizdi. En iyi sıralama: ${best} doğru komşu`), coop: all ? right / all : 0 };
}

export function publicView(s: TermoState): TermoState {
  return { ...s, numbers: null, seed: 0 };
}

export function privateView(s: TermoState, id: PlayerId): { number: number } | null {
  if (s.phase !== 'play' || !s.numbers || s.numbers[id] === undefined) return null;
  return { number: s.numbers[id] };
}

/** The numbers left with the old host: deal new ones and write clues again. */
export function restore(pub: TermoState): TermoState {
  if (pub.numbers !== null) return pub;
  const seed = secretSeed();
  return { ...pub, seed, numbers: deal(active(pub), seed), clues: pub.phase === 'play' ? {} : pub.clues, locked: [] };
}
