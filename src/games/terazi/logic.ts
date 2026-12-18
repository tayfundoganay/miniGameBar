import type { Rng } from '../../core/rng';
import { rankByScore } from '../../core/ranking';
import type { GameResult, PlayerId } from '../../core/types';

/**
 * Terazi: a seesaw with four spots on each side. Players take turns placing one
 * of their weights. A weight pays weight × distance points, but if the turning
 * force passes the limit the scale tips: the player who tipped it loses this
 * round's points and the round ends. Corner your friends into a move that tips.
 */

export const SPOTS = [-4, -3, -2, -1, 1, 2, 3, 4];
export const WEIGHTS = [1, 2, 3, 4, 5];
export const TURN_MS = 30_000;
export const PAUSE_MS = 5_000;
export const SAFE_BONUS = 5;

export const LEVELS = [
  { rounds: 2, limit: 14, start: false },
  { rounds: 3, limit: 10, start: false },
  { rounds: 3, limit: 8, start: true },
];

export interface Placed {
  pos: number;
  w: number;
  by: PlayerId | null;
}

export type Phase = 'play' | 'pause' | 'over';

export interface TeraziState {
  level: number;
  limit: number;
  seats: PlayerId[];
  gone: PlayerId[];
  rounds: number;
  round: number;
  /** Seat index of the player to move. */
  turn: number;
  /** Who starts the next round. */
  starter: number;
  hands: Record<PlayerId, number[]>;
  board: Placed[];
  roundPts: Record<PlayerId, number>;
  scores: Record<PlayerId, number>;
  phase: Phase;
  phaseEnd: number;
  /** Who tipped the scale last round (null when it held). */
  tipped: PlayerId | null;
  lastMove: Placed | null;
  /** Efsane: a random weight that starts on the scale each round. */
  startWeights: Placed[];
}

export type TeraziAction = { w: number; pos: number };

const levelOf = (l: number) => LEVELS[l] ?? LEVELS[1];

export const torque = (board: Placed[]) => board.reduce((s, p) => s + p.w * p.pos, 0);

export function init(seats: PlayerId[], rng: Rng, level: number, now = 0): TeraziState {
  const lvl = Math.max(0, Math.min(2, level | 0));
  const L = levelOf(lvl);
  const startWeights: Placed[] = [];
  if (L.start) {
    for (let r = 0; r < L.rounds; r++) {
      const pos = SPOTS[Math.floor(rng() * SPOTS.length)];
      startWeights.push({ pos, w: 1 + Math.floor(rng() * 2), by: null });
    }
  }
  const s: TeraziState = {
    level: lvl,
    limit: L.limit,
    seats: seats.slice(),
    gone: [],
    rounds: L.rounds,
    round: 1,
    turn: 0,
    starter: 0,
    hands: {},
    board: [],
    roundPts: {},
    scores: Object.fromEntries(seats.map((p) => [p, 0])),
    phase: 'play',
    phaseEnd: 0,
    tipped: null,
    lastMove: null,
    startWeights,
  };
  return startRound(s, 1, 0, now);
}

export const active = (s: TeraziState) => s.seats.filter((p) => !s.gone.includes(p));

function startRound(s: TeraziState, round: number, starter: number, now: number): TeraziState {
  const start = s.startWeights[round - 1];
  const next: TeraziState = {
    ...s,
    round,
    hands: Object.fromEntries(active(s).map((p) => [p, WEIGHTS.slice()])),
    board: start ? [start] : [],
    roundPts: Object.fromEntries(active(s).map((p) => [p, 0])),
    phase: 'play',
    phaseEnd: now ? now + TURN_MS : 0,
    lastMove: null,
    tipped: null,
  };
  const turn = nextSeat(next, starter - 1);
  return { ...next, turn, starter: turn };
}

/** Next seat after `from` that is still playing and has weights left (or -1). */
function nextSeat(s: TeraziState, from: number): number {
  const n = s.seats.length;
  for (let k = 1; k <= n; k++) {
    const i = (((from + k) % n) + n) % n;
    const id = s.seats[i];
    if (!s.gone.includes(id) && (s.hands[id]?.length ?? WEIGHTS.length) > 0) return i;
  }
  return -1;
}

/** Points a placement is worth. */
export const value = (w: number, pos: number) => w * Math.abs(pos);

/** Would this placement tip the scale? */
export const tips = (s: Pick<TeraziState, 'board' | 'limit'>, w: number, pos: number) => Math.abs(torque(s.board) + w * pos) > s.limit;

function endRound(s: TeraziState, tipped: PlayerId | null, now: number): TeraziState {
  const scores = { ...s.scores };
  for (const p of active(s)) {
    if (p === tipped) continue;
    scores[p] += (s.roundPts[p] ?? 0) + (tipped ? 0 : SAFE_BONUS);
  }
  const last = s.round >= s.rounds || active(s).length < 2;
  return { ...s, scores, tipped, phase: last ? 'over' : 'pause', phaseEnd: last ? 0 : now + PAUSE_MS };
}

function place(s: TeraziState, by: PlayerId, w: number, pos: number, now: number): TeraziState {
  const hand = s.hands[by].slice();
  hand.splice(hand.indexOf(w), 1);
  const move = { pos, w, by };
  const next: TeraziState = { ...s, hands: { ...s.hands, [by]: hand }, board: [...s.board, move], lastMove: move };
  if (Math.abs(torque(next.board)) > s.limit) return endRound(next, by, now);
  next.roundPts = { ...s.roundPts, [by]: (s.roundPts[by] ?? 0) + value(w, pos) };
  const turn = nextSeat(next, s.turn);
  if (turn < 0) return endRound(next, null, now);
  return { ...next, turn, phaseEnd: now ? now + TURN_MS : 0 };
}

export function act(s: TeraziState, by: PlayerId, a: TeraziAction, now = 0): TeraziState | null {
  if (s.phase !== 'play' || s.seats[s.turn] !== by || s.gone.includes(by)) return null;
  if (!a || !SPOTS.includes(a.pos) || !s.hands[by]?.includes(a.w)) return null;
  return place(s, by, a.w, a.pos, now);
}

/** Move made for a player who ran out of time: the lightest weight on the safest spot. */
export function autoMove(s: TeraziState, by: PlayerId): TeraziAction {
  const w = Math.min(...s.hands[by]);
  let best = SPOTS[0];
  for (const pos of SPOTS) if (Math.abs(torque(s.board) + w * pos) < Math.abs(torque(s.board) + w * best)) best = pos;
  return { w, pos: best };
}

export function tick(s: TeraziState, now: number): TeraziState {
  if (s.phase === 'over') return s;
  if (s.phaseEnd === 0) return { ...s, phaseEnd: now + (s.phase === 'play' ? TURN_MS : PAUSE_MS) };
  if (now < s.phaseEnd) return s;
  if (s.phase === 'pause') return startRound(s, s.round + 1, s.starter + 1, now);
  const by = s.seats[s.turn];
  const m = autoMove(s, by);
  return place(s, by, m.w, m.pos, now);
}

export function drop(s: TeraziState, id: PlayerId, now: number): TeraziState {
  if (s.gone.includes(id) || !s.seats.includes(id)) return s;
  const next: TeraziState = { ...s, gone: [...s.gone, id] };
  if (next.phase === 'over') return next;
  if (active(next).length < 2) return { ...next, phase: 'over', phaseEnd: 0 };
  if (next.phase === 'play' && s.seats[s.turn] === id) {
    const turn = nextSeat(next, s.turn);
    if (turn < 0) return endRound(next, null, now);
    return { ...next, turn, phaseEnd: now + TURN_MS };
  }
  return next;
}

export function result(s: TeraziState): GameResult | null {
  if (s.phase !== 'over') return null;
  return rankByScore(active(s), s.scores, s.gone);
}
