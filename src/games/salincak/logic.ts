import { createRng } from '../../core/rng';

/**
 * Salıncak: a monkey swings from hook to hook. Hold to grab the marked hook,
 * let go to fly. One button, everything is about when to let go. Score is the
 * distance plus bananas; falling costs one of three lives.
 */

export const W = 120;
export const H = 110;
/** The monkey stays at this screen x; the world scrolls. */
export const VIEW_X = 34;
export const R = 4;
export const LIVES = 3;
export const STEP = 1 / 120;
const GRAVITY = 150;
const MIN_ROPE = 16;
const MAX_V = 150;
/** Air drag per second. */
const DRAG = 0.22;
export const GHOST_SEC = 1.2;
export const BANANA = 5;

export const LEVELS = [
  { gap: 36, jitter: 4, reach: 62, snap: 0 },
  { gap: 43, jitter: 8, reach: 56, snap: 0 },
  // Efsane: ropes snap after a while, so you cannot wait for the perfect swing.
  { gap: 46, jitter: 10, reach: 54, snap: 1.8 },
];
const rules = (level: number) => LEVELS[level] ?? LEVELS[1];

export interface Monkey {
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Hook held right now, or -1. */
  hook: number;
  rope: number;
  held: number;
  /** Furthest x reached. */
  far: number;
  bananas: number;
  /** Next banana that can still be picked up. */
  eaten: number[];
  lives: number;
  ghost: number;
  started: boolean;
  dead: boolean;
}

/** Position of hook `i`; the same for everyone. */
export function hookAt(seed: number, i: number, level: number): [number, number] {
  const L = rules(level);
  if (i <= 0) return [VIEW_X + 14, 26];
  const rng = createRng((seed ^ Math.imul(i + 1, 0x9e3779b1)) >>> 0);
  return [VIEW_X + 14 + i * L.gap + (rng() - 0.5) * 2 * L.jitter, 16 + rng() * (level === 0 ? 16 : 24)];
}

/** A banana hangs low between some hooks: a deeper, riskier swing. */
export function bananaAt(seed: number, i: number, level: number): [number, number] | null {
  if (i < 1) return null;
  const rng = createRng((seed ^ Math.imul(i + 7, 0x85ebca6b)) >>> 0);
  if (rng() < 0.4) return null;
  const [ax] = hookAt(seed, i, level);
  const [bx] = hookAt(seed, i + 1, level);
  return [(ax + bx) / 2, 46 + rng() * 34];
}

export const init = (): Monkey => ({
  x: VIEW_X,
  y: 48,
  vx: 0,
  vy: 0,
  hook: -1,
  rope: 0,
  held: 0,
  far: VIEW_X,
  bananas: 0,
  eaten: [],
  lives: LIVES,
  ghost: 0,
  started: false,
  dead: false,
});

/** Hook the monkey would grab now: the best one ahead and in reach. */
export function targetHook(m: Pick<Monkey, 'x' | 'y'>, seed: number, level: number): number {
  const guess = Math.floor((m.x - VIEW_X - 14) / rules(level).gap);
  let best = -1;
  let cost = Infinity;
  for (let i = Math.max(0, guess - 1); i <= guess + 4; i++) {
    const [hx, hy] = hookAt(seed, i, level);
    const d = Math.hypot(hx - m.x, hy - m.y);
    if (d > rules(level).reach || hy > m.y - 6 || hx < m.x - 6) continue;
    // Aim for a hook a bit ahead: enough room to swing, not too far.
    const c = Math.abs(hx - (m.x + 24));
    if (c < cost) {
      cost = c;
      best = i;
    }
  }
  return best;
}

export const meters = (m: Monkey) => Math.max(0, Math.floor((m.far - VIEW_X) / 10));
export const scoreOf = (m: Monkey) => meters(m) + m.bananas * BANANA;

/** One fixed step; `hold` = button is down, `press` = it went down since the last step. */
export function step(m: Monkey, seed: number, level: number, hold: boolean): Monkey {
  if (m.dead || (!m.started && !hold)) return m;
  const n: Monkey = { ...m, started: true, ghost: Math.max(0, m.ghost - STEP) };
  const snap = rules(level).snap;
  if (!hold) {
    if (n.hook >= 0) {
      // A real swing, let go on the way up, is rewarded; nervous tapping is not.
      if (n.held > 0.3 && n.vx > 0 && n.vy < 0) {
        n.vx *= 1.08;
        n.vy = n.vy * 1.08 - 6;
      }
    }
    n.hook = -1;
    n.held = 0;
  } else if (n.hook < 0 && n.held >= 0) {
    const i = targetHook(n, seed, level);
    if (i >= 0) {
      const [hx, hy] = hookAt(seed, i, level);
      n.hook = i;
      n.rope = Math.max(MIN_ROPE, Math.hypot(hx - n.x, hy - n.y));
      n.held = 0;
    }
  }
  n.vy += GRAVITY * STEP;
  if (n.hook >= 0) {
    n.held += STEP;
    const [hx, hy] = hookAt(seed, n.hook, level);
    // Reel in a little: faster swings, and no dragging through the floor.
    n.rope = Math.max(MIN_ROPE, n.rope - 14 * STEP);
    const maxRope = H - 14 - hy;
    if (n.rope > maxRope) n.rope = Math.max(maxRope, n.rope - 60 * STEP);
    // Pump in the direction of the swing, forward a bit stronger.
    n.vx += (n.vx >= 0 ? 30 : -12) * STEP;
    n.x += n.vx * STEP;
    n.y += n.vy * STEP;
    const dx = n.x - hx;
    const dy = n.y - hy;
    const d = Math.hypot(dx, dy) || 1;
    if (d > n.rope) {
      const ux = dx / d;
      const uy = dy / d;
      n.x = hx + ux * n.rope;
      n.y = hy + uy * n.rope;
      const out = n.vx * ux + n.vy * uy;
      if (out > 0) {
        n.vx -= out * ux;
        n.vy -= out * uy;
      }
    }
    if (snap && n.held > snap) {
      n.hook = -1;
      n.held = -1; // must let go before grabbing again
    }
  } else {
    n.x += n.vx * STEP;
    n.y += n.vy * STEP;
  }
  n.vx *= 1 - DRAG * STEP;
  const v = Math.hypot(n.vx, n.vy);
  if (v > MAX_V) {
    n.vx *= MAX_V / v;
    n.vy *= MAX_V / v;
  }
  if (n.y < R) {
    n.y = R;
    n.vy = Math.max(0, n.vy);
  }
  n.far = Math.max(n.far, n.x);
  const near = Math.floor((n.x - VIEW_X - 14) / rules(level).gap);
  for (let i = Math.max(1, near - 1); i <= near + 1; i++) {
    const b = bananaAt(seed, i, level);
    if (b && !n.eaten.includes(i) && Math.hypot(b[0] - n.x, b[1] - n.y) < R + 5) {
      n.eaten = [...n.eaten.slice(-6), i];
      n.bananas++;
    }
  }
  return n.y > H + R * 2 ? fall(n, seed, level) : n;
}

/** Lose a life; the monkey comes back in mid-air before the last hook it reached. */
export function fall(m: Monkey, seed: number, level: number): Monkey {
  const lives = m.lives - 1;
  if (lives <= 0) return { ...m, lives: 0, dead: true, hook: -1 };
  const i = Math.max(0, Math.floor((m.far - VIEW_X - 14) / rules(level).gap));
  const [hx, hy] = hookAt(seed, i, level);
  return { ...m, lives, x: Math.max(VIEW_X, hx - 16), y: hy + 24, vx: 20, vy: -45, hook: -1, held: 0, ghost: GHOST_SEC };
}

/** Best believable score in `sec` seconds. */
export const maxScore = (sec: number, level: number) => Math.ceil((sec * MAX_V) / 10) + Math.ceil((sec * MAX_V) / rules(level).gap) * BANANA;
