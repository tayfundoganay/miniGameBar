import { createRng } from '../../core/rng';

/**
 * Çift Direksiyon: two cars at once, one per hand. Each car has two lanes and
 * a tap switches lanes. Catch the stars, dodge the barrels. Every car meets one
 * thing at a time, so a perfect run is always possible.
 */

export const W = 100;
export const H = 125;
export const LANE = W / 4;
/** Height of the cars on the screen. */
export const CAR_Y = 106;
export const STEP = 1 / 120;
export const LIVES = 3;
export const DURATION = 90;
export const GHOST_SEC = 1.1;
/** Seconds to change lanes. */
const SWITCH = 0.12;
const RAMP = 70;
/** A swerving thing changes lanes between these distances from the car. */
const SWERVE_FROM = 74;
const SWERVE_TO = 50;
export const MAX_MULT = 5;
/** Stars in a row for each step of the multiplier. */
export const STREAK = 10;

export const LEVELS = [
  { v0: 44, v1: 74, gap: 50, swerve: 0 },
  { v0: 56, v1: 94, gap: 47, swerve: 0.18 },
  { v0: 66, v1: 112, gap: 45, swerve: 0.35 },
];
const rules = (level: number) => LEVELS[level] ?? LEVELS[1];

export const speedAt = (t: number, level: number) => {
  const L = rules(level);
  return L.v0 + (L.v1 - L.v0) * Math.min(1, t / RAMP);
};

export interface Thing {
  /** Distance travelled when it reaches the car. */
  at: number;
  /** Lane it ends up in: 0 or 1. */
  lane: number;
  star: boolean;
  /** Starts in the other lane and changes over on the way. */
  swerve: boolean;
}

/** The i-th thing on a side (0 = left car, 1 = right car); the same for everyone. */
export function thingAt(seed: number, side: number, i: number, level: number): Thing {
  const L = rules(level);
  const rng = createRng((seed ^ Math.imul(i * 2 + side + 1, 0x9e3779b1)) >>> 0);
  return {
    // The two sides are half a step apart, with some play so there is no rhythm to rely on.
    at: 110 + (i + side * 0.5) * L.gap + rng() * L.gap * 0.25,
    lane: rng() < 0.5 ? 0 : 1,
    star: rng() < 0.52,
    swerve: i > 5 && rng() < L.swerve,
  };
}

/** Position across the side (0 = left lane, 1 = right lane) at `dist` before the car. */
export function crossAt(th: Thing, dist: number): number {
  if (!th.swerve) return th.lane;
  const k = Math.max(0, Math.min(1, (SWERVE_FROM - dist) / (SWERVE_FROM - SWERVE_TO)));
  return th.lane === 1 ? k : 1 - k;
}

export interface Drive {
  z: number;
  t: number;
  /** Lane each car is heading for. */
  lane: [number, number];
  /** Where each car is between its two lanes, 0-1. */
  x: [number, number];
  /** Next thing on each side. */
  next: [number, number];
  score: number;
  streak: number;
  lives: number;
  ghost: number;
  dead: boolean;
  /** What happened last, for effects. `n` counts up. */
  last: { n: number; side: number; kind: 'star' | 'miss' | 'crash' };
}

export const init = (): Drive => ({
  z: 0,
  t: 0,
  lane: [0, 1],
  x: [0, 1],
  next: [0, 0],
  score: 0,
  streak: 0,
  lives: LIVES,
  ghost: 0,
  dead: false,
  last: { n: 0, side: 0, kind: 'miss' },
});

export const multOf = (streak: number) => Math.min(MAX_MULT, 1 + Math.floor(streak / STREAK));

/** Sends a car to its other lane. */
export function toggle(d: Drive, side: 0 | 1): Drive {
  if (d.dead) return d;
  const lane: [number, number] = [...d.lane];
  lane[side] = 1 - lane[side];
  return { ...d, lane };
}

export function step(d: Drive, seed: number, level: number): Drive {
  if (d.dead) return d;
  const n: Drive = { ...d, t: d.t + STEP, ghost: Math.max(0, d.ghost - STEP), x: [...d.x], next: [...d.next] };
  n.z += speedAt(n.t, level) * STEP;
  for (const side of [0, 1] as const) {
    const to = n.lane[side];
    const move = STEP / SWITCH;
    n.x[side] = Math.abs(to - n.x[side]) <= move ? to : n.x[side] + Math.sign(to - n.x[side]) * move;
    const th = thingAt(seed, side, n.next[side], level);
    if (n.z < th.at) continue;
    n.next[side]++;
    const hit = Math.abs(n.x[side] - th.lane) < 0.55;
    if (th.star && hit) {
      n.score += multOf(n.streak);
      n.streak++;
      n.last = { n: n.last.n + 1, side, kind: 'star' };
    } else if (th.star) {
      n.streak = 0;
      n.last = { n: n.last.n + 1, side, kind: 'miss' };
    } else if (hit && n.ghost <= 0) {
      n.streak = 0;
      n.lives--;
      n.ghost = GHOST_SEC;
      n.dead = n.lives <= 0;
      n.last = { n: n.last.n + 1, side, kind: 'crash' };
    }
  }
  return n;
}

/** Every thing on the road being a star at the top multiplier is out of reach for anyone. */
export const maxScore = (level: number) => Math.ceil((2 * rules(level).v1 * DURATION * MAX_MULT) / rules(level).gap);
