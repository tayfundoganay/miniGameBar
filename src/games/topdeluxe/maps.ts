import { createRng, randInt, shuffle, type Rng } from '../../core/rng';
import type { ModeId } from './modes';
import { CELL, COLS, H, ROWS, SEA, W, clamp, fly, supportY, trim, type Cannon, type Cell, type World } from './physics';

/** Random maps. Both halves are mirror images, so no team gets the better side. */

export interface GameMap {
  cols: string[];
  /** Cannon places of the left team, back to front; the right team has the mirror image. */
  xs: number[];
  hole: [number, number] | null;
}

const HALF = COLS / 2;
type Grid = Cell[][];

/** Smooth random hills. */
function waves(rng: Rng, size: number): (x: number) => number {
  const w = [0, 1, 2].map(() => ({ a: size * (0.35 + rng() * 0.65), f: 0.02 + rng() * 0.06, p: rng() * Math.PI * 2 }));
  return (x) => w.reduce((s, { a, f, p }) => s + a * Math.sin(x * f + p), 0);
}
const bump = (x: number, at: number, width: number) => Math.exp(-(((x - at) / width) ** 2));

/** Cannon places for one team, spread out with a little luck. Always the middle of a cube. */
function places(rng: Rng, n: number): number[] {
  if (n <= 1) return [randInt(rng, 9, 27) * CELL + 1];
  const gap = 54 / (n - 1);
  const loose = Math.min(4, Math.floor((gap - 14) / 4));
  return Array.from({ length: n }, (_, i) => Math.floor((14 + i * gap + randInt(rng, -loose, loose)) / CELL) * CELL + 1);
}

function fill(g: Grid, c: number, from: number, to: number, cell: Cell) {
  if (c < 0 || c >= HALF) return;
  for (let r = Math.max(0, from); r < Math.min(ROWS, to); r++) g[c][r] = cell;
}
const rowsOf = (y: number) => clamp(Math.round(y / CELL), 1, ROWS - 1);

/** Ground up to `height(x)` in every column. */
function hills(g: Grid, height: (x: number) => number, min: number, max: number) {
  for (let c = 0; c < HALF; c++) fill(g, c, 0, rowsOf(clamp(height((c + 0.5) * CELL), min, max)), 'd');
}

/** Levels the ground under every cannon and clears the air above it. */
function flatten(g: Grid, xs: number[]) {
  for (const x of xs) {
    const m = Math.floor(x / CELL);
    let top = 0;
    for (let r = 0; r < ROWS - 8 && g[m][r] !== '.'; r++) top = r + 1;
    top = clamp(top, 2, ROWS - 12);
    for (let c = m - 2; c <= m + 2; c++) {
      fill(g, c, 0, top, 'd');
      fill(g, c, top, top + 7, '.');
    }
  }
}

const BUILD: Record<ModeId, (g: Grid, rng: Rng, xs: number[]) => [number, number] | null> = {
  tepeler(g, rng, xs) {
    const w = waves(rng, 9);
    // A hill, a valley, twin peaks or a plain in the middle.
    const kind = randInt(rng, 0, 3);
    const size = 12 + rng() * 16;
    hills(g, (x) => 27 + w(x) + (kind === 0 ? size * bump(x, 100, 20) : kind === 1 ? -size * 0.8 * bump(x, 100, 24) : kind === 2 ? size * bump(x, 82, 11) : 0), 8, 60);
    flatten(g, xs);
    return null;
  },
  adalar(g, rng, xs) {
    const bed = waves(rng, 2);
    hills(g, (x) => 5 + bed(x), 2, SEA - 4);
    const island = (at: number, half: number, top: number) => {
      const m = Math.floor(at / CELL);
      for (let c = m - half; c <= m + half; c++) {
        const edge = (Math.abs(c - m) / (half + 0.5)) ** 4;
        fill(g, c, 0, Math.round((SEA + top * (1 - edge)) / CELL), 'd');
      }
    };
    for (const x of xs) island(x, randInt(rng, 3, 5), 14 + rng() * 12);
    if (rng() < 0.7) island(100, randInt(rng, 3, 8), 12 + rng() * 30);
    if (xs[xs.length - 1] < 66) island(84, randInt(rng, 2, 3), 6 + rng() * 12);
    flatten(g, xs);
    return null;
  },
  kale(g, rng, xs) {
    const w = waves(rng, 3);
    const mid = rng() * 14 - 6;
    hills(g, (x) => 20 + w(x) + mid * bump(x, 100, 16), 10, 40);
    flatten(g, xs);
    const ground = (c: number) => g[clamp(c, 0, HALF - 1)].findIndex((v) => v === '.');
    const wall = (c0: number, width: number, height: number) => {
      const base = ground(c0);
      for (let c = c0; c < c0 + width; c++) fill(g, c, ground(c), base + height + ((c - c0) % 2 ? 0 : 1), 'b');
    };
    const front = Math.floor(xs[xs.length - 1] / CELL);
    wall(front + 4, 3, randInt(rng, 7, 12));
    // Some cannons sit under a roof, others only behind a low wall.
    for (const x of xs) {
      const c = Math.floor(x / CELL);
      const base = ground(c);
      if (rng() < 0.45) {
        const h = randInt(rng, 6, 8);
        fill(g, c - 3, ground(c - 3), base + h, 'b');
        for (let k = c - 4; k <= c + 1; k++) fill(g, k, base + h, base + h + 1, 'b');
      } else if (x !== xs[xs.length - 1] && rng() < 0.6) wall(c + 3, 1, randInt(rng, 3, 5));
    }
    if (rng() < 0.6) wall(HALF - 2, 2, randInt(rng, 8, 14));
    return null;
  },
  yanardag(g, rng, xs) {
    const w = waves(rng, 4);
    const peak = 32 + rng() * 14;
    const width = 17 + rng() * 6;
    hills(g, (x) => 19 + w(x) + peak * bump(x, 100, width), 8, 68);
    flatten(g, xs);
    // The crater.
    for (let c = HALF - 3; c < HALF; c++) fill(g, c, rowsOf(19 + w(100) + peak) - 2 * (c - HALF + 4), ROWS, '.');
    return null;
  },
  buzul(g, rng, xs) {
    const w = waves(rng, 11);
    const mid = rng() * 26 - 8;
    hills(g, (x) => 30 + w(x) + mid * bump(x, 100, 18), 8, 62);
    flatten(g, xs);
    return null;
  },
  magara(g, rng, xs) {
    const w = waves(rng, 5);
    const roof = waves(rng, 4);
    const front = Math.floor(xs[xs.length - 1] / CELL);
    hills(g, (x) => 17 + w(x), 8, 32);
    for (let c = front + 6; c < HALF; c += randInt(rng, 5, 9)) {
      const tall = randInt(rng, 3, 7);
      for (let k = -2; k <= 2; k++) if (c + k > front + 3 && c + k < HALF) fill(g, c + k, 0, g[c].findIndex((v) => v === '.') + tall - Math.abs(k) * 3, 'd');
    }
    const low = (c: number) => rowsOf(72 + roof((c + 0.5) * CELL));
    for (let c = 0; c < HALF; c++) fill(g, c, low(c), ROWS, 'd');
    for (let c = randInt(rng, 2, 6); c < HALF; c += randInt(rng, 6, 11)) {
      const long = randInt(rng, 3, 9);
      for (let k = -2; k <= 2; k++) fill(g, c + k, Math.max(28, low(c) - long + Math.abs(k) * 3), low(clamp(c + k, 0, HALF - 1)), 'd');
    }
    flatten(g, xs);
    return null;
  },
  portal(g, rng, xs) {
    const w = waves(rng, 6);
    hills(g, (x) => 24 + w(x), 8, 42);
    flatten(g, xs);
    // An unbreakable wall in the middle: over it, or through a portal.
    const top = randInt(rng, 31, 37);
    fill(g, HALF - 1, 0, top, 'r');
    fill(g, HALF - 2, 0, top - 3, 'r');
    return null;
  },
  uzay(g, rng, xs) {
    const rock = (at: number, y: number, half: number, thick: number) => {
      const m = Math.floor(at / CELL);
      const top = rowsOf(y);
      for (let c = m - half; c <= m + half; c++) {
        const deep = Math.round(thick * Math.sqrt(1 - (Math.abs(c - m) / (half + 1)) ** 2));
        fill(g, c, Math.max(1, top - deep), top, 'd');
      }
    };
    for (const x of xs) rock(x, 24 + rng() * 26, randInt(rng, 3, 4), randInt(rng, 7, 9));
    const hy = 50 + rng() * 20;
    for (let i = randInt(rng, 2, 4); i > 0; i--) {
      const x = randInt(rng, 78, 99);
      const y = randInt(rng, 14, 88);
      if (Math.hypot(100 - x, hy - y) > 18) rock(x, y, randInt(rng, 1, 3), randInt(rng, 2, 5));
    }
    return [100, Math.round(hy)];
  },
};

function build(mode: ModeId, rng: Rng, n: number): GameMap {
  const xs = places(rng, n);
  const g: Grid = Array.from({ length: HALF }, () => Array<Cell>(ROWS).fill('.'));
  const hole = BUILD[mode](g, rng, xs);
  // The bottom never breaks, except where falling is the point.
  if (mode !== 'uzay' && mode !== 'adalar') for (const col of g) col[0] = 'r';
  const left = g.map((col) => trim(col.join('')));
  return { cols: [...left, ...left.slice().reverse()], xs, hole };
}

export function cannonAt(cols: string[], x: number, team: number, hp: number): Cannon {
  // Under a roof the cannon stands on the ground, not on the roof.
  let y = 0;
  while (y < H && (cols[Math.floor(x / CELL)][y / CELL] ?? '.') === '.') y += CELL;
  while (y < H && (cols[Math.floor(x / CELL)][y / CELL] ?? '.') !== '.') y += CELL;
  return { x, y: Math.max(0, supportY(cols, x, y)), hp, max: hp, team, dealt: 0 };
}

/** Can every cannon on the left hurt somebody on the right without digging first? */
export function playable(mode: ModeId, m: GameMap): boolean {
  const cannons: Record<string, Cannon> = {};
  m.xs.forEach((x, i) => {
    cannons[`a${i}`] = cannonAt(m.cols, x, 0, 100);
    cannons[`b${i}`] = cannonAt(m.cols, W - x, 1, 100);
  });
  const w: World = { mode, cols: m.cols, cannons, gone: [], wind: 0, portals: null, hole: m.hole };
  const enemies = m.xs.map((_, i) => cannons[`b${i}`]);
  return m.xs.every((_, i) => {
    for (let angle = 10; angle <= 80; angle += 5)
      for (let power = 40; power <= 100; power += 4) {
        const { hit } = fly(w, `a${i}`, angle, power);
        if (hit && enemies.some((c) => Math.hypot(c.x - hit[0], c.y + 2 - hit[1]) < 8)) return true;
      }
    return false;
  });
}

/** The map of a mode and seed for up to `n` cannons per team. */
export function makeMap(mode: ModeId, seed: number, n: number): GameMap {
  let m: GameMap | null = null;
  for (let i = 0; i < 20; i++) {
    m = build(mode, createRng((seed + Math.imul(i, 0x9e3779b1)) >>> 0), n);
    if (playable(mode, m)) break;
  }
  return m!;
}

/** Portal ends for one shot: a mirrored pair in the open air. */
export function placePortals(cols: string[], rng: Rng): [number, number][] {
  let best: [number, number] = [70, 80];
  for (let i = 0; i < 30; i++) {
    const x = randInt(rng, 40, 84);
    const y = randInt(rng, 36, 84);
    const free = [-8, 0, 8].every((dx) => [-8, 0, 8].every((dy) => (cols[Math.floor((x + dx) / CELL)][Math.floor((y + dy) / CELL)] ?? '.') === '.'));
    if (free) {
      best = [x, y];
      break;
    }
  }
  return [best, [W - best[0], best[1]]];
}

/** Where a crate can land: `[x, y]`, away from the cannons, or null. */
export function crateSpot(mode: ModeId, cols: string[], taken: number[], rng: Rng): [number, number] | null {
  for (const c of shuffle(rng, Array.from({ length: COLS - 10 }, (_, i) => i + 5))) {
    const x = c * CELL + 1;
    if (taken.some((t) => Math.abs(t - x) < 12)) continue;
    let y = supportY(cols, x, H);
    if (mode === 'magara') {
      // On the floor of the cave, not on top of the mountain.
      const top = cols[c].indexOf('.') * CELL;
      if (top <= 0) continue;
      y = supportY(cols, x, top + 4);
    }
    // Not hanging over an edge.
    if (cols[c][y / CELL - 1] === undefined || cols[c][y / CELL - 1] === '.') continue;
    if (y < 0 || y > 70 || (mode === 'adalar' && y <= SEA)) continue;
    return [x, y];
  }
  return null;
}
