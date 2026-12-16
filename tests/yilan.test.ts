import { describe, expect, it } from 'vitest';
import { SIZE, init, placeFood, step, tickMs, type SnakeState } from '../src/games/yilan/logic';

describe('Yılan Koşusu', () => {
  it('moves forward and ignores a reverse turn', () => {
    const s = step(init(1), 1, 'left');
    expect(s.dir).toBe('right');
    expect(s.body[0]).toEqual([5, Math.floor(SIZE / 2)]);
    expect(s.body).toHaveLength(3);
  });

  it('eats, grows, scores and places the next food deterministically', () => {
    const base = init(7);
    const s0: SnakeState = { ...base, food: [5, base.body[0][1]] };
    const s = step(s0, 7);
    expect(s.score).toBe(1);
    expect(s.body).toHaveLength(4);
    expect(s.food).toEqual(placeFood(7, 1, s.body));
  });

  it('dies on walls and on its own body, but may follow its tail', () => {
    let s = init(3);
    for (let i = 0; i < SIZE && !s.dead; i++) s = step(s, 3, 'up');
    expect(s.dead).toBe(true);

    // A 4-long snake curled in a square can move into the cell its tail leaves.
    const loop: SnakeState = { ...init(3), body: [[5, 5], [5, 6], [4, 6], [4, 5]], dir: 'up', food: [0, 0] };
    expect(step(loop, 3, 'left').dead).toBe(false);
    const long: SnakeState = { ...loop, body: [[5, 5], [5, 6], [4, 6], [4, 5], [4, 4]] };
    expect(step(long, 3, 'left').dead).toBe(true);
  });

  it('never places food on the snake', () => {
    const body = Array.from({ length: SIZE * SIZE - 1 }, (_, i) => [i % SIZE, Math.floor(i / SIZE)] as [number, number]);
    expect(placeFood(9, 4, body)).toEqual([SIZE - 1, SIZE - 1]);
  });

  it('speeds up but has a floor', () => {
    expect(tickMs(10)).toBeLessThan(tickMs(0));
    expect(tickMs(1000)).toBe(65);
  });
});
