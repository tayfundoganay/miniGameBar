import type { Rng } from '../../core/rng';
import { rankByScore } from '../../core/ranking';
import type { GameResult, PlayerId } from '../../core/types';

/**
 * Bahçe Savaşı: plant one seed per turn. After everyone has planted, the
 * garden grows: an empty plot with two or more neighbours of one gardener
 * (and more than anyone else) sprouts for them, and a plant with three enemy
 * neighbours of one colour is taken over. Most plots at the end wins.
 */

export const EMPTY = -1;
export const ROCK = -2;
export const TURN_MS = 25_000;
export const LEVELS = [
  { size: 6, rounds: 8, rocks: 0 },
  { size: 7, rounds: 10, rocks: 0 },
  { size: 8, rounds: 12, rocks: 6 },
];

export interface BahceState {
  level: number;
  n: number;
  seats: PlayerId[];
  gone: PlayerId[];
  /** Owner seat per cell, EMPTY or ROCK. */
  cells: number[];
  rounds: number;
  round: number;
  turn: number;
  /** Seats that already planted this round. */
  planted: number[];
  over: boolean;
  phaseEnd: number;
  /** Cells that sprouted or flipped in the last growth (for the animation). */
  grown: number[];
  lastSeed: number;
}

export type BahceAction = { cell: number };

export function neighbors(n: number, i: number): number[] {
  const r = Math.floor(i / n);
  const c = i % n;
  const out: number[] = [];
  if (r > 0) out.push(i - n);
  if (r < n - 1) out.push(i + n);
  if (c > 0) out.push(i - 1);
  if (c < n - 1) out.push(i + 1);
  return out;
}

/** One growth step, computed from the board before the step. Exported for tests. */
export function grow(cells: number[], n: number): { cells: number[]; changed: number[] } {
  const next = cells.slice();
  const changed: number[] = [];
  for (let i = 0; i < cells.length; i++) {
    if (cells[i] === ROCK) continue;
    const count = new Map<number, number>();
    for (const j of neighbors(n, i)) if (cells[j] >= 0) count.set(cells[j], (count.get(cells[j]) ?? 0) + 1);
    let best = -1;
    let bestN = 0;
    let tie = false;
    for (const [seat, k] of count) {
      if (k > bestN) {
        best = seat;
        bestN = k;
        tie = false;
      } else if (k === bestN) tie = true;
    }
    if (cells[i] === EMPTY) {
      if (bestN >= 2 && !tie) next[i] = best;
    } else if (best !== cells[i] && bestN >= 3 && !tie) {
      next[i] = best;
    }
    if (next[i] !== cells[i]) changed.push(i);
  }
  return { cells: next, changed };
}

export function init(seats: PlayerId[], rng: Rng, level: number, now = 0): BahceState {
  const lvl = Math.max(0, Math.min(2, level | 0));
  const L = LEVELS[lvl];
  const n = L.size + (seats.length > 2 ? 2 : 0);
  const cells = Array(n * n).fill(EMPTY);
  for (let k = 0; k < L.rocks + (seats.length > 2 ? 2 : 0) * Math.sign(L.rocks); ) {
    const i = Math.floor(rng() * n * n);
    if (cells[i] === EMPTY) {
      cells[i] = ROCK;
      k++;
    }
  }
  return {
    level: lvl,
    n,
    seats: seats.slice(0, 4),
    gone: [],
    cells,
    rounds: L.rounds,
    round: 1,
    turn: 0,
    planted: [],
    over: false,
    phaseEnd: now ? now + TURN_MS : 0,
    grown: [],
    lastSeed: -1,
  };
}

export const counts = (s: BahceState) => s.seats.map((_, k) => s.cells.filter((c) => c === k).length);
const activeSeats = (s: BahceState) => s.seats.map((_, k) => k).filter((k) => !s.gone.includes(s.seats[k]));

function nextTurn(s: BahceState, now: number): BahceState {
  const seats = activeSeats(s);
  const waiting = seats.filter((k) => !s.planted.includes(k));
  if (waiting.length) {
    // Next waiting seat after the current one.
    const after = waiting.find((k) => k > s.turn) ?? waiting[0];
    return { ...s, turn: after, phaseEnd: now ? now + TURN_MS : 0 };
  }
  const g = grow(s.cells, s.n);
  const full = !g.cells.includes(EMPTY);
  const over = full || s.round >= s.rounds;
  // The starting gardener rotates each round.
  const first = seats[s.round % seats.length];
  return { ...s, cells: g.cells, grown: g.changed, round: over ? s.round : s.round + 1, planted: [], over, turn: first, phaseEnd: over ? 0 : now ? now + TURN_MS : 0 };
}

function plant(s: BahceState, cell: number, now: number): BahceState {
  const cells = s.cells.slice();
  cells[cell] = s.turn;
  return nextTurn({ ...s, cells, planted: [...s.planted, s.turn], lastSeed: cell, grown: [] }, now);
}

export function act(s: BahceState, by: PlayerId, a: BahceAction, now = 0): BahceState | null {
  if (s.over || s.seats[s.turn] !== by) return null;
  const cell = a?.cell;
  if (!Number.isInteger(cell) || cell < 0 || cell >= s.cells.length || s.cells[cell] !== EMPTY) return null;
  return plant(s, cell, now);
}

/** Seed for a player who ran out of time: the empty plot next to most of their own plants. */
export function autoCell(s: BahceState): number {
  let best = -1;
  let bestK = -1;
  s.cells.forEach((c, i) => {
    if (c !== EMPTY) return;
    const k = neighbors(s.n, i).filter((j) => s.cells[j] === s.turn).length;
    if (k > bestK) {
      best = i;
      bestK = k;
    }
  });
  return best;
}

export function tick(s: BahceState, now: number): BahceState {
  if (s.over) return s;
  if (s.phaseEnd === 0) return { ...s, phaseEnd: now + TURN_MS };
  if (now < s.phaseEnd) return s;
  const cell = autoCell(s);
  return cell < 0 ? { ...s, over: true } : plant(s, cell, now);
}

export function drop(s: BahceState, id: PlayerId, now: number): BahceState {
  if (s.gone.includes(id) || !s.seats.includes(id)) return s;
  const seat = s.seats.indexOf(id);
  const next: BahceState = { ...s, gone: [...s.gone, id], planted: s.planted.filter((k) => k !== seat) };
  if (next.over) return next;
  if (activeSeats(next).length < 2) return { ...next, over: true, phaseEnd: 0 };
  return s.turn === seat ? nextTurn({ ...next, planted: [...next.planted, seat] }, now) : next;
}

export function result(s: BahceState): GameResult | null {
  if (!s.over) return null;
  const n = counts(s);
  const stayed = s.seats.filter((p) => !s.gone.includes(p));
  return rankByScore(stayed, Object.fromEntries(s.seats.map((p, k) => [p, n[k]])), s.gone, `Bahçeler: ${stayed.map((p) => n[s.seats.indexOf(p)]).join(' - ')} parsel`);
}
