import type { Rng } from '../../core/rng';
import type { GameResult, PlayerId } from '../../core/types';

export const COLORS = 6;
export const SIZES = [10, 13, 16];

export interface SelState {
  n: number;
  seats: PlayerId[];
  /** Color of every cell (0..COLORS-1). */
  colors: number[];
  /** Owner seat of every cell, -1 when free. */
  owner: number[];
  turn: number;
  /** Consecutive turns in which nobody gained a cell. */
  idle: number;
  /** Cells gained by the last move (for the highlight). */
  gained: number[];
  over: boolean;
}

export interface SelAction {
  color: number;
}

/** Start corners in seat order: two players face each other diagonally. */
export function corners(n: number, players: number): number[] {
  const tl = 0;
  const br = n * n - 1;
  const tr = n - 1;
  const bl = n * (n - 1);
  return players <= 2 ? [tl, br] : [tl, br, tr, bl].slice(0, players);
}

function neighbors(n: number, i: number): number[] {
  const r = Math.floor(i / n);
  const c = i % n;
  const out: number[] = [];
  if (r > 0) out.push(i - n);
  if (r < n - 1) out.push(i + n);
  if (c > 0) out.push(i - 1);
  if (c < n - 1) out.push(i + 1);
  return out;
}

/** Floods `seat`'s territory into free neighbouring cells of its current color. Returns gained cells. */
function absorb(n: number, colors: number[], owner: number[], seat: number): number[] {
  const color = currentColor({ colors, owner } as SelState, seat);
  const queue = owner.flatMap((o, i) => (o === seat ? [i] : []));
  const gained: number[] = [];
  while (queue.length) {
    const i = queue.pop()!;
    for (const j of neighbors(n, i)) {
      if (owner[j] === -1 && colors[j] === color) {
        owner[j] = seat;
        colors[j] = color;
        gained.push(j);
        queue.push(j);
      }
    }
  }
  return gained;
}

export function currentColor(s: Pick<SelState, 'colors' | 'owner'>, seat: number): number {
  const i = s.owner.indexOf(seat);
  return i < 0 ? -1 : s.colors[i];
}

export function init(seats: PlayerId[], rng: Rng, level = 1): SelState {
  const n = SIZES[Math.max(0, Math.min(2, level))];
  const players = seats.slice(0, 4);
  const start = corners(n, players.length);
  // Re-roll until starting corners all differ in color, so nobody shares a color at the start.
  let colors: number[];
  do colors = Array.from({ length: n * n }, () => Math.floor(rng() * COLORS));
  while (new Set(start.map((c) => colors[c])).size < start.length);
  const owner = Array(n * n).fill(-1);
  start.forEach((cell, seat) => (owner[cell] = seat));
  start.forEach((_, k) => absorb(n, colors, owner, k));
  return { n, seats: players, colors, owner, turn: 0, idle: 0, gained: [], over: false };
}

/** Colors the player to move may pick: anything but the players' current colors. */
export function allowedColors(s: SelState): number[] {
  const taken = new Set(s.seats.map((_, k) => currentColor(s, k)));
  return Array.from({ length: COLORS }, (_, c) => c).filter((c) => !taken.has(c));
}

/** How many cells picking `color` would gain right now (for hints). */
export function preview(s: SelState, seat: number, color: number): number {
  const colors = s.colors.slice();
  const owner = s.owner.slice();
  owner.forEach((o, i) => o === seat && (colors[i] = color));
  return absorb(s.n, colors, owner, seat).length;
}

export function counts(s: SelState): number[] {
  const out = s.seats.map(() => 0);
  for (const o of s.owner) if (o >= 0) out[o]++;
  return out;
}

export function act(s: SelState, playerId: PlayerId, a: SelAction): SelState | null {
  const seat = s.seats.indexOf(playerId);
  if (s.over || seat !== s.turn || !a || !allowedColors(s).includes(a.color)) return null;
  const colors = s.colors.slice();
  const owner = s.owner.slice();
  owner.forEach((o, i) => o === seat && (colors[i] = a.color));
  const gained = absorb(s.n, colors, owner, seat);
  const idle = gained.length ? 0 : s.idle + 1;
  const free = owner.some((o) => o === -1);
  // Ends when the board is full, or after a full round where nobody could gain anything.
  const over = !free || idle >= s.seats.length * 2;
  return { ...s, colors, owner, gained, idle, over, turn: over ? s.turn : (s.turn + 1) % s.seats.length };
}

export function result(s: SelState): GameResult | null {
  if (!s.over) return null;
  const n = counts(s);
  const order = s.seats.map((id, i) => ({ id, k: n[i] })).sort((a, b) => b.k - a.k);
  const ranking: PlayerId[][] = [];
  for (const { id, k } of order) {
    const last = ranking[ranking.length - 1];
    if (last && n[s.seats.indexOf(last[0])] === k) last.push(id);
    else ranking.push([id]);
  }
  return { ranking, scores: Object.fromEntries(s.seats.map((id, i) => [id, n[i]])), summary: `Bölgeler: ${order.map((o) => o.k).join(' - ')} kare` };
}
