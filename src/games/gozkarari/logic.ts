import { createRng, shuffle, type Rng } from '../../core/rng';

/**
 * Göz Kararı: eyeball geometry. Split a line, find the center of an arc or a
 * triangle, make an angle, copy a length, build a square, mirror a point,
 * remember a flashed dot, draw a straight line and a circle freehand. Every
 * task pays up to 100 points by how close you got. Same tasks for everyone
 * (same seed). Coordinates live in a 100 x 75 board.
 *
 * The task builders and scoring are shared with Göz Kararı Takım Savaşı.
 */

export const W = 100;
export const H = 75;
export const TASKS = 10;
export const TASK_MAX = 100;

export interface Pt {
  x: number;
  y: number;
}

export type Task =
  | { kind: 'half'; a: Pt; b: Pt }
  | { kind: 'third'; a: Pt; b: Pt }
  | { kind: 'frac'; a: Pt; b: Pt; num: number; den: number }
  | { kind: 'center'; c: Pt; r: number; from: number; sweep: number }
  | { kind: 'angle'; o: Pt; base: number; deg: number; dir: 1 | -1 }
  | { kind: 'copy'; a: Pt; b: Pt; start: Pt; vertical: boolean }
  | { kind: 'centroid'; p: [Pt, Pt, Pt] }
  | { kind: 'square'; a: Pt; b: Pt }
  | { kind: 'mirror'; p: Pt; m: Pt; ang: number }
  | { kind: 'flash'; p: Pt }
  | { kind: 'straight'; a: Pt; b: Pt }
  | { kind: 'circle' };

export type Kind = Task['kind'];

/** Tasks you answer with a single tap; the others are drawn freehand. */
export const TAP_KINDS: Kind[] = ['half', 'third', 'frac', 'center', 'angle', 'copy', 'centroid', 'square', 'mirror', 'flash'];
export const DRAW_KINDS: Kind[] = ['straight', 'circle'];
export const isDraw = (k: Kind) => k === 'straight' || k === 'circle';

export const PROMPTS: Record<Kind, string> = {
  half: 'Çizginin tam ortasına dokun',
  third: 'Çizgiyi soldaki uçtan 1/3 noktasından böl',
  frac: 'Çizgiyi soldaki uçtan yazan kesir kadar böl',
  center: 'Bu yayın ait olduğu dairenin merkezine dokun',
  angle: 'Açıyı tamamla: ikinci kolun ucuna dokun',
  copy: 'Üstteki çizginin aynısını çiz: noktadan başlayıp bitiş yerine dokun',
  centroid: 'Üçgenin ağırlık merkezine (tam ortasına) dokun',
  square: 'Bu kenarın üstüne kare kur: sağ üst köşeye dokun',
  mirror: 'Noktanın kesikli aynadaki yansımasına dokun',
  flash: 'Noktayı aklında tut: kaybolduğu yere dokun',
  straight: 'Cetvelsiz, iki noktayı tek hamlede düz bir çizgiyle birleştir',
  circle: 'Parmağını kaldırmadan kusursuz bir daire çiz',
};

/** Short task names for the history and summaries. */
export const NAMES: Record<Kind, string> = {
  half: 'Orta nokta',
  third: '1/3',
  frac: 'Kesir',
  center: 'Yay merkezi',
  angle: 'Açı',
  copy: 'Uzunluk',
  centroid: 'Ağırlık merkezi',
  square: 'Kare',
  mirror: 'Ayna',
  flash: 'Hafıza',
  straight: 'Düz çizgi',
  circle: 'Daire',
};

/** How much error costs per level: Çaylak forgives, Efsane is strict (Kâbus a little less: the figure is gone). */
export const LEVEL_STRICTNESS = [0.7, 1, 1.4, 1.3];
/** How long the flashed dot stays on screen per level (ms). */
export const FLASH_MS = [1500, 1000, 600, 450];
/** Kâbus: every figure vanishes after this long (ms). */
export const PEEK_MS = 1500;

/** Error that drops a task to zero (before level strictness). */
const TOLERANCE: Record<Kind, number> = {
  half: 0.12, // fraction of the segment length
  third: 0.12,
  frac: 0.12,
  center: 0.3, // fraction of the radius
  angle: 25, // degrees
  copy: 0.25, // fraction of the length
  centroid: 0.18, // fraction of the mean side
  square: 0.22, // fraction of the side
  mirror: 0.25, // fraction of the point's distance to its mirror image
  flash: 0.12, // fraction of the board width
  straight: 0.07, // rms wobble as a fraction of the length
  circle: 0.18, // radius spread (std / mean)
};

const rad = (d: number) => (d * Math.PI) / 180;
const between = (rng: Rng, a: number, b: number) => a + rng() * (b - a);
const inBoard = (p: Pt, m = 5) => p.x >= m && p.x <= W - m && p.y >= m && p.y <= H - m;

function segment(rng: Rng, minLen: number, maxLen: number, horizontalish: boolean): [Pt, Pt] {
  const len = between(rng, minLen, maxLen);
  const ang = horizontalish ? between(rng, -20, 20) : between(rng, -70, 70);
  const dx = (Math.cos(rad(ang)) * len) / 2;
  const dy = (Math.sin(rad(ang)) * len) / 2;
  const cx = between(rng, 10 + Math.abs(dx), W - 10 - Math.abs(dx));
  const cy = between(rng, 12 + Math.abs(dy), H - 8 - Math.abs(dy));
  const a = { x: cx - dx, y: cy - dy };
  const b = { x: cx + dx, y: cy + dy };
  return a.x <= b.x ? [a, b] : [b, a];
}

const FRACS: [number, number][] = [
  [1, 4],
  [2, 3],
  [3, 4],
  [2, 5],
];

function makeTask(kind: Kind, rng: Rng): Task {
  switch (kind) {
    case 'half': {
      const [a, b] = segment(rng, 40, 85, false);
      return { kind, a, b };
    }
    case 'third': {
      const [a, b] = segment(rng, 45, 85, true);
      return { kind, a, b };
    }
    case 'frac': {
      const [a, b] = segment(rng, 50, 85, true);
      const [num, den] = FRACS[Math.floor(rng() * FRACS.length)];
      return { kind, a, b, num, den };
    }
    case 'center': {
      const r = between(rng, 14, 24);
      const c = { x: between(rng, 30, 70), y: between(rng, 28, 48) };
      return { kind, c, r, from: between(rng, 0, 360), sweep: between(rng, 90, 160) };
    }
    case 'angle': {
      const deg = [30, 45, 60, 90, 120, 135][Math.floor(rng() * 6)];
      const dir: 1 | -1 = rng() < 0.5 ? 1 : -1;
      return { kind, o: { x: dir === 1 ? 35 : 65, y: 52 }, base: dir === 1 ? 0 : 180, deg, dir };
    }
    case 'copy': {
      const vertical = rng() < 0.5;
      const len = between(rng, 18, vertical ? 34 : 45);
      const ax = between(rng, 10, W - 10 - len);
      const a = { x: ax, y: 10 };
      const b = { x: ax + len, y: 10 };
      const start = vertical ? { x: between(rng, 20, 80), y: 25 } : { x: between(rng, 8, W - 8 - len * 1.4), y: between(rng, 40, 65) };
      return { kind, a, b, start, vertical };
    }
    case 'centroid': {
      // A lopsided triangle, so the middle is not obvious.
      for (let k = 0; k < 30; k++) {
        const c = { x: between(rng, 35, 65), y: between(rng, 30, 45) };
        const base = between(rng, 0, 360);
        const p = [0, 1, 2].map((i) => {
          const a = rad(base + i * 120 + between(rng, -35, 35));
          const r = between(rng, 14, 30);
          return { x: c.x + Math.cos(a) * r, y: c.y + Math.sin(a) * r };
        }) as [Pt, Pt, Pt];
        const area = Math.abs((p[1].x - p[0].x) * (p[2].y - p[0].y) - (p[2].x - p[0].x) * (p[1].y - p[0].y)) / 2;
        if (p.every((q) => inBoard(q, 6)) && area > 250) return { kind, p };
      }
      return { kind, p: [{ x: 22, y: 60 }, { x: 78, y: 55 }, { x: 40, y: 14 }] };
    }
    case 'square': {
      const len = between(rng, 20, 32);
      const ang = between(rng, -25, 25);
      const a = { x: between(rng, 12, W - 12 - len * 1.4), y: between(rng, 50, 66) };
      const b = { x: a.x + Math.cos(rad(ang)) * len, y: a.y + Math.sin(rad(ang)) * len };
      const t = { kind, a, b } as const;
      return inBoard(answer(t)!, 3) ? t : { kind, a: { x: 35, y: 60 }, b: { x: 60, y: 62 } };
    }
    case 'mirror': {
      for (let k = 0; k < 30; k++) {
        const m = { x: between(rng, 40, 60), y: between(rng, 30, 45) };
        const ang = between(rng, 0, 180);
        const t: Task = { kind, m, ang, p: { x: 0, y: 0 } };
        const u = { x: Math.cos(rad(ang)), y: Math.sin(rad(ang)) };
        const along = between(rng, -14, 14);
        const off = between(rng, 10, 22) * (rng() < 0.5 ? 1 : -1);
        t.p = { x: m.x + u.x * along - u.y * off, y: m.y + u.y * along + u.x * off };
        if (inBoard(t.p, 6) && inBoard(answer(t)!, 6)) return t;
      }
      return { kind, m: { x: 50, y: 37 }, ang: 90, p: { x: 32, y: 30 } };
    }
    case 'flash':
      return { kind, p: { x: between(rng, 10, 90), y: between(rng, 10, 65) } };
    case 'straight': {
      const [a, b] = segment(rng, 45, 80, false);
      return { kind, a, b };
    }
    default:
      return { kind: 'circle' };
  }
}

/**
 * The round's tasks, the same for everyone: one freehand straight line, one
 * freehand circle and `n - 2` different tap tasks (kinds repeat only when
 * there are more tasks than kinds).
 */
export function tasks(seed: number, n = TASKS): Task[] {
  const rng = createRng(seed ^ 0x6b2a71);
  const taps: Kind[] = [];
  while (taps.length < n - 2) taps.push(...shuffle(rng, TAP_KINDS));
  const kinds = taps.slice(0, Math.max(0, n - 2));
  kinds.splice(Math.min(kinds.length, 2 + Math.floor(rng() * 3)), 0, 'straight');
  kinds.push('circle');
  return kinds.slice(0, n).map((k) => makeTask(k, rng));
}

const dist = (p: Pt, q: Pt) => Math.hypot(p.x - q.x, p.y - q.y);
const lerp = (a: Pt, b: Pt, t: number): Pt => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });

/** Where the correct answer is, for tap tasks (shown after the tap). */
export function answer(t: Task): Pt | null {
  switch (t.kind) {
    case 'half':
      return lerp(t.a, t.b, 0.5);
    case 'third':
      return lerp(t.a, t.b, 1 / 3);
    case 'frac':
      return lerp(t.a, t.b, t.num / t.den);
    case 'center':
      return t.c;
    case 'angle': {
      const a = rad(t.base - t.dir * t.deg);
      return { x: t.o.x + Math.cos(a) * 30, y: t.o.y + Math.sin(a) * 30 };
    }
    case 'copy': {
      const len = dist(t.a, t.b);
      return t.vertical ? { x: t.start.x, y: t.start.y + len } : { x: t.start.x + len, y: t.start.y };
    }
    case 'centroid':
      return { x: (t.p[0].x + t.p[1].x + t.p[2].x) / 3, y: (t.p[0].y + t.p[1].y + t.p[2].y) / 3 };
    case 'square': {
      // Turn the side a→b a quarter turn upward (screen y grows down).
      const dx = t.b.x - t.a.x;
      const dy = t.b.y - t.a.y;
      return { x: t.b.x + dy, y: t.b.y - dx };
    }
    case 'mirror': {
      const u = { x: Math.cos(rad(t.ang)), y: Math.sin(rad(t.ang)) };
      const v = { x: t.p.x - t.m.x, y: t.p.y - t.m.y };
      const along = v.x * u.x + v.y * u.y;
      return { x: t.m.x + 2 * along * u.x - v.x, y: t.m.y + 2 * along * u.y - v.y };
    }
    case 'flash':
      return t.p;
    default:
      return null;
  }
}

/** Relative error of a tap for a tap task (in the task's own unit). */
export function tapError(t: Task, p: Pt): number {
  if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) return Infinity;
  switch (t.kind) {
    case 'half':
    case 'third':
    case 'frac':
      return dist(p, answer(t)!) / dist(t.a, t.b);
    case 'center':
      return dist(p, t.c) / t.r;
    case 'angle': {
      // Angle of the tap measured from the base ray, in the task's turning direction.
      const ang = (Math.atan2(p.y - t.o.y, p.x - t.o.x) * 180) / Math.PI;
      let made = (t.base - ang) * t.dir;
      made = ((made % 360) + 360) % 360;
      if (made > 180) made -= 360;
      return Math.abs(made - t.deg);
    }
    case 'copy': {
      const len = dist(t.a, t.b);
      const made = t.vertical ? Math.abs(p.y - t.start.y) : Math.abs(p.x - t.start.x);
      return Math.abs(made - len) / len;
    }
    case 'centroid': {
      const side = (dist(t.p[0], t.p[1]) + dist(t.p[1], t.p[2]) + dist(t.p[2], t.p[0])) / 3;
      return dist(p, answer(t)!) / side;
    }
    case 'square':
      return dist(p, answer(t)!) / dist(t.a, t.b);
    case 'mirror':
      return dist(p, answer(t)!) / Math.max(4, dist(t.p, answer(t)!));
    case 'flash':
      return dist(p, t.p) / W;
    default:
      return Infinity;
  }
}

/** Roundness error of a freehand stroke: radius spread, or Infinity if it is not a closed loop. */
export function circleError(points: Pt[]): number {
  if (points.length < 12) return Infinity;
  const c = { x: points.reduce((s, p) => s + p.x, 0) / points.length, y: points.reduce((s, p) => s + p.y, 0) / points.length };
  const radii = points.map((p) => dist(p, c));
  const mean = radii.reduce((s, r) => s + r, 0) / radii.length;
  if (mean < 6) return Infinity;
  const std = Math.sqrt(radii.reduce((s, r) => s + (r - mean) ** 2, 0) / radii.length);
  // How much of the full turn the stroke covers: the largest angular gap is what is missing.
  const angles = points.map((p) => Math.atan2(p.y - c.y, p.x - c.x)).sort((a, b) => a - b);
  let gap = angles[0] + 2 * Math.PI - angles[angles.length - 1];
  for (let i = 1; i < angles.length; i++) gap = Math.max(gap, angles[i] - angles[i - 1]);
  const gapDeg = (gap * 180) / Math.PI;
  if (gapDeg > 90) return Infinity;
  // An open end costs as if the radius wobbled.
  const ends = dist(points[0], points[points.length - 1]) / mean;
  return std / mean + Math.max(0, gapDeg - 20) / 600 + Math.max(0, ends - 0.25) * 0.15;
}

/**
 * Straightness error of a freehand stroke from dot `a` to dot `b` (either
 * way): rms distance from the a-b line as a fraction of its length, plus a
 * cost for missing the dots. Infinity when it does not join the two dots.
 */
export function straightError(points: Pt[], a: Pt, b: Pt): number {
  if (points.length < 4) return Infinity;
  const len = dist(a, b);
  const first = points[0];
  const last = points[points.length - 1];
  const [s, e] = dist(first, a) + dist(last, b) <= dist(first, b) + dist(last, a) ? [a, b] : [b, a];
  const miss = Math.max(dist(first, s), dist(last, e)) / len;
  if (miss > 0.3) return Infinity;
  const u = { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
  const off = points.map((p) => (p.x - a.x) * -u.y + (p.y - a.y) * u.x);
  const rms = Math.sqrt(off.reduce((sum, d) => sum + d * d, 0) / off.length) / len;
  return rms + Math.max(0, miss - 0.06) * 0.3;
}

/** Error of a drawn stroke for a draw task. */
export function drawError(t: Task, stroke: Pt[]): number {
  if (t.kind === 'circle') return circleError(stroke);
  if (t.kind === 'straight') return straightError(stroke, t.a, t.b);
  return Infinity;
}

/** 0-100 points for an error of a task kind at a level. */
export function points(kind: Kind, error: number, level = 1): number {
  if (!Number.isFinite(error)) return 0;
  const strict = LEVEL_STRICTNESS[level] ?? 1;
  return Math.max(0, Math.round(TASK_MAX * (1 - (error * strict) / TOLERANCE[kind])));
}

/** How far off an answer was, in words ("4° fark", "%6 sapma"). */
export function errorText(kind: Kind, error: number): string {
  if (!Number.isFinite(error)) return 'olmadı';
  if (kind === 'angle') return `${Math.round(error)}° fark`;
  return `%${Math.round(error * 100)} sapma`;
}

/** Downsamples a stroke to at most `max` points (for the network and for storage). */
export function thin(stroke: Pt[], max = 80): Pt[] {
  if (stroke.length <= max) return stroke;
  const out: Pt[] = [];
  for (let i = 0; i < max; i++) out.push(stroke[Math.round((i * (stroke.length - 1)) / (max - 1))]);
  return out;
}

export const DURATIONS = [130, 105, 80, 95];
