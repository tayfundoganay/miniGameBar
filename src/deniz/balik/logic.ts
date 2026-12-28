import { createRng } from '../../core/rng';

/**
 * Balık avı: the fish swims up and down the line, you hold to raise the net
 * and let go to lower it. Keep the net on the fish to reel it in; lose it for
 * too long and the line snaps. Positions go from 0 (bottom) to 1 (surface).
 */

export const STEP = 1 / 120;
const LEVELS = [
  { net: 0.3, speed: 0.5 },
  { net: 0.25, speed: 0.62 },
  { net: 0.225, speed: 0.7 },
];
const LIFT = 2.1;
const FALL = 1.7;
const REEL = 0.3;
const SLIP = 0.24;
const START = 0.3;
/** Pause between two fish. */
const WAIT = 0.9;

export interface Fishing {
  n: number;
  /** Seconds this fish has been on the line (negative while waiting for a bite). */
  t: number;
  fish: number;
  net: number;
  v: number;
  line: number;
  /** The net never left this fish: worth an extra point. */
  clean: boolean;
  score: number;
  caught: number;
  last: 'caught' | 'perfect' | 'lost' | null;
}

export const netSize = (level: number) => (LEVELS[level] ?? LEVELS[1]).net;

/** Where fish `n` wants to be during its `leg`-th dash. */
export function dash(seed: number, n: number, leg: number): number {
  if (leg < 0) return 0.35;
  const rng = createRng((seed ^ Math.imul(n * 64 + leg + 1, 0x9e3779b1)) >>> 0);
  return 0.06 + rng() * 0.88;
}

export const init = (): Fishing => ({ n: 0, t: -WAIT, fish: 0.35, net: 0.2, v: 0, line: START, clean: true, score: 0, caught: 0, last: null });

export function step(f: Fishing, seed: number, level: number, hold: boolean): Fishing {
  const size = netSize(level);
  let v = f.v + (hold ? LIFT : -FALL) * STEP;
  let net = f.net + v * STEP;
  const top = 1 - size / 2;
  // A soft bounce at both ends.
  if (net < size / 2) [net, v] = [size / 2, v < -0.35 ? -v * 0.35 : 0];
  if (net > top) [net, v] = [top, Math.min(0, v)];
  const t = f.t + STEP;
  if (t < 0) return { ...f, t, net, v };
  // Later fish dash more often and faster.
  const legSec = Math.max(0.65, 1.5 - f.n * 0.09);
  const goal = dash(seed, f.n, Math.floor(t / legSec));
  const speed = (LEVELS[level] ?? LEVELS[1]).speed * (1 + f.n * 0.07) * STEP;
  const fish = f.fish + Math.max(-speed, Math.min(speed, goal - f.fish));
  const on = Math.abs(fish - net) <= size / 2;
  // The first moment is free: nobody has the net in place yet.
  const clean = f.clean && (on || t < 0.8);
  const line = Math.min(1, f.line + (on ? REEL : t < 0.8 ? 0 : -SLIP) * STEP);
  const next = { ...f, t, net, v, fish, line, clean };
  if (line < 1 && line > 0) return next;
  const won = line >= 1;
  return {
    ...next,
    n: f.n + 1,
    t: -WAIT,
    line: START,
    clean: true,
    score: f.score + (won ? (clean ? 2 : 1) : 0),
    caught: f.caught + (won ? 1 : 0),
    last: won ? (clean ? 'perfect' : 'caught') : 'lost',
  };
}
