import { createRng, randInt, type Rng } from '../../core/rng';

/**
 * Girdap: walls close in on the centre from six sides and you circle around it.
 * Slip through the open sides. Gets faster and faster. The course is built so
 * that every wall can be reached in time, even at top speed.
 */

export const SIDES = 6;
export const SECTOR = (Math.PI * 2) / SIDES;
/** Distance of the player from the centre; the world is 100 × 100 with the centre at 50, 50. */
export const PR = 14;
/** Wall thickness. */
export const T = 6;
export const STEP = 1 / 120;
/** How fast the player circles, radians per second. */
export const TURN = 6;
export const LIVES = 3;
export const DURATION = 90;
export const GHOST_SEC = 1.3;
/** Seconds until top speed. */
const RAMP = 65;
/** The first walls are half open, to get the feel of turning. */
const WARM_UP = 4;
/** Clipping a wall by less than this (radians) slides you into the gap instead. */
const NUDGE = 0.09;

export const LEVELS = [
  { v0: 32, v1: 56, slack: 1.7, minGap: 20 },
  { v0: 42, v1: 72, slack: 1.45, minGap: 18 },
  { v0: 52, v1: 86, slack: 1.25, minGap: 16 },
];
const rules = (level: number) => LEVELS[level] ?? LEVELS[1];

export const speedAt = (t: number, level: number) => {
  const L = rules(level);
  return L.v0 + (L.v1 - L.v0) * Math.min(1, t / RAMP);
};

export interface Ring {
  /** Distance travelled when its inner edge reaches the player. */
  at: number;
  /** Which of the six sides are closed. */
  shut: boolean[];
}

const mod = (n: number, m: number) => ((n % m) + m) % m;
const sideGap = (a: number, b: number) => Math.min(mod(a - b, SIDES), mod(b - a, SIDES));
const withOpen = (...open: number[]) => Array.from({ length: SIDES }, (_, i) => !open.some((o) => mod(o, SIDES) === i));

/** A handful of walls that belong together. */
function pattern(rng: Rng, level: number, warmUp: boolean): boolean[][] {
  const s = randInt(rng, 0, SIDES - 1);
  const turn = rng() < 0.5 ? 1 : -1;
  switch (warmUp ? 2 : randInt(rng, 0, level === 0 ? 4 : 6)) {
    case 0: // one way out
      return [withOpen(s)];
    case 1: // two opposite ways out, twice
      return [withOpen(s, s + 3), withOpen(s + 1, s + 4)];
    case 2: // half the circle
      return [withOpen(s, s + 1, s + 2), withOpen(s + 3, s + 4, s + 5)];
    case 3: // spiral
      return Array.from({ length: 4 + level }, (_, i) => withOpen(s + turn * i));
    case 4: // every other side
      return [withOpen(s, s + 2, s + 4), withOpen(s + 1, s + 3, s + 5), withOpen(s, s + 2, s + 4)];
    case 5: // there and back
      return [withOpen(s), withOpen(s + 2 * turn), withOpen(s)];
    default: // all the way across
      return [withOpen(s), withOpen(s + 3), withOpen(s)];
  }
}

/** Every wall of a round; the same for everyone. */
export function course(seed: number, level: number): Ring[] {
  const L = rules(level);
  const rng = createRng(seed);
  const out: Ring[] = [];
  const perSide = (SECTOR / TURN) * L.v1 * L.slack;
  let at = 70;
  let prev: boolean[] = Array(SIDES).fill(false);
  while (at < L.v1 * DURATION + 200) {
    for (const shut of pattern(rng, level, out.length < WARM_UP)) {
      // The longest way anyone might have to go from the last gap to a new one.
      let need = 0;
      for (let a = 0; a < SIDES; a++) {
        if (prev[a]) continue;
        let best = SIDES;
        for (let b = 0; b < SIDES; b++) if (!shut[b]) best = Math.min(best, sideGap(a, b));
        need = Math.max(need, best);
      }
      if (out.length) at += T + Math.max(L.minGap, need * perSide);
      out.push({ at, shut });
      prev = shut;
    }
  }
  return out;
}

export interface Whirl {
  /** Angle of the player, clockwise on the screen. */
  a: number;
  /** Distance travelled. */
  z: number;
  t: number;
  /** First wall that has not passed yet. */
  next: number;
  score: number;
  lives: number;
  ghost: number;
  /** The wall being passed was hit (or passed as a ghost): no point for it. */
  spoiled: boolean;
  dead: boolean;
}

export const init = (): Whirl => ({ a: -Math.PI / 2, z: 0, t: 0, next: 0, score: 0, lives: LIVES, ghost: 0, spoiled: false, dead: false });

export const sideOf = (a: number) => Math.floor(mod(a, Math.PI * 2) / SECTOR) % SIDES;

/** One fixed step; `dir` is -1, 0 or 1 (clockwise). */
export function step(w: Whirl, rings: Ring[], level: number, dir: number): Whirl {
  if (w.dead) return w;
  const n: Whirl = { ...w, t: w.t + STEP, ghost: Math.max(0, w.ghost - STEP) };
  n.z += speedAt(n.t, level) * STEP;
  const ring = rings[n.next];
  const closed = (a: number) => !!ring && ring.shut[sideOf(a)];
  const turned = w.a + dir * TURN * STEP;
  // Between two walls the sides only stop you, they do not hurt.
  const inside = ring && w.z >= ring.at && w.z <= ring.at + T;
  if (!(inside && n.ghost <= 0 && closed(turned) && !closed(w.a))) n.a = turned;
  if (!ring) return n;
  if (w.z < ring.at && n.z >= ring.at) {
    n.spoiled = n.ghost > 0;
    if (closed(n.a) && n.ghost <= 0) {
      const slip = [NUDGE, -NUDGE].find((d) => !closed(n.a + d));
      if (slip !== undefined) n.a += slip;
      else {
        n.lives--;
        n.ghost = GHOST_SEC;
        n.spoiled = true;
        n.dead = n.lives <= 0;
      }
    }
  }
  if (n.z > ring.at + T) {
    n.next++;
    if (!n.spoiled) n.score++;
  }
  return n;
}

/** No one can pass more walls than the tightest course holds. */
export const maxScore = (level: number) => Math.ceil((rules(level).v1 * DURATION) / (T + rules(level).minGap));
