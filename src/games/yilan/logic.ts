import { createRng } from '../../core/rng';

export const SIZE = 18;
export type Dir = 'up' | 'down' | 'left' | 'right';
export type Cell = [number, number];

export interface SnakeState {
  /** Head first. */
  body: Cell[];
  dir: Dir;
  food: Cell;
  /** How many foods have been placed so far (drives the seeded food sequence). */
  foodIndex: number;
  score: number;
  dead: boolean;
}

const DELTA: Record<Dir, Cell> = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
const OPPOSITE: Record<Dir, Dir> = { up: 'down', down: 'up', left: 'right', right: 'left' };

const occupied = (body: Cell[], [x, y]: Cell) => body.some(([bx, by]) => bx === x && by === y);

/**
 * Food `index` for `seed`. Everyone gets the same candidate sequence; if a
 * candidate is under the snake, the next free cell in reading order is used.
 */
export function placeFood(seed: number, index: number, body: Cell[]): Cell {
  const rng = createRng((seed ^ Math.imul(index + 3, 0x27d4eb2d)) >>> 0);
  const start = Math.floor(rng() * SIZE * SIZE);
  for (let k = 0; k < SIZE * SIZE; k++) {
    const i = (start + k) % (SIZE * SIZE);
    const cell: Cell = [i % SIZE, Math.floor(i / SIZE)];
    if (!occupied(body, cell)) return cell;
  }
  return [-1, -1];
}

export function init(seed: number): SnakeState {
  const mid = Math.floor(SIZE / 2);
  const body: Cell[] = [
    [4, mid],
    [3, mid],
    [2, mid],
  ];
  return { body, dir: 'right', food: placeFood(seed, 0, body), foodIndex: 1, score: 0, dead: false };
}

/** Whether `next` is a legal turn from the current heading (no reversing into yourself). */
export function canTurn(current: Dir, next: Dir): boolean {
  return next !== OPPOSITE[current];
}

/** Advances one tick in direction `dir` (falls back to the current one if it would reverse). */
export function step(state: SnakeState, seed: number, dir: Dir = state.dir): SnakeState {
  if (state.dead) return state;
  const heading = canTurn(state.dir, dir) ? dir : state.dir;
  const [dx, dy] = DELTA[heading];
  const [hx, hy] = state.body[0];
  const head: Cell = [hx + dx, hy + dy];
  const eats = head[0] === state.food[0] && head[1] === state.food[1];
  // The tail moves away this tick unless we grow, so it is safe to enter.
  const rest = eats ? state.body : state.body.slice(0, -1);
  const hitsWall = head[0] < 0 || head[1] < 0 || head[0] >= SIZE || head[1] >= SIZE;
  if (hitsWall || occupied(rest, head)) return { ...state, dir: heading, dead: true };
  const body = [head, ...rest];
  if (!eats) return { ...state, body, dir: heading };
  return {
    ...state,
    body,
    dir: heading,
    score: state.score + 1,
    food: placeFood(seed, state.foodIndex, body),
    foodIndex: state.foodIndex + 1,
  };
}

/** Speed per room level (Çaylak/Usta/Efsane): start tick, speed-up per food, fastest tick. */
const SPEEDS = [
  { start: 170, perFood: 3, min: 95 },
  { start: 140, perFood: 4, min: 65 },
  { start: 110, perFood: 4, min: 50 },
];

/** Tick length in ms: speeds up as the snake grows. */
export function tickMs(score: number, level = 1): number {
  const s = SPEEDS[level] ?? SPEEDS[1];
  return Math.max(s.min, s.start - score * s.perFood);
}
