import { createRng } from '../../core/rng';

/**
 * Meyve Kasası: drop fruit into a crate. Two equal fruits that touch melt into
 * the next bigger one, which may set off a chain. If the pile stays above the
 * line the game ends early. Everyone gets the same fruit in the same order.
 *
 * Physics: circles with small position-based steps, which keeps piles calm.
 */

export const H = 114;
/** Crate width per level. */
export const WIDTHS = [88, 78, 68];
/** Fruit that stays above this line ends the game. */
export const LINE = 22;
export const DROP_Y = 11;
export const DROP_COOLDOWN = 0.45;
/** How long a fruit may poke over the line. */
export const OVER_SEC = 1.6;
/** Merges this close together form a chain. */
export const CHAIN_SEC = 0.9;
export const DT = 1 / 60;
const SUB = 8;
const GRAVITY = 330;

export interface Kind {
  icon: string;
  r: number;
  color: string;
}
export const FRUITS: Kind[] = [
  { icon: '🍒', r: 3.6, color: '#ff8fa3' },
  { icon: '🍓', r: 4.8, color: '#ff6b81' },
  { icon: '🍇', r: 6.2, color: '#b99cff' },
  { icon: '🍋', r: 7.8, color: '#ffe066' },
  { icon: '🍊', r: 9.6, color: '#ffb35c' },
  { icon: '🍎', r: 11.8, color: '#ff7b6b' },
  { icon: '🍐', r: 14.2, color: '#d3ec7a' },
  { icon: '🍑', r: 17, color: '#ffc2a8' },
  { icon: '🍍', r: 20, color: '#ffd84d' },
  { icon: '🍈', r: 23.5, color: '#b6eda0' },
  { icon: '🍉', r: 27.5, color: '#7fdc8a' },
];

export interface Fruit {
  id: number;
  k: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Rotation, for the picture only. */
  a: number;
  /** Size right now, 0.7-1: a freshly merged fruit swells instead of popping the pile apart. */
  grow: number;
  age: number;
  /** Seconds spent above the line. */
  over: number;
}

export interface Merge {
  x: number;
  y: number;
  /** Kind of the new fruit. */
  k: number;
  points: number;
  chain: number;
}

export interface Crate {
  w: number;
  fruits: Fruit[];
  score: number;
  chain: number;
  chainLeft: number;
  nextId: number;
  dead: boolean;
}

/** Radius at this moment. */
export const radius = (f: Fruit) => FRUITS[f.k].r * f.grow;

export const init = (level: number): Crate => ({ w: WIDTHS[level] ?? WIDTHS[1], fruits: [], score: 0, chain: 0, chainLeft: 0, nextId: 1, dead: false });

/** Kind of the i-th fruit to drop; the same for everyone. */
export function fruitAt(seed: number, i: number): number {
  if (i < 2) return 0;
  const r = createRng((seed ^ Math.imul(i + 1, 0x9e3779b1)) >>> 0)();
  // Small ones are more common; oranges only show up once the crate has something in it.
  const weights = i < 8 ? [5, 4, 2] : [5, 5, 4, 3, 2];
  let left = r * weights.reduce((a, b) => a + b, 0);
  for (let k = 0; k < weights.length; k++) if ((left -= weights[k]) < 0) return k;
  return 0;
}

/** Points for creating a fruit of kind `k` as the `chain`-th merge in a row. */
export const mergePoints = (k: number, chain: number) => ((k * (k + 1)) / 2) * Math.min(3, 1 + (chain - 1) * 0.5) + (k >= FRUITS.length ? 40 : 0);

export const clampX = (w: number, k: number, x: number) => Math.max(FRUITS[k].r, Math.min(w - FRUITS[k].r, x));

export function dropFruit(c: Crate, k: number, x: number): void {
  c.fruits.push({ id: c.nextId++, k, x: clampX(c.w, k, x), y: DROP_Y, vx: 0, vy: 30, a: 0, grow: 1, age: 0, over: 0 });
}

/** Moves the crate on by DT. Mutates it and returns the merges that happened. */
export function step(c: Crate): Merge[] {
  if (c.dead) return [];
  const merges: Merge[] = [];
  const h = DT / SUB;
  const fs = c.fruits;
  c.chainLeft -= DT;
  if (c.chainLeft <= 0) c.chain = 0;
  const px = new Float64Array(fs.length);
  const py = new Float64Array(fs.length);
  for (const f of fs) f.grow = Math.min(1, f.grow + DT * 2.2);
  // Pairs in contact during a small step: [i, j, normal x, normal y].
  let contacts: [number, number, number, number][] = [];
  for (let s = 0; s < SUB; s++) {
    contacts = [];
    fs.forEach((f, i) => {
      f.vy += GRAVITY * h;
      px[i] = f.x;
      py[i] = f.y;
      f.x += f.vx * h;
      f.y += f.vy * h;
    });
    for (let i = 0; i < fs.length; i++) {
      const a = fs[i];
      const ra = radius(a);
      for (let j = i + 1; j < fs.length; j++) {
        const b = fs[j];
        const min = ra + radius(b);
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        if (Math.abs(dx) >= min || Math.abs(dy) >= min) continue;
        const d = Math.hypot(dx, dy) || 0.001;
        if (d >= min) continue;
        const ma = ra * ra;
        const mb = (min - ra) * (min - ra);
        const push = (min - d) / (ma + mb) / d;
        a.x -= dx * push * mb;
        a.y -= dy * push * mb;
        b.x += dx * push * ma;
        b.y += dy * push * ma;
        contacts.push([i, j, dx / d, dy / d]);
      }
    }
    fs.forEach((f, i) => {
      const r = radius(f);
      if (f.x < r) f.x = r;
      if (f.x > c.w - r) f.x = c.w - r;
      if (f.y > H - r) f.y = H - r;
      // Velocity from the corrected position; a little damping settles the pile.
      f.vx = ((f.x - px[i]) / h) * 0.997;
      f.vy = ((f.y - py[i]) / h) * 0.999;
      const v = Math.hypot(f.vx, f.vy);
      if (v > 220) {
        f.vx *= 220 / v;
        f.vy *= 220 / v;
      }
    });
    // Pushing fruit apart must not turn into a bounce, or tight piles start to boil.
    for (const [i, j, nx, ny] of contacts) {
      const a = fs[i];
      const b = fs[j];
      const apart = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
      if (apart <= 0) continue;
      const ma = radius(a) ** 2;
      const mb = radius(b) ** 2;
      const imp = apart / (ma + mb);
      a.vx += nx * imp * mb;
      a.vy += ny * imp * mb;
      b.vx -= nx * imp * ma;
      b.vy -= ny * imp * ma;
    }
  }
  // Merge touching pairs, each fruit at most once per frame.
  const used = new Set<number>();
  const born: Fruit[] = [];
  for (let i = 0; i < fs.length; i++) {
    const a = fs[i];
    if (used.has(a.id)) continue;
    for (let j = i + 1; j < fs.length; j++) {
      const b = fs[j];
      if (b.k !== a.k || used.has(b.id) || used.has(a.id)) continue;
      if (Math.hypot(b.x - a.x, b.y - a.y) > radius(a) + radius(b) + 0.35) continue;
      used.add(a.id);
      used.add(b.id);
      const k = a.k + 1;
      const x = (a.x + b.x) / 2;
      const y = (a.y + b.y) / 2;
      c.chain++;
      c.chainLeft = CHAIN_SEC;
      const points = Math.round(mergePoints(k, c.chain));
      c.score += points;
      // Two watermelons simply vanish.
      if (k < FRUITS.length) born.push({ id: c.nextId++, k, x: clampX(c.w, k, x), y: Math.min(H - FRUITS[k].r, y), vx: 0, vy: -12, a: a.a, grow: 0.7, age: 0, over: 0 });
      merges.push({ x, y, k, points, chain: c.chain });
    }
  }
  if (used.size) c.fruits = [...fs.filter((f) => !used.has(f.id)), ...born];
  for (const f of c.fruits) {
    f.age += DT;
    f.a += (f.vx / FRUITS[f.k].r) * DT;
    f.over = f.age > 1 && f.y - radius(f) < LINE ? f.over + DT : 0;
    if (f.over > OVER_SEC) c.dead = true;
  }
  return merges;
}
