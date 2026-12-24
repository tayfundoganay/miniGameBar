import { createRng, randInt } from '../../core/rng';
import { NIGHTMARE } from '../../core/types';

/** Tiles on the 3×3 board. */
export const TILE_COUNT = 9;
export const START_LENGTH = 3;
export const LIVES = 3;

/**
 * The first `length` steps of the chain for `seed`. Every chain is a prefix of
 * the longer ones, so the chain only grows by one tile per round, and everyone in
 * the room gets the same chain. The same tile never lights twice in a row.
 */
export function chain(seed: number, length: number): number[] {
  const rng = createRng(seed ^ 0x5bd1e995);
  const out: number[] = [];
  for (let i = 0; i < length; i++) {
    if (i === 0) {
      out.push(randInt(rng, 0, TILE_COUNT - 1));
      continue;
    }
    // Pick among the 8 other tiles, so the previous one is never repeated.
    const t = randInt(rng, 0, TILE_COUNT - 2);
    out.push(t >= out[i - 1] ? t + 1 : t);
  }
  return out;
}

export interface Timing {
  /** How long each tile stays lit during playback. */
  onMs: number;
  /** Dark pause between two lit tiles. */
  gapMs: number;
}

/** Playback speed per room level (Çaylak/Usta/Efsane/Kâbus): multiplier on every duration. */
const SPEED = [1.4, 1, 0.7, 0.8];

/** Playback gets faster as the chain grows, down to a floor. Slower at Çaylak, faster at Efsane. */
export function timing(length: number, level = 1): Timing {
  const extra = Math.max(0, length - START_LENGTH);
  const k = SPEED[level] ?? 1;
  return {
    onMs: Math.round(Math.max(260, 520 - extra * 30) * k),
    gapMs: Math.round(Math.max(110, 200 - extra * 10) * k),
  };
}

export interface Progress {
  /** Chain length of the current round. */
  length: number;
  /** Steps of the current round already tapped correctly in this attempt. */
  pos: number;
  /** Furthest step reached in any attempt of the current round. */
  best: number;
  lives: number;
  /** Sum of the lengths of all finished rounds. */
  banked: number;
}

export function initialProgress(): Progress {
  return { length: START_LENGTH, pos: 0, best: 0, lives: LIVES, banked: 0 };
}

/**
 * One point per chain step, counted once: finished rounds plus the furthest
 * step of the current round. Retrying a chain after a mistake never scores twice.
 */
export function scoreOf(p: Progress): number {
  return p.banked + p.best;
}

/** The tile to tap next. At Kâbus the chain is entered backwards, last tile first. */
export function expectedTile(seed: number, p: Progress, level = 1): number {
  return chain(seed, p.length)[level === NIGHTMARE ? p.length - 1 - p.pos : p.pos];
}

export type TapOutcome = 'next' | 'complete' | 'wrong' | 'gameover';

/**
 * Applies one tap. A finished round banks its chain and grows it by one tile;
 * a wrong tap costs a life and restarts the same chain from the beginning.
 */
export function tap(seed: number, p: Progress, tile: number, level = 1): { progress: Progress; outcome: TapOutcome } {
  const expected = expectedTile(seed, p, level);
  if (tile !== expected) {
    const lives = p.lives - 1;
    return { progress: { ...p, pos: 0, lives }, outcome: lives <= 0 ? 'gameover' : 'wrong' };
  }
  const pos = p.pos + 1;
  if (pos < p.length) return { progress: { ...p, pos, best: Math.max(p.best, pos) }, outcome: 'next' };
  return {
    progress: { ...p, pos: 0, best: 0, length: p.length + 1, banked: p.banked + p.length },
    outcome: 'complete',
  };
}
