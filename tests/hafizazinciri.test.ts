import { describe, expect, it } from 'vitest';
import {
  LIVES,
  START_LENGTH,
  TILE_COUNT,
  chain,
  initialProgress,
  scoreOf,
  tap,
  timing,
  type Progress,
} from '../src/games/hafizazinciri/logic';

function play(seed: number, p: Progress, tiles: number[]) {
  let progress = p;
  const outcomes: string[] = [];
  for (const t of tiles) {
    const r = tap(seed, progress, t);
    progress = r.progress;
    outcomes.push(r.outcome);
  }
  return { progress, outcomes };
}

describe('Hafıza Zinciri', () => {
  it('builds the same growing chain for everyone, without repeating a tile back to back', () => {
    for (let seed = 0; seed < 300; seed++) {
      const long = chain(seed, 40);
      expect(chain(seed, 40)).toEqual(long);
      expect(chain(seed, 7)).toEqual(long.slice(0, 7));
      for (let i = 0; i < long.length; i++) {
        expect(long[i]).toBeGreaterThanOrEqual(0);
        expect(long[i]).toBeLessThan(TILE_COUNT);
        if (i > 0) expect(long[i]).not.toBe(long[i - 1]);
      }
    }
    expect(chain(1, 10)).not.toEqual(chain(2, 10));
  });

  it('uses every tile', () => {
    const seen = new Set<number>();
    for (let seed = 0; seed < 50; seed++) chain(seed, 20).forEach((t) => seen.add(t));
    expect(seen.size).toBe(TILE_COUNT);
  });

  it('grows the chain and banks its length when a round is finished', () => {
    const seed = 42;
    const { progress, outcomes } = play(seed, initialProgress(), chain(seed, START_LENGTH));
    expect(outcomes).toEqual(['next', 'next', 'complete']);
    expect(progress).toMatchObject({ length: START_LENGTH + 1, pos: 0, banked: START_LENGTH, lives: LIVES });
    expect(scoreOf(progress)).toBe(START_LENGTH);
  });

  it('costs a life and restarts the same chain on a wrong tap, scoring each step only once', () => {
    const seed = 9;
    const steps = chain(seed, START_LENGTH);
    const wrong = (steps[2] + 1) % TILE_COUNT;
    let { progress, outcomes } = play(seed, initialProgress(), [steps[0], steps[1], wrong]);
    expect(outcomes).toEqual(['next', 'next', 'wrong']);
    expect(progress).toMatchObject({ length: START_LENGTH, pos: 0, lives: LIVES - 1 });
    expect(scoreOf(progress)).toBe(2);
    // Replaying the first steps does not add points again.
    ({ progress } = play(seed, progress, [steps[0], steps[1]]));
    expect(scoreOf(progress)).toBe(2);
    ({ progress } = play(seed, progress, [steps[2]]));
    expect(scoreOf(progress)).toBe(START_LENGTH);
  });

  it('ends the game when the last life is lost', () => {
    const seed = 5;
    const bad = (chain(seed, 1)[0] + 1) % TILE_COUNT;
    const { outcomes, progress } = play(seed, initialProgress(), Array(LIVES).fill(bad));
    expect(outcomes).toEqual([...Array(LIVES - 1).fill('wrong'), 'gameover']);
    expect(progress.lives).toBe(0);
  });

  it('speeds up playback as the chain grows, with a floor', () => {
    expect(timing(START_LENGTH + 4).onMs).toBeLessThan(timing(START_LENGTH).onMs);
    expect(timing(100).onMs).toBeGreaterThanOrEqual(250);
    expect(timing(100).gapMs).toBeGreaterThanOrEqual(100);
  });
});
