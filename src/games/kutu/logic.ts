import type { GameResult, PlayerId } from '../../core/types';

/**
 * Dots-and-boxes style board. `w` x `h` boxes.
 * Horizontal edges: (h + 1) rows of `w`; vertical edges: `h` rows of (w + 1).
 */
export interface KutuState {
  w: number;
  h: number;
  seats: PlayerId[];
  turn: number;
  /** Seat index that drew each edge, -1 when empty. */
  hEdges: number[];
  vEdges: number[];
  /** Seat index that owns each box, -1 when open. */
  boxes: number[];
  last: KutuAction | null;
  /** Boxes closed by the last move (for the highlight). */
  lastBoxes: number[];
}

export interface KutuAction {
  kind: 'h' | 'v';
  r: number;
  c: number;
}

/** Board size: grows with the player count and the room level (Çaylak/Usta/Efsane). */
export function sizeFor(players: number, level = 1): { w: number; h: number } {
  const n = (players <= 2 ? 3 : 4) + Math.max(0, Math.min(2, level));
  return { w: n, h: n };
}

export function init(seats: PlayerId[], level = 1): KutuState {
  const { w, h } = sizeFor(seats.length, level);
  return {
    w,
    h,
    seats: seats.slice(),
    turn: 0,
    hEdges: Array((h + 1) * w).fill(-1),
    vEdges: Array(h * (w + 1)).fill(-1),
    boxes: Array(w * h).fill(-1),
    last: null,
    lastBoxes: [],
  };
}

export function edgeIndex(s: Pick<KutuState, 'w' | 'h'>, a: KutuAction): number {
  if (a.kind === 'h') return a.r >= 0 && a.r <= s.h && a.c >= 0 && a.c < s.w ? a.r * s.w + a.c : -1;
  return a.r >= 0 && a.r < s.h && a.c >= 0 && a.c <= s.w ? a.r * (s.w + 1) + a.c : -1;
}

/** Number of drawn sides of box (r, c). */
export function sides(s: KutuState, r: number, c: number, hEdges = s.hEdges, vEdges = s.vEdges): number {
  return (
    (hEdges[r * s.w + c] >= 0 ? 1 : 0) +
    (hEdges[(r + 1) * s.w + c] >= 0 ? 1 : 0) +
    (vEdges[r * (s.w + 1) + c] >= 0 ? 1 : 0) +
    (vEdges[r * (s.w + 1) + c + 1] >= 0 ? 1 : 0)
  );
}

/** Boxes touching an edge. */
export function adjacentBoxes(s: Pick<KutuState, 'w' | 'h'>, a: KutuAction): [number, number][] {
  const out: [number, number][] = [];
  if (a.kind === 'h') {
    if (a.r > 0) out.push([a.r - 1, a.c]);
    if (a.r < s.h) out.push([a.r, a.c]);
  } else {
    if (a.c > 0) out.push([a.r, a.c - 1]);
    if (a.c < s.w) out.push([a.r, a.c]);
  }
  return out;
}

export function isOver(s: KutuState): boolean {
  return s.boxes.every((b) => b >= 0);
}

export function act(state: KutuState, playerId: PlayerId, action: KutuAction): KutuState | null {
  if (isOver(state)) return null;
  const seat = state.seats.indexOf(playerId);
  if (seat < 0 || seat !== state.turn) return null;
  if (!action || (action.kind !== 'h' && action.kind !== 'v')) return null;
  if (!Number.isInteger(action.r) || !Number.isInteger(action.c)) return null;
  const idx = edgeIndex(state, action);
  if (idx < 0) return null;
  const edges = action.kind === 'h' ? state.hEdges : state.vEdges;
  if (edges[idx] >= 0) return null;

  const nextEdges = edges.slice();
  nextEdges[idx] = seat;
  const hEdges = action.kind === 'h' ? nextEdges : state.hEdges;
  const vEdges = action.kind === 'v' ? nextEdges : state.vEdges;
  const boxes = state.boxes.slice();
  const closed: number[] = [];
  for (const [r, c] of adjacentBoxes(state, action)) {
    if (sides(state, r, c, hEdges, vEdges) === 4) {
      boxes[r * state.w + c] = seat;
      closed.push(r * state.w + c);
    }
  }
  return {
    ...state,
    hEdges,
    vEdges,
    boxes,
    last: { kind: action.kind, r: action.r, c: action.c },
    lastBoxes: closed,
    // Closing a box earns another move.
    turn: closed.length ? state.turn : (state.turn + 1) % state.seats.length,
  };
}

export function counts(s: KutuState): number[] {
  const out = s.seats.map(() => 0);
  for (const b of s.boxes) if (b >= 0) out[b]++;
  return out;
}

export function result(s: KutuState): GameResult | null {
  if (!isOver(s)) return null;
  const n = counts(s);
  const order = s.seats.map((id, i) => ({ id, n: n[i] })).sort((a, b) => b.n - a.n);
  const ranking: PlayerId[][] = [];
  for (const { id, n: k } of order) {
    const last = ranking[ranking.length - 1];
    if (last && n[s.seats.indexOf(last[0])] === k) last.push(id);
    else ranking.push([id]);
  }
  return { ranking, scores: Object.fromEntries(s.seats.map((id, i) => [id, n[i]])), summary: `Kutular: ${order.map((o) => o.n).join(' - ')}` };
}
