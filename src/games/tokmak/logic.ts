import { createRng } from '../../core/rng';

/** Round length; the pop-up schedule is built for it. */
export const DURATION_SEC = 45;

export const HOLES = 9;
export type MoleKind = 'mole' | 'gold' | 'bomb';

export interface Pop {
  /** Index in the schedule, used as an id. */
  id: number;
  hole: number;
  kind: MoleKind;
  /** Ms after the start when it pops up, and how long it stays. */
  at: number;
  stay: number;
}

export const POINTS: Record<MoleKind, number> = { mole: 1, gold: 3, bomb: -3 };

/** Per level: gap between pops (start → end of round), stay time (start → end), bomb chance. */
const LEVELS = [
  { gap: [900, 550], stay: [1300, 900], bomb: 0.1 },
  { gap: [750, 420], stay: [1100, 700], bomb: 0.15 },
  { gap: [600, 340], stay: [900, 560], bomb: 0.2 },
  { gap: [600, 340], stay: [900, 560], bomb: 0.3 },
];

/**
 * The whole round's pop-ups for `seed`: the same moles at the same times for everyone.
 * Pops speed up over the round, and two never share a hole at the same time.
 */
export function schedule(seed: number, durationMs: number, level = 1): Pop[] {
  const cfg = LEVELS[level] ?? LEVELS[1];
  const rng = createRng((seed ^ 0x51ed270b) >>> 0);
  const busyUntil = new Array<number>(HOLES).fill(0);
  const out: Pop[] = [];
  let at = 600;
  while (at < durationMs - 300) {
    const p = at / durationMs;
    const stay = Math.round(cfg.stay[0] + (cfg.stay[1] - cfg.stay[0]) * p);
    const free = busyUntil.map((u, i) => (u <= at ? i : -1)).filter((i) => i >= 0);
    if (free.length) {
      const hole = free[Math.floor(rng() * free.length)];
      const r = rng();
      const kind: MoleKind = r < cfg.bomb ? 'bomb' : r < cfg.bomb + 0.12 ? 'gold' : 'mole';
      // Gold moles duck quicker.
      const s = kind === 'gold' ? Math.round(stay * 0.65) : stay;
      out.push({ id: out.length, hole, kind, at, stay: s });
      busyUntil[hole] = at + s + 150;
    }
    at += Math.round((cfg.gap[0] + (cfg.gap[1] - cfg.gap[0]) * p) * (0.7 + rng() * 0.6));
  }
  return out;
}

/** Pops that are up at time `t` (ms since start). */
export function upAt(pops: Pop[], t: number): Pop[] {
  return pops.filter((p) => t >= p.at && t < p.at + p.stay);
}

/** Running score: bombs take points away, but never below zero. */
export function addPoints(score: number, kind: MoleKind): number {
  return Math.max(0, score + POINTS[kind]);
}

/** Highest score a round could give: every mole and gold hit, no bombs. */
export function bestScore(pops: Pop[]): number {
  return pops.reduce((s, p) => s + Math.max(0, POINTS[p.kind]), 0);
}
