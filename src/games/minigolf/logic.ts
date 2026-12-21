import { rankByScore } from '../../core/ranking';
import { shuffle, type Rng } from '../../core/rng';
import type { GameResult, PlayerId } from '../../core/types';
import { clampVec } from '../saha/canvas';
import { COURSES, EASY, H, W, type Course, type Rect } from './courses';

/**
 * Mini Golf: everyone plays the same hole at the same time, each with their
 * own ball (balls pass through each other). Fewer strokes earn more points and
 * the first ball in gets a bonus. Shots are simulated with exactly rounded
 * math only, so all devices see the same ball path from the same shot.
 */

export const BALL_R = 2.1;
export const HOLE_R = 4.4;
/** Faster balls jump over the hole. */
export const SINK_V = 95;
export const MAX_V = 175;
const FRICTION = 38;
const DRAG = 0.55;
const SAND = 6;
const PUSH = 300;
export const FPS = 60;
const SUB = 3;
const MAX_FRAMES = FPS * 7;
export const HOLE_MS = 75_000;
export const SCORE_MS = 7_000;
export const MAX_STROKES = 7;
/** Points for sinking the ball with 1, 2, 3… strokes. */
export const POINTS = [10, 7, 5, 4, 3, 2, 1];
export const FIRST_BONUS = 1;
/** A shot may arrive this much before the host thinks the ball stopped. */
const SLACK_MS = 300;

export interface Ball {
  /** Where the ball lies (after `restAt`). */
  x: number;
  y: number;
  /** Strokes on this hole, water penalties included. */
  strokes: number;
  /** Shots taken on this hole; numbers the animations. */
  shots: number;
  /** Last shot, for everyone's animation. */
  from: [number, number];
  v: [number, number];
  restAt: number;
  in: boolean;
}

export interface GolfState {
  level: number;
  players: PlayerId[];
  gone: PlayerId[];
  /** Course index per hole, and whether it is played mirrored. */
  courses: { i: number; flip: boolean }[];
  /** 0-based. */
  hole: number;
  phase: 'play' | 'score' | 'over';
  phaseEnd: number;
  balls: Record<PlayerId, Ball>;
  /** Strokes per finished hole; 0 = never got in. */
  cards: Record<PlayerId, number[]>;
  points: Record<PlayerId, number>;
  /** Points of the hole just played. */
  gained: Record<PlayerId, number>;
  first: PlayerId | null;
}

export type GolfAction = { t: 'shot'; h: number; n: number; v: [number, number] };

export const active = (s: GolfState) => s.players.filter((p) => !s.gone.includes(p));

/** The course as played, mirrored left-right when `flip` is set. */
export function courseAt({ i, flip }: { i: number; flip: boolean }): Course {
  const c = COURSES[i] ?? COURSES[0];
  if (!flip) return c;
  const r = ([x, y, w, h]: Rect): Rect => [W - x - w, y, w, h];
  return {
    ...c,
    start: [W - c.start[0], c.start[1]],
    hole: [W - c.hole[0], c.hole[1]],
    walls: c.walls?.map(r),
    sand: c.sand?.map(r),
    water: c.water?.map(r),
    bumps: c.bumps?.map(([x, y, q]) => [W - x, y, q]),
    boost: c.boost?.map((b) => ({ r: r(b.r), d: [-b.d[0], b.d[1]] })),
  };
}

export const currentCourse = (s: GolfState) => courseAt(s.courses[s.hole]);

const inside = (x: number, y: number, [rx, ry, rw, rh]: Rect) => x >= rx && x <= rx + rw && y >= ry && y <= ry + rh;

export interface Path {
  /** Ball position per frame at FPS. */
  frames: [number, number][];
  in: boolean;
  water: boolean;
  bounces: number[];
}

export function simulate(c: Course, from: [number, number], v: [number, number]): Path {
  let [x, y] = from;
  let [vx, vy] = v;
  const frames: [number, number][] = [[x, y]];
  const bounces: number[] = [];
  const dt = 1 / (FPS * SUB);
  const bounce = (nx: number, ny: number, keep: number, f: number) => {
    const rel = vx * nx + vy * ny;
    if (rel >= 0) return;
    vx -= (1 + keep) * rel * nx;
    vy -= (1 + keep) * rel * ny;
    if (rel < -8 && bounces[bounces.length - 1] !== f) bounces.push(f);
  };
  for (let f = 1; f <= MAX_FRAMES; f++) {
    for (let k = 0; k < SUB; k++) {
      const speed = Math.sqrt(vx * vx + vy * vy);
      const pushed = c.boost?.find((b) => inside(x, y, b.r));
      if (!pushed && speed < 1.2) return { frames, in: false, water: false, bounces };
      const slow = (FRICTION + speed * DRAG) * (c.sand?.some((r) => inside(x, y, r)) ? SAND : 1) * dt;
      const keep = speed > slow ? (speed - slow) / speed : 0;
      vx *= keep;
      vy *= keep;
      if (pushed) {
        vx += pushed.d[0] * PUSH * dt;
        vy += pushed.d[1] * PUSH * dt;
      }
      x += vx * dt;
      y += vy * dt;
      if (x < BALL_R) (x = BALL_R), bounce(1, 0, 0.78, f);
      if (x > W - BALL_R) (x = W - BALL_R), bounce(-1, 0, 0.78, f);
      if (y < BALL_R) (y = BALL_R), bounce(0, 1, 0.78, f);
      if (y > H - BALL_R) (y = H - BALL_R), bounce(0, -1, 0.78, f);
      for (const [rx, ry, rw, rh] of c.walls ?? []) {
        const px = Math.max(rx, Math.min(x, rx + rw));
        const py = Math.max(ry, Math.min(y, ry + rh));
        const dx = x - px;
        const dy = y - py;
        const d2 = dx * dx + dy * dy;
        if (d2 >= BALL_R * BALL_R || d2 === 0) continue;
        const d = Math.sqrt(d2);
        x = px + (dx / d) * BALL_R;
        y = py + (dy / d) * BALL_R;
        bounce(dx / d, dy / d, 0.78, f);
      }
      for (const [bx, by, br] of c.bumps ?? []) {
        const dx = x - bx;
        const dy = y - by;
        const min = br + BALL_R;
        const d2 = dx * dx + dy * dy;
        if (d2 >= min * min || d2 === 0) continue;
        const d = Math.sqrt(d2);
        x = bx + (dx / d) * min;
        y = by + (dy / d) * min;
        bounce(dx / d, dy / d, 1, f);
      }
      const hx = x - c.hole[0];
      const hy = y - c.hole[1];
      if (hx * hx + hy * hy < HOLE_R * HOLE_R && vx * vx + vy * vy < SINK_V * SINK_V) {
        frames.push([c.hole[0], c.hole[1]]);
        return { frames, in: true, water: false, bounces };
      }
      if (c.water?.some((r) => inside(x, y, r))) {
        frames.push([x, y]);
        return { frames, in: false, water: true, bounces };
      }
    }
    frames.push([x, y]);
  }
  return { frames, in: false, water: false, bounces };
}

export const pathMs = (p: Path) => (p.frames.length / FPS) * 1000 + (p.water ? 500 : 0);
export const finished = (b: Ball) => b.in || b.strokes >= MAX_STROKES;

function tee(players: PlayerId[], c: Course): Record<PlayerId, Ball> {
  return Object.fromEntries(
    players.map((p) => [p, { x: c.start[0], y: c.start[1], strokes: 0, shots: 0, from: c.start, v: [0, 0] as [number, number], restAt: 0, in: false }]),
  );
}

export function init(players: PlayerId[], rng: Rng, level = 1, now = 0): GolfState {
  const lvl = Math.max(0, Math.min(2, Math.round(level) || 0));
  const easy = shuffle(rng, EASY.map((_, i) => i));
  const hard = shuffle(rng, COURSES.slice(EASY.length).map((_, i) => i + EASY.length));
  const picked = lvl === 0 ? easy.slice(0, 4) : lvl === 1 ? [...easy.slice(0, 2), ...hard.slice(0, 3)] : hard.slice(0, 6);
  const courses = picked.map((i) => ({ i, flip: rng() < 0.5 }));
  return {
    level: lvl,
    players: players.slice(),
    gone: [],
    courses,
    hole: 0,
    phase: 'play',
    phaseEnd: now ? now + HOLE_MS : 0,
    balls: tee(players, courseAt(courses[0])),
    cards: Object.fromEntries(players.map((p) => [p, []])),
    points: Object.fromEntries(players.map((p) => [p, 0])),
    gained: {},
    first: null,
  };
}

export function act(s: GolfState, id: PlayerId, a: GolfAction, now = 0): GolfState | null {
  if (s.phase !== 'play' || !a || a.t !== 'shot' || a.h !== s.hole || !active(s).includes(id)) return null;
  const b = s.balls[id];
  if (finished(b) || a.n !== b.shots + 1 || now < b.restAt - SLACK_MS || (s.phaseEnd && now >= s.phaseEnd)) return null;
  if (!Array.isArray(a.v) || !Number.isFinite(a.v[0]) || !Number.isFinite(a.v[1])) return null;
  const v = clampVec(a.v[0], a.v[1], MAX_V);
  if (v[0] * v[0] + v[1] * v[1] < 9) return null;
  const from: [number, number] = [b.x, b.y];
  const path = simulate(currentCourse(s), from, v);
  const end = path.water ? from : path.frames[path.frames.length - 1];
  const ball: Ball = {
    x: end[0],
    y: end[1],
    strokes: Math.min(MAX_STROKES, b.strokes + 1 + (path.water ? 1 : 0)),
    shots: a.n,
    from,
    v,
    restAt: now + pathMs(path),
    in: path.in,
  };
  return { ...s, balls: { ...s.balls, [id]: ball } };
}

function closeHole(s: GolfState, now: number): GolfState {
  const ids = active(s);
  const inIds = ids.filter((p) => s.balls[p].in).sort((a, b) => s.balls[a].restAt - s.balls[b].restAt);
  const first = inIds[0] ?? null;
  const gained: Record<PlayerId, number> = {};
  const points = { ...s.points };
  const cards = { ...s.cards };
  for (const p of ids) {
    const b = s.balls[p];
    gained[p] = b.in ? POINTS[b.strokes - 1] + (p === first ? FIRST_BONUS : 0) : 0;
    points[p] += gained[p];
    cards[p] = [...cards[p], b.in ? b.strokes : 0];
  }
  const last = s.hole >= s.courses.length - 1;
  return { ...s, gained, points, cards, first, phase: last ? 'over' : 'score', phaseEnd: last ? 0 : now + SCORE_MS };
}

export function tick(s: GolfState, now: number): GolfState {
  if (s.phase === 'over') return s;
  if (!s.phaseEnd) return { ...s, phaseEnd: now + (s.phase === 'play' ? HOLE_MS : SCORE_MS) };
  if (s.phase === 'play') {
    const balls = active(s).map((p) => s.balls[p]);
    const resting = balls.every((b) => now >= b.restAt + 700);
    // Balls still rolling at the bell may finish their roll.
    return resting && (now >= s.phaseEnd || balls.every(finished)) ? closeHole(s, now) : s;
  }
  if (now < s.phaseEnd) return s;
  const hole = s.hole + 1;
  return { ...s, hole, phase: 'play', phaseEnd: now + HOLE_MS, balls: tee(s.players, courseAt(s.courses[hole])), gained: {}, first: null };
}

export function drop(s: GolfState, id: PlayerId): GolfState {
  if (s.gone.includes(id) || !s.players.includes(id)) return s;
  const t: GolfState = { ...s, gone: [...s.gone, id] };
  return t.phase !== 'over' && active(t).length < 2 ? { ...t, phase: 'over', phaseEnd: 0 } : t;
}

export function result(s: GolfState): GameResult | null {
  if (s.phase !== 'over') return null;
  return rankByScore(active(s), s.points, s.gone);
}
