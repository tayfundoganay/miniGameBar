import type { Rng } from '../../core/rng';
import type { GameResult, PlayerId } from '../../core/types';
import { clampVec } from '../saha/canvas';

/**
 * Buz Tokuşu: everyone has a few penguins on a round sheet of ice. All players
 * aim in secret at the same time, then every penguin slides at once and they
 * knock each other into the sea. After each turn the ice melts a little.
 * Last player with a penguin on the ice wins.
 *
 * The slide is a small physics simulation. It only uses + - * / and sqrt,
 * which are exactly rounded everywhere, so the host and every guest compute
 * the same slide from the same shots; only the shots travel.
 */

export const R0 = 100;
export const PIECE_R = 7.5;
export const MIN_R = 24;
export const DECEL = 62;
export const MAX_V = 135;
export const FPS = 60;
const MAX_FRAMES = FPS * 5;
export const AIM_MS = 20_000;
/** The arrows of everyone are shown this long before the penguins go. */
export const SHOW_MS = 900;
/** After the slide: time for the ice to melt. */
export const MELT_MS = 1_300;
export const MAX_TURNS = 14;

export const LEVELS = [
  { melt: 8, bumpers: 0 },
  { melt: 9, bumpers: 1 },
  { melt: 12, bumpers: 3 },
];

export interface Piece {
  id: number;
  by: PlayerId;
  x: number;
  y: number;
}
export interface Bumper {
  x: number;
  y: number;
  r: number;
}
export type Shots = Record<number, [number, number]>;

export interface BuzState {
  level: number;
  order: PlayerId[];
  gone: PlayerId[];
  /** 1-based. */
  turn: number;
  phase: 'aim' | 'move' | 'over';
  phaseEnd: number;
  /** Host time the current slide began. */
  moveAt: number;
  radius: number;
  bumpers: Bumper[];
  /** Penguins on the ice; during `move`, where they stood before the slide. */
  pieces: Piece[];
  /** Null in the public copy while players are aiming. */
  shots: Shots | null;
  ready: PlayerId[];
  kos: Record<PlayerId, number>;
  /** Turn in which a player lost the last penguin. */
  outTurn: Record<PlayerId, number>;
}

export type BuzAction = { t: 'aim'; n: number; p: number; v: [number, number] } | { t: 'ready'; n: number };

export const alive = (s: BuzState) => s.order.filter((p) => !s.gone.includes(p) && s.pieces.some((x) => x.by === p));
export const nextRadius = (s: Pick<BuzState, 'radius' | 'level'>) => Math.max(MIN_R, s.radius - LEVELS[s.level].melt);
export const perPlayer = (players: number) => (players <= 2 ? 4 : players <= 4 ? 3 : 2);
/** How far an undisturbed penguin slides at speed `v`. */
export const reach = (v: number) => (v * v) / (2 * DECEL);

export function init(players: PlayerId[], rng: Rng, level = 1, now = 0): BuzState {
  const lvl = Math.max(0, Math.min(2, Math.round(level) || 0));
  const n = perPlayer(players.length);
  const turn = rng() * Math.PI * 2;
  const pieces: Piece[] = [];
  players.forEach((by, i) => {
    const mid = turn + (i / players.length) * Math.PI * 2;
    for (let k = 0; k < n; k++) {
      // Two rows: wide at the back, tight at the front.
      const back = k < 2;
      const a = mid + (back ? (k - 0.5) * 0.36 : (k - 2 - (n - 3) / 2) * 0.42);
      const d = back ? 74 : 54;
      pieces.push({ id: pieces.length, by, x: Math.cos(a) * d, y: Math.sin(a) * d });
    }
  });
  const count = LEVELS[lvl].bumpers;
  const bumpers: Bumper[] = [];
  for (let i = 0; i < count; i++) {
    const a = turn + ((i + 0.5) / count) * Math.PI * 2;
    bumpers.push(count === 1 ? { x: 0, y: 0, r: 9 } : { x: Math.cos(a) * 28, y: Math.sin(a) * 28, r: 6 });
  }
  return {
    level: lvl,
    order: players.slice(),
    gone: [],
    turn: 1,
    phase: 'aim',
    phaseEnd: now ? now + AIM_MS + 5_000 : 0,
    moveAt: 0,
    radius: R0,
    bumpers,
    pieces,
    shots: {},
    ready: [],
    kos: Object.fromEntries(players.map((p) => [p, 0])),
    outTurn: {},
  };
}

export interface Slide {
  /** Position of every piece per frame: frames[f][i] = [x, y], in the order of `pieces`. */
  frames: [number, number][][];
  /** Who fell when, and which other player touched them last. */
  falls: { id: number; frame: number; by: PlayerId | null; melted: boolean }[];
  hits: { frame: number; x: number; y: number; power: number }[];
  end: Piece[];
}

/** Plays one turn. `melted` is the ice radius after the turn. */
export function simulate(pieces: Piece[], shots: Shots, radius: number, melted: number, bumpers: Bumper[]): Slide {
  const b = pieces.map((p) => {
    const [vx, vy] = shots[p.id] ?? [0, 0];
    return { id: p.id, by: p.by, x: p.x, y: p.y, vx, vy, out: false, last: null as PlayerId | null };
  });
  const frames: Slide['frames'] = [b.map((p) => [p.x, p.y])];
  const falls: Slide['falls'] = [];
  const hits: Slide['hits'] = [];
  const dt = 1 / FPS;
  for (let f = 1; f <= MAX_FRAMES; f++) {
    let moving = false;
    for (const p of b) {
      if (p.out) continue;
      const v = Math.sqrt(p.vx * p.vx + p.vy * p.vy);
      if (v === 0) continue;
      const nv = v - DECEL * dt;
      if (nv <= 0) {
        p.vx = 0;
        p.vy = 0;
        continue;
      }
      moving = true;
      p.vx *= nv / v;
      p.vy *= nv / v;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
    for (let i = 0; i < b.length; i++) {
      const p = b[i];
      if (p.out) continue;
      for (let j = i + 1; j < b.length; j++) {
        const q = b[j];
        if (q.out) continue;
        const dx = q.x - p.x;
        const dy = q.y - p.y;
        const d2 = dx * dx + dy * dy;
        if (d2 >= 4 * PIECE_R * PIECE_R || d2 === 0) continue;
        const d = Math.sqrt(d2);
        const nx = dx / d;
        const ny = dy / d;
        const push = (2 * PIECE_R - d) / 2;
        p.x -= nx * push;
        p.y -= ny * push;
        q.x += nx * push;
        q.y += ny * push;
        const rel = (p.vx - q.vx) * nx + (p.vy - q.vy) * ny;
        if (rel <= 0) continue;
        const imp = rel * 0.97;
        p.vx -= imp * nx;
        p.vy -= imp * ny;
        q.vx += imp * nx;
        q.vy += imp * ny;
        moving = true;
        if (p.by !== q.by) {
          p.last = q.by;
          q.last = p.by;
        }
        hits.push({ frame: f, x: p.x + nx * PIECE_R, y: p.y + ny * PIECE_R, power: rel });
      }
      for (const o of bumpers) {
        const dx = p.x - o.x;
        const dy = p.y - o.y;
        const min = PIECE_R + o.r;
        const d2 = dx * dx + dy * dy;
        if (d2 >= min * min || d2 === 0) continue;
        const d = Math.sqrt(d2);
        const nx = dx / d;
        const ny = dy / d;
        p.x = o.x + nx * min;
        p.y = o.y + ny * min;
        const rel = p.vx * nx + p.vy * ny;
        if (rel >= 0) continue;
        p.vx -= 2.1 * rel * nx;
        p.vy -= 2.1 * rel * ny;
        moving = true;
        hits.push({ frame: f, x: o.x + nx * o.r, y: o.y + ny * o.r, power: -rel });
      }
    }
    for (const p of b) {
      if (p.out || p.x * p.x + p.y * p.y <= radius * radius) continue;
      p.out = true;
      falls.push({ id: p.id, frame: f, by: p.last, melted: false });
    }
    frames.push(b.map((p) => [p.x, p.y]));
    if (!moving) break;
  }
  // The rim melts: whoever stands on it goes too.
  for (const p of b) {
    if (p.out || p.x * p.x + p.y * p.y <= melted * melted) continue;
    p.out = true;
    falls.push({ id: p.id, frame: frames.length - 1, by: p.last, melted: true });
  }
  return { frames, falls, hits, end: b.filter((p) => !p.out).map(({ id, by, x, y }) => ({ id, by, x, y })) };
}

export const slideOf = (s: BuzState): Slide => simulate(s.pieces, s.shots ?? {}, s.radius, nextRadius(s), s.bumpers);

function launch(s: BuzState, now: number): BuzState {
  const t: BuzState = { ...s, shots: s.shots ?? {}, phase: 'move', moveAt: now };
  const ms = (slideOf(t).frames.length / FPS) * 1000;
  return { ...t, phaseEnd: now + SHOW_MS + ms + MELT_MS };
}

function settle(s: BuzState, now: number): BuzState {
  const slide = slideOf(s);
  const kos = { ...s.kos };
  for (const f of slide.falls) if (f.by && f.by in kos) kos[f.by]++;
  const radius = nextRadius(s);
  const t: BuzState = {
    ...s,
    kos,
    radius,
    pieces: slide.end,
    bumpers: s.bumpers.filter((b) => Math.sqrt(b.x * b.x + b.y * b.y) + b.r < radius),
    shots: {},
    ready: [],
    turn: s.turn + 1,
  };
  return finishCheck(markOut(t, s.turn), now);
}

function markOut(s: BuzState, turn: number): BuzState {
  const outTurn = { ...s.outTurn };
  for (const p of s.order) if (!(p in outTurn) && !s.pieces.some((x) => x.by === p)) outTurn[p] = turn;
  return { ...s, outTurn };
}

function finishCheck(s: BuzState, now: number): BuzState {
  if (alive(s).length < 2 || s.turn > MAX_TURNS) return { ...s, phase: 'over', phaseEnd: 0 };
  return { ...s, phase: 'aim', phaseEnd: now + AIM_MS };
}

export function act(s: BuzState, id: PlayerId, a: BuzAction, now = 0): BuzState | null {
  if (s.phase !== 'aim' || !s.shots || !a || a.n !== s.turn || !alive(s).includes(id) || s.ready.includes(id)) return null;
  if (a.t === 'aim') {
    if (!s.pieces.some((p) => p.id === a.p && p.by === id)) return null;
    if (!Array.isArray(a.v) || !Number.isFinite(a.v[0]) || !Number.isFinite(a.v[1])) return null;
    return { ...s, shots: { ...s.shots, [a.p]: clampVec(a.v[0], a.v[1], MAX_V) } };
  }
  if (a.t === 'ready') {
    const t = { ...s, ready: [...s.ready, id] };
    return alive(t).every((p) => t.ready.includes(p)) ? launch(t, now) : t;
  }
  return null;
}

export function tick(s: BuzState, now: number): BuzState {
  if (s.phase === 'over') return s;
  if (!s.phaseEnd) return { ...s, phaseEnd: now + AIM_MS };
  if (now < s.phaseEnd) return s;
  return s.phase === 'aim' ? launch(s, now) : settle(s, now);
}

export function drop(s: BuzState, id: PlayerId, now: number): BuzState {
  if (s.gone.includes(id) || !s.order.includes(id)) return s;
  const t: BuzState = { ...s, gone: [...s.gone, id] };
  if (s.phase === 'over') return t;
  // Mid-slide the penguins stay until everything stops, so nobody's picture jumps.
  if (s.phase === 'move') return t;
  const u = { ...t, pieces: t.pieces.filter((p) => p.by !== id), ready: t.ready.filter((p) => p !== id) };
  if (alive(u).length < 2) return { ...u, phase: 'over', phaseEnd: 0 };
  return alive(u).every((p) => u.ready.includes(p)) ? launch(u, now) : u;
}

export function result(s: BuzState): GameResult | null {
  if (s.phase !== 'over') return null;
  const left = (p: PlayerId) => s.pieces.filter((x) => x.by === p).length;
  // Later out is better, then penguins left, then knock-outs.
  const key = (p: PlayerId) => (left(p) ? 1e6 : (s.outTurn[p] ?? 0) * 1e4) + left(p) * 100 + s.kos[p];
  const stayed = s.order.filter((p) => !s.gone.includes(p)).sort((a, b) => key(b) - key(a));
  const ranking: PlayerId[][] = [];
  for (const p of stayed) {
    const last = ranking[ranking.length - 1];
    if (last && key(last[0]) === key(p)) last.push(p);
    else ranking.push([p]);
  }
  if (s.gone.length) ranking.push(s.gone.slice());
  return { ranking, summary: ranking[0]?.length > 1 ? 'Buzda kimse kalmadı, berabere!' : 'Buzda son kalan!' };
}

export const publicView = (s: BuzState): BuzState => (s.phase === 'aim' ? { ...s, shots: null } : s);

/** Your own aims, so a reload does not lose them. */
export function privateView(s: BuzState, id: PlayerId): Shots | null {
  if (s.phase !== 'aim' || !s.shots) return null;
  const mine = s.pieces.filter((p) => p.by === id && s.shots![p.id]);
  return mine.length ? Object.fromEntries(mine.map((p) => [p.id, s.shots![p.id]])) : null;
}

/** The aims left with the old host: everyone aims again. */
export const restore = (s: BuzState): BuzState => (s.shots ? s : { ...s, shots: {}, ready: [], phaseEnd: 0 });
