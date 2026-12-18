import type { Rng } from '../../core/rng';
import { rankByScore } from '../../core/ranking';
import type { GameResult, PlayerId } from '../../core/types';

/**
 * Ortak Göl: everyone fishes the same lake. Each round you secretly choose how
 * many fish to catch. What is left grows back, but if the total catch is more
 * than the lake holds, the lake dies, the game ends and everyone's catch is
 * halved. Greed wins rounds, restraint wins games.
 */

export const MIN_PLAYERS = 3;
export const MAX_CATCH = 8;
export const PICK_MS = 30_000;
export const REVEAL_MS = 7_000;

/** Per level: rounds, regrowth factor, whether single catches are shown. */
export const LEVELS = [
  { rounds: 7, growth: 1.6, reveal: true },
  { rounds: 9, growth: 1.5, reveal: true },
  { rounds: 10, growth: 1.4, reveal: false },
];

export type Phase = 'pick' | 'reveal' | 'over';

export interface Reveal {
  round: number;
  before: number;
  /** Individual catches (empty when the level keeps them secret). */
  catches: Record<PlayerId, number>;
  total: number;
  /** Fish everyone actually got (less than asked when the lake ran dry). */
  got: Record<PlayerId, number>;
  after: number;
  collapsed: boolean;
}

export interface GolState {
  level: number;
  players: PlayerId[];
  gone: PlayerId[];
  rounds: number;
  round: number;
  fish: number;
  cap: number;
  phase: Phase;
  phaseEnd: number;
  /** Sealed catches. Null in the public copy. */
  picks: Record<PlayerId, number> | null;
  picked: PlayerId[];
  scores: Record<PlayerId, number>;
  history: Reveal[];
  collapsed: boolean;
}

export type GolAction = { catch: number };

const levelOf = (l: number) => LEVELS[l] ?? LEVELS[1];

export function init(players: PlayerId[], _rng: Rng, level: number, now = 0): GolState {
  const lvl = Math.max(0, Math.min(2, level | 0));
  const n = players.length;
  return {
    level: lvl,
    players: players.slice(),
    gone: [],
    rounds: levelOf(lvl).rounds,
    round: 1,
    fish: 10 * n,
    cap: 12 * n,
    phase: 'pick',
    phaseEnd: now ? now + PICK_MS : 0,
    picks: {},
    picked: [],
    scores: Object.fromEntries(players.map((p) => [p, 0])),
    history: [],
    collapsed: false,
  };
}

export const active = (s: GolState) => s.players.filter((p) => !s.gone.includes(p));

/** Fish left after a catch grows back by the level's factor, up to the lake's size. */
export function regrow(left: number, growth: number, cap: number): number {
  return Math.min(cap, Math.round(left * growth));
}

/** Resolves one round's catches. Exported for tests. */
export function settle(fish: number, catches: Record<PlayerId, number>, growth: number, cap: number) {
  const ids = Object.keys(catches);
  const total = ids.reduce((s, p) => s + catches[p], 0);
  const got: Record<PlayerId, number> = {};
  if (total <= fish) {
    for (const p of ids) got[p] = catches[p];
    const left = fish - total;
    // An empty lake never recovers.
    return { total, got, after: left === 0 ? 0 : regrow(left, growth, cap), collapsed: left === 0 && total > 0 };
  }
  // Over-fished: the last fish are shared in proportion to what everyone asked for.
  for (const p of ids) got[p] = Math.floor((fish * catches[p]) / total);
  return { total, got, after: 0, collapsed: true };
}

function reveal(s: GolState, now: number): GolState {
  const lvl = levelOf(s.level);
  const catches: Record<PlayerId, number> = {};
  for (const p of active(s)) catches[p] = s.picks?.[p] ?? 0;
  const r = settle(s.fish, catches, lvl.growth, s.cap);
  const scores = { ...s.scores };
  for (const [p, n] of Object.entries(r.got)) scores[p] += n;
  const last = r.collapsed || s.round >= s.rounds;
  if (r.collapsed) for (const p of s.players) scores[p] = Math.floor(scores[p] / 2);
  return {
    ...s,
    scores,
    fish: r.after,
    collapsed: r.collapsed,
    history: [
      ...s.history,
      { round: s.round, before: s.fish, catches: lvl.reveal ? catches : {}, total: r.total, got: lvl.reveal ? r.got : {}, after: r.after, collapsed: r.collapsed },
    ],
    picks: {},
    picked: [],
    phase: last ? 'over' : 'reveal',
    phaseEnd: last ? 0 : now + REVEAL_MS,
  };
}

export function act(s: GolState, by: PlayerId, a: GolAction, now = 0): GolState | null {
  if (s.phase !== 'pick' || s.picks === null || !active(s).includes(by)) return null;
  const n = a?.catch;
  if (!Number.isInteger(n) || n < 0 || n > MAX_CATCH) return null;
  const picks = { ...s.picks, [by]: n };
  const picked = s.picked.includes(by) ? s.picked : [...s.picked, by];
  const next = { ...s, picks, picked };
  return active(s).every((p) => picked.includes(p)) ? reveal(next, now) : next;
}

export function tick(s: GolState, now: number): GolState {
  if (s.phase === 'over') return s;
  if (s.phaseEnd === 0) return { ...s, phaseEnd: now + (s.phase === 'pick' ? PICK_MS : REVEAL_MS) };
  if (now < s.phaseEnd) return s;
  if (s.phase === 'pick') return reveal(s, now);
  return { ...s, phase: 'pick', round: s.round + 1, phaseEnd: now + PICK_MS, picks: {}, picked: [] };
}

export function drop(s: GolState, id: PlayerId, now: number): GolState {
  if (s.gone.includes(id) || !s.players.includes(id)) return s;
  const next: GolState = { ...s, gone: [...s.gone, id], picked: s.picked.filter((p) => p !== id) };
  if (next.phase === 'over') return next;
  if (active(next).length < 2) return { ...next, phase: 'over', phaseEnd: 0 };
  if (next.phase === 'pick' && next.picks && active(next).every((p) => next.picked.includes(p))) return reveal(next, now);
  return next;
}

export function result(s: GolState): GameResult | null {
  if (s.phase !== 'over') return null;
  return rankByScore(active(s), s.scores, s.gone, s.collapsed ? 'Göl kurudu, herkesin balığı yarıya indi!' : `Göl ayakta kaldı: ${s.fish} balık`);
}

export function publicView(s: GolState): GolState {
  return { ...s, picks: null };
}

export function restore(pub: GolState): GolState {
  if (pub.picks !== null) return pub;
  return { ...pub, picks: {}, picked: [] };
}
