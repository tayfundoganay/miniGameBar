import type { PlayerId } from '../../core/types';
import type { ModeId } from './modes';

/**
 * Top Savaşı Deluxe: the block world and the flight of a shell. The world is
 * a grid of cubes, stored as one string per column (bottom cube first, empty
 * cubes above the highest one left out), so a crater only changes a few short
 * strings on the network.
 */

export const W = 200;
export const H = 100;
/** Side of one cube in world units. */
export const CELL = 2;
export const COLS = W / CELL;
export const ROWS = H / CELL;

/** Empty, ground, unbreakable rock, brick (breaks more easily). */
export type Cell = '.' | 'd' | 'r' | 'b';

export const G = 0.06;
/** Shell speed per power point. */
export const SPEED = 0.0363;
/** Wind acceleration per wind point. */
export const WIND_K = 0.00083;
/** A shell flies for at most this many steps. */
export const MAX_STEPS = 420;
/** The path keeps every n-th step. */
export const PATH_EVERY = 2;
const SUB = 3;
export const HIT_RADIUS = 3.6;
/** Height of the sea in Adalar. */
export const SEA = 12;
export const PORTAL_R = 6;
export const HOLE_R = 4;
const HOLE_PULL = 34;
const HOLE_REACH = 48;
/** The drill goes through this much ground. */
const DRILL_DEPTH = 11;

export type AmmoId = 'normal' | 'dev' | 'uclu' | 'delici' | 'seken';

export interface Cannon {
  x: number;
  y: number;
  hp: number;
  max: number;
  team: number;
  dealt: number;
}

/** What a shell needs to know about the world. */
export interface World {
  mode: ModeId;
  cols: string[];
  cannons: Record<PlayerId, Cannon>;
  gone: PlayerId[];
  wind: number;
  /** The two ends of the portal, or null. */
  portals: [number, number][] | null;
  hole: [number, number] | null;
}

export interface Flight {
  path: [number, number][];
  /** Where it exploded, or null when it left the field, sank or was swallowed. */
  hit: [number, number] | null;
  end: 'boom' | 'out' | 'splash' | 'hole';
  /** Steps in the air. */
  steps: number;
}

export const round1 = (n: number) => Math.round(n * 10) / 10;
export const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

export function cellAt(cols: string[], x: number, y: number): Cell {
  if (x < 0 || x >= W || y < 0) return '.';
  return (cols[Math.floor(x / CELL)]?.[Math.floor(y / CELL)] ?? '.') as Cell;
}
export const solid = (cols: string[], x: number, y: number) => cellAt(cols, x, y) !== '.';

/** Top of the ground under a cannon at `x`, looking down from `from`; -1 when there is nothing below. */
export function supportY(cols: string[], x: number, from: number): number {
  let best = -1;
  const a = clamp(Math.floor((x - 2) / CELL), 0, COLS - 1);
  const b = clamp(Math.floor((x + 2) / CELL), 0, COLS - 1);
  for (let c = a; c <= b; c++) {
    for (let r = Math.min(cols[c].length, Math.round(from / CELL)) - 1; r >= 0; r--) {
      if (cols[c][r] === '.') continue;
      best = Math.max(best, (r + 1) * CELL);
      break;
    }
  }
  return best;
}

/** Highest cube top in the column at `x`. */
export const topAt = (cols: string[], x: number) => (cols[clamp(Math.floor(x / CELL), 0, COLS - 1)]?.length ?? 0) * CELL;

export const gravity = (mode: ModeId) => (mode === 'uzay' ? G * 0.7 : G);
export const muzzle = (c: Cannon): [number, number] => [c.x, c.y + 3];

export interface FlyOptions {
  ammo?: AmmoId;
  /** Shorter for the aiming line. */
  maxSteps?: number;
}

/** Fires from a cannon. Pure: the host uses it to shoot, the view for the start of the arc. */
export function fly(w: World, by: PlayerId, angle: number, power: number, o: FlyOptions = {}): Flight {
  const c = w.cannons[by];
  const a = (angle * Math.PI) / 180;
  const v = power * SPEED;
  return launch(w, muzzle(c), [(c.team === 0 ? 1 : -1) * Math.cos(a) * v, Math.sin(a) * v], { ...o, by });
}

export function launch(w: World, from: [number, number], vel: [number, number], o: FlyOptions & { by?: PlayerId; lava?: boolean } = {}): Flight {
  const max = o.maxSteps ?? MAX_STEPS;
  const g = gravity(w.mode);
  const wind = o.lava ? 0 : w.wind * WIND_K;
  const targets = Object.entries(w.cannons).filter(([p, c]) => p !== o.by && c.hp > 0 && !w.gone.includes(p));
  let [x, y] = from;
  let [vx, vy] = vel;
  let bounces = o.ammo === 'seken' ? 2 : 0;
  let drill = o.ammo === 'delici' ? DRILL_DEPTH : 0;
  /** Portal the shell just came out of; it works again once the shell has left it. */
  let leaving = -1;
  const path: [number, number][] = [[round1(x), round1(y)]];
  const end = (kind: Flight['end'], steps: number): Flight => {
    const p: [number, number] = [round1(x), round1(y)];
    path.push(p);
    return { path, hit: kind === 'boom' ? p : null, end: kind, steps };
  };

  for (let i = 1; i <= max; i++) {
    vy -= g;
    vx += wind;
    if (w.hole) {
      const dx = w.hole[0] - x;
      const dy = w.hole[1] - y;
      const d = Math.hypot(dx, dy);
      if (d < HOLE_REACH && d > 0.1) {
        const pull = Math.min(0.5, HOLE_PULL / (d * d));
        vx += (dx / d) * pull;
        vy += (dy / d) * pull;
      }
    }
    const speed = Math.hypot(vx, vy);
    if (speed > 5) {
      vx *= 5 / speed;
      vy *= 5 / speed;
    }
    for (let k = 0; k < SUB; k++) {
      const px = x;
      const py = y;
      x += vx / SUB;
      y += vy / SUB;
      if (x < 0 || x > W || y < 0) return end('out', i);
      if (w.hole && Math.hypot(w.hole[0] - x, w.hole[1] - y) < HOLE_R) return end('hole', i);
      if (targets.some(([, c]) => Math.hypot(c.x - x, c.y + 2 - y) < HIT_RADIUS)) return end('boom', i);
      const cell = cellAt(w.cols, x, y);
      // Lava leaves through the mountain and only lands on the way down.
      if (cell !== '.' && !(o.lava && vy > 0)) {
        if (drill > 0 && cell !== 'r') drill -= Math.hypot(x - px, y - py);
        else if (bounces > 0) {
          bounces--;
          const side = solid(w.cols, x, py);
          const flat = solid(w.cols, px, y);
          if (side || !flat) vx = -vx;
          if (flat || !side) vy = -vy;
          vx *= 0.75;
          vy *= 0.75;
          x = px;
          y = py;
        } else return end('boom', i);
      } else if (w.mode === 'adalar' && y < SEA) return end('splash', i);
      if (w.portals) {
        const on = w.portals.findIndex((p) => Math.hypot(p[0] - x, p[1] - y) < PORTAL_R);
        if (on < 0) leaving = -1;
        else if (on !== leaving) {
          const out = w.portals[1 - on];
          x += out[0] - w.portals[on][0];
          y += out[1] - w.portals[on][1];
          leaving = 1 - on;
        }
      }
    }
    if (i % PATH_EVERY === 0) path.push([round1(x), round1(y)]);
  }
  return end('out', max);
}

/** Digs a round hole. Brick breaks from further away, rock never does. */
export function carve(cols: string[], [hx, hy]: [number, number], r: number): string[] {
  const reach = r * 1.4;
  const out = cols.slice();
  for (let c = Math.max(0, Math.floor((hx - reach) / CELL)); c <= Math.min(COLS - 1, Math.floor((hx + reach) / CELL)); c++) {
    let next = '';
    for (let i = 0; i < cols[c].length; i++) {
      const cell = cols[c][i];
      const d = Math.hypot((c + 0.5) * CELL - hx, (i + 0.5) * CELL - hy);
      next += (cell === 'd' && d < r) || (cell === 'b' && d < reach) ? '.' : cell;
    }
    out[c] = trim(next);
  }
  return out;
}

export const trim = (col: string) => col.replace(/\.+$/, '');
