import { createRng, shuffle, type Rng } from '../../core/rng';

/**
 * Göz Kararı: eyeball geometry. Split a line in half, find the center of an
 * arc, make an angle, copy a length, draw a circle freehand. Every task pays
 * up to 100 points by how close you got. Same tasks for everyone (same seed).
 * Coordinates live in a 100 x 75 board.
 */

export const W = 100;
export const H = 75;
export const TASKS = 8;
export const TASK_MAX = 100;

export interface Pt {
  x: number;
  y: number;
}

export type Task =
  | { kind: 'half'; a: Pt; b: Pt }
  | { kind: 'third'; a: Pt; b: Pt }
  | { kind: 'center'; c: Pt; r: number; from: number; sweep: number }
  | { kind: 'angle'; o: Pt; base: number; deg: number; dir: 1 | -1 }
  | { kind: 'copy'; a: Pt; b: Pt; start: Pt; vertical: boolean }
  | { kind: 'circle' };

export const PROMPTS: Record<Task['kind'], string> = {
  half: 'Çizginin tam ortasına dokun',
  third: 'Çizgiyi soldaki uçtan 1/3 noktasından böl',
  center: 'Bu yayın ait olduğu dairenin merkezine dokun',
  angle: 'Açıyı tamamla: ikinci kolun ucuna dokun',
  copy: 'Üstteki çizginin aynısını çiz: noktadan başlayıp bitiş yerine dokun',
  circle: 'Parmağını kaldırmadan kusursuz bir daire çiz',
};

/** How much error costs per level: Çaylak forgives, Efsane is strict. */
export const LEVEL_STRICTNESS = [0.7, 1, 1.4];

/** Error that drops a task to zero (before level strictness). */
const TOLERANCE: Record<Task['kind'], number> = {
  half: 0.12, // fraction of the segment length
  third: 0.12,
  center: 0.3, // fraction of the radius
  angle: 25, // degrees
  copy: 0.25, // fraction of the length
  circle: 0.18, // radius spread (std / mean)
};

const rad = (d: number) => (d * Math.PI) / 180;
const between = (rng: Rng, a: number, b: number) => a + rng() * (b - a);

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

function makeTask(kind: Task['kind'], rng: Rng): Task {
  switch (kind) {
    case 'half': {
      const [a, b] = segment(rng, 40, 85, false);
      return { kind, a, b };
    }
    case 'third': {
      const [a, b] = segment(rng, 45, 85, true);
      return { kind, a, b };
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
    default:
      return { kind: 'circle' };
  }
}

/** The round's tasks, the same for everyone. Two freehand circles, the rest mixed. */
export function tasks(seed: number): Task[] {
  const rng = createRng(seed ^ 0x6b2a71);
  const kinds: Task['kind'][] = shuffle<Task['kind']>(rng, ['half', 'third', 'center', 'angle', 'copy', 'center', 'angle', 'copy']).slice(0, TASKS - 2);
  kinds.splice(2, 0, 'circle');
  kinds.push('circle');
  return kinds.slice(0, TASKS).map((k) => makeTask(k, rng));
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
    default:
      return null;
  }
}

/** Relative error of a tap for a tap task (in the task's own unit). */
export function tapError(t: Task, p: Pt): number {
  switch (t.kind) {
    case 'half':
    case 'third':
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

/** 0-100 points for an error of a task kind at a level. */
export function points(kind: Task['kind'], error: number, level = 1): number {
  if (!Number.isFinite(error)) return 0;
  const strict = LEVEL_STRICTNESS[level] ?? 1;
  return Math.max(0, Math.round(TASK_MAX * (1 - (error * strict) / TOLERANCE[kind])));
}

export const DURATIONS = [100, 80, 60];
