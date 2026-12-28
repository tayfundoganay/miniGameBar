import { createRng, randInt, shuffle } from '../../core/rng';

/**
 * Depo: push every box onto a mark. Boxes can only be pushed, one at a time.
 * Each room is searched backwards from the finished state, so it is always
 * solvable and the fewest pushes needed are known exactly.
 */

export const DURATION = 240;
/** Boxes, room side and how many pushes the shortest solution takes, getting harder with every room. */
export const LEVELS = [
  { boxes: [2, 2, 2, 3], side: 5, min: [4, 6, 8, 9], max: [7, 10, 13, 15] },
  { boxes: [2, 2, 3, 3], side: 6, min: [8, 11, 12, 15], max: [12, 17, 19, 24] },
  { boxes: [3, 3, 3, 3], side: 6, min: [12, 14, 16, 18], max: [18, 23, 28, 36] },
];
/** Rooms with more states than this are too slow to search; another one is tried. */
const MAX_STATES = 9_000;

export interface Room {
  w: number;
  walls: boolean[];
  marks: number[];
  boxes: number[];
  player: number;
  /** Fewest pushes that solve it. */
  par: number;
}

export type Pos = Pick<Room, 'boxes' | 'player'>;

/** Steps to the four neighbours in a room `w` wide (rooms always have a wall around them). */
export const dirs = (w: number) => [-w, w, -1, 1];

/** Cells the player can walk to, with the cell before each on the shortest way. */
export function reach(w: number, walls: boolean[], boxes: number[], from: number): Map<number, number> {
  const seen = new Map([[from, from]]);
  const queue = [from];
  for (const i of queue)
    for (const d of dirs(w)) {
      const j = i + d;
      if (walls[j] || seen.has(j) || boxes.includes(j)) continue;
      seen.set(j, i);
      queue.push(j);
    }
  return seen;
}

/** One step in direction `d`; null when it is blocked. */
export function move(r: Pick<Room, 'w' | 'walls'>, p: Pos, d: number): (Pos & { pushed: boolean }) | null {
  const to = p.player + d;
  if (r.walls[to]) return null;
  if (!p.boxes.includes(to)) return { player: to, boxes: p.boxes, pushed: false };
  const beyond = to + d;
  if (r.walls[beyond] || p.boxes.includes(beyond)) return null;
  return { player: to, boxes: p.boxes.map((b) => (b === to ? beyond : b)), pushed: true };
}

export const isDone = (r: Pick<Room, 'marks'>, boxes: number[]) => boxes.every((b) => r.marks.includes(b));

/** A box in a corner that is not a mark can never be moved again. */
export function isStuck(r: Pick<Room, 'w' | 'walls' | 'marks'>, box: number): boolean {
  if (r.marks.includes(box)) return false;
  return (r.walls[box - 1] || r.walls[box + 1]) && (r.walls[box - r.w] || r.walls[box + r.w]);
}

interface State {
  boxes: number[];
  player: number;
  depth: number;
}

/** Every position reachable by pulling boxes off the marks, nearest first; null when there are too many. */
function pullAll(w: number, walls: boolean[], marks: number[]): State[] | null {
  const seen = new Set<string>();
  const out: State[] = [];
  const add = (boxes: number[], player: number, depth: number) => {
    const area = reach(w, walls, boxes, player);
    // The player's exact cell does not matter, only which part of the room they are in.
    const home = Math.min(...area.keys());
    const key = `${boxes.join()}|${home}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push({ boxes, player: home, depth });
  };
  walls.forEach((x, i) => !x && !marks.includes(i) && add([...marks].sort((a, b) => a - b), i, 0));
  for (let k = 0; k < out.length; k++) {
    if (out.length > MAX_STATES) return null;
    const s = out[k];
    const area = reach(w, walls, s.boxes, s.player);
    for (const b of s.boxes)
      for (const d of dirs(w)) {
        if (!area.has(b + d) || walls[b + 2 * d] || s.boxes.includes(b + 2 * d)) continue;
        add(s.boxes.map((x) => (x === b ? b + d : x)).sort((x, y) => x - y), b + 2 * d, s.depth + 1);
      }
  }
  return out;
}

/** The n-th room of a round. Same seed, level and n give the same room everywhere. */
export function room(seed: number, level: number, n: number): Room {
  const L = LEVELS[level] ?? LEVELS[1];
  const k = Math.min(n, L.min.length - 1);
  const rng = createRng((seed ^ Math.imul(n + 1, 0x9e3779b1)) >>> 0);
  const w = L.side + 2;
  let best: Room | null = null;
  for (let attempt = 0; attempt < 30 || !best; attempt++) {
    const walls = Array.from({ length: w * w }, (_, i) => {
      const x = i % w;
      const y = Math.floor(i / w);
      return x === 0 || y === 0 || x === w - 1 || y === w - 1 || rng() < 0.26;
    });
    const free = walls.flatMap((x, i) => (x ? [] : [i]));
    if (!free.length) continue;
    const floor = reach(w, walls, [], free[Math.floor(rng() * free.length)]);
    if (floor.size < L.side * L.side * 0.5) continue;
    free.forEach((i) => !floor.has(i) && (walls[i] = true));
    const marks = shuffle(rng, [...floor.keys()]).slice(0, L.boxes[k]);
    const all = pullAll(w, walls, marks);
    // Every box has to have work left.
    const fits = all?.filter((s) => s.depth <= L.max[k] && s.boxes.every((b) => !marks.includes(b)));
    if (!fits?.length) continue;
    const par = fits[fits.length - 1].depth;
    if (best && par <= best.par) continue;
    const hardest = fits.filter((s) => s.depth === par);
    const pick = hardest[randInt(rng, 0, hardest.length - 1)];
    best = { w, walls, marks, boxes: pick.boxes, player: pick.player, par };
    if (par >= L.min[k]) break;
  }
  return best!;
}

/** Points for a room: 4 a box, up to 4 more for few pushes. */
export function pointsFor(r: Room, pushes: number): number {
  const extra = pushes <= r.par ? 4 : pushes <= r.par * 1.25 ? 2 : pushes <= r.par * 1.6 ? 1 : 0;
  return r.boxes.length * 4 + extra;
}
