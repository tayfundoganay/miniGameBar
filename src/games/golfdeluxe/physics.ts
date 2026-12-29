import { H, W, type DeluxeCourse, type Mill, type Point, type Rect } from './courses';

/**
 * Ball physics of Mini Golf Deluxe. Obstacles move with the clock of the hole,
 * so a shot is fully described by where, how hard and *when* it was hit. Only
 * exactly rounded math is used (no Math.sin and friends): every device
 * computes the same path.
 */

export const BALL_R = 2.1;
export const GIANT_R = 3.6;
export const HOLE_R = 4.4;
export const PORTAL_R = 5;
export const WELL_CORE = 4;
export const GEM_R = 4.6;
export const BOX_R = 5.6;
export const MILL_THICK = 1.3;
export const HUB_R = 3;
export const MAX_V = 175;
/** Faster balls jump over the hole. */
const SINK_V = 95;
const MAGNET_SINK_V = 150;
const MAGNET_REACH = 26;
const TOP_V = 240;
const FRICTION = 38;
const DRAG = 0.55;
const SAND = 6;
const ICE = 0.28;
const PUSH = 300;
const WELL_PULL = 190;
export const RAMP_V = 40;
const AIR_S = 0.62;
export const FPS = 60;
const SUB = 3;
export const MAX_FRAMES = FPS * 6.5;
/** From this frame on the ground gets heavier until the ball stops. */
const TIRED = FPS * 3.5;
/** Substeps a resting ball waits for a drifting hole. */
const LANE_WAIT = FPS * SUB * 1.2;

/** What changes a single shot. */
export type Effect = 'ghost' | 'magnet' | 'giant' | 'ice';

/** Cosine and sine of an angle given in full turns. */
export function turn(u: number): Point {
  const q = (u - Math.floor(u)) * 4;
  const n = Math.floor(q);
  const a = (q - n) * 1.5707963267948966;
  const z = a * a;
  const s = a * (1 - (z / 6) * (1 - (z / 20) * (1 - (z / 42) * (1 - (z / 72) * (1 - z / 110)))));
  const c = 1 - (z / 2) * (1 - (z / 12) * (1 - (z / 30) * (1 - (z / 56) * (1 - (z / 90) * (1 - z / 132)))));
  return n === 0 ? [c, s] : n === 1 ? [-s, c] : n === 2 ? [-c, -s] : [s, -c];
}

/** 0 → 1 → 0 over one period, and its speed per second. */
export function sway(t: number, period: number): Point {
  const u = t / period;
  const f = (u - Math.floor(u)) * 2;
  return f < 1 ? [f, 2 / period] : [2 - f, -2 / period];
}

export function holeAt(c: DeluxeCourse, t: number): Point {
  if (!c.roam) return c.hole;
  const [k] = sway(t, c.roam.period);
  return [c.hole[0] + c.roam.d[0] * k, c.hole[1] + c.roam.d[1] * k];
}

/** Directions of a mill's arms at `t`. */
export const armsAt = (m: Mill, t: number): Point[] => Array.from({ length: m.arms }, (_, i) => turn((m.phase ?? 0) + t / m.period + i / m.arms));

const inside = (x: number, y: number, [rx, ry, rw, rh]: Rect) => x >= rx && x <= rx + rw && y >= ry && y <= ry + rh;
const near = (x: number, y: number, [px, py]: Point, r: number) => (x - px) * (x - px) + (y - py) * (y - py) < r * r;

/** Squared distance to the segment p → p + d. */
function toSegment(x: number, y: number, p: Point, d: Point): number {
  const k = Math.max(0, Math.min(1, ((x - p[0]) * d[0] + (y - p[1]) * d[1]) / (d[0] * d[0] + d[1] * d[1])));
  const dx = x - p[0] - d[0] * k;
  const dy = y - p[1] - d[1] * k;
  return dx * dx + dy * dy;
}

export interface Path {
  /** Ball position and height (0-1, from ramps) per frame at FPS. */
  frames: [number, number, number][];
  in: boolean;
  water: boolean;
  /** Frames with a hard hit, a portal jump or a take-off, for effects. */
  bounces: number[];
  portals: number[];
  /** Index and frame of the gems and boxes the ball rolled over. */
  gems: Point[];
  boxes: Point[];
}

/** Rolls the ball. `t0` is the second on the hole's clock when it was hit. */
export function simulate(c: DeluxeCourse, from: Point, v: Point, t0: number, fx: readonly Effect[] = [], maxFrames = MAX_FRAMES): Path {
  let [x, y] = from;
  let [vx, vy] = v;
  let air = 0;
  const ghost = fx.includes('ghost');
  const magnet = fx.includes('magnet');
  const slick = fx.includes('ice');
  const R = fx.includes('giant') ? GIANT_R : BALL_R;
  const sinkV = magnet ? MAGNET_SINK_V : SINK_V;
  const path: Path = { frames: [[x, y, 0]], in: false, water: false, bounces: [], portals: [], gems: [], boxes: [] };
  const dt = 1 / (FPS * SUB);
  // A ball lying on a portal must roll off it before it works again.
  let locked = !!c.portals?.some((pair) => pair.some((p) => near(x, y, p, PORTAL_R)));

  /** Bounce off a surface with normal n that itself moves at (mx, my). */
  const bounce = (nx: number, ny: number, keep: number, f: number, mx = 0, my = 0) => {
    const rel = (vx - mx) * nx + (vy - my) * ny;
    if (rel >= 0) return;
    vx -= (1 + keep) * rel * nx;
    vy -= (1 + keep) * rel * ny;
    if (rel < -8 && path.bounces[path.bounces.length - 1] !== f) path.bounces.push(f);
  };
  const hitRound = (cx: number, cy: number, min: number, keep: number, f: number, mx = 0, my = 0) => {
    const dx = x - cx;
    const dy = y - cy;
    const d2 = dx * dx + dy * dy;
    if (d2 >= min * min || d2 === 0) return;
    const d = Math.sqrt(d2);
    x = cx + (dx / d) * min;
    y = cy + (dy / d) * min;
    bounce(dx / d, dy / d, keep, f, mx, my);
  };
  const hitRect = ([rx, ry, rw, rh]: Rect, f: number, mx = 0, my = 0) => {
    if (!inside(x, y, [rx, ry, rw, rh])) {
      hitRound(Math.max(rx, Math.min(x, rx + rw)), Math.max(ry, Math.min(y, ry + rh)), R, 0.78, f, mx, my);
      return;
    }
    // Centre inside (landed on it, or lost the ghost effect there): out on the nearest free side.
    const ways: [number, number, number][] = [];
    if (rx - R >= R) ways.push([x - rx, -1, 0]);
    if (rx + rw + R <= W - R) ways.push([rx + rw - x, 1, 0]);
    if (ry - R >= R) ways.push([y - ry, 0, -1]);
    if (ry + rh + R <= H - R) ways.push([ry + rh - y, 0, 1]);
    const best = ways.sort((a, b) => a[0] - b[0])[0];
    if (!best) return;
    x += best[1] * (best[0] + R);
    y += best[2] * (best[0] + R);
    bounce(best[1], best[2], 0.78, f, mx, my);
  };
  /** Moving obstacles pass over a ball at rest, so a shot from under one starts free of it. */
  const free = new Set<object>();
  /** Lying in the lane of a drifting hole: worth a short wait, it may come by. */
  const inLane = () => !!c.roam && toSegment(x, y, c.hole, c.roam.d) < (HOLE_R - 0.4) * (HOLE_R - 0.4);
  let idle = 0;

  for (let f = 1; f <= maxFrames; f++) {
    for (let k = 0; k < SUB; k++) {
      const t = t0 + ((f - 1) * SUB + k + 1) * dt;
      const flying = air > 0;
      if (flying) air = Math.max(0, air - dt);
      else {
        const speed = Math.sqrt(vx * vx + vy * vy);
        const inWall = ghost && !!c.walls?.some((r) => inside(x, y, r));
        let ax = 0;
        let ay = 0;
        for (const b of c.boost ?? []) if (inside(x, y, b.r)) (ax += b.d[0] * PUSH), (ay += b.d[1] * PUSH);
        for (const [wx, wy, reach] of c.wells ?? []) {
          const d = Math.sqrt((x - wx) * (x - wx) + (y - wy) * (y - wy));
          if (d >= reach || d === 0) continue;
          const g = (WELL_PULL * (1 - d / reach)) / d;
          ax += (wx - x) * g;
          ay += (wy - y) * g;
        }
        const hole = holeAt(c, t);
        if (magnet) {
          const d = Math.sqrt((x - hole[0]) * (x - hole[0]) + (y - hole[1]) * (y - hole[1]));
          if (d < MAGNET_REACH && d > 0) {
            ax += ((hole[0] - x) / d) * 210;
            ay += ((hole[1] - y) / d) * 210;
          }
        }
        let grip = FRICTION;
        if (c.sand?.some((r) => inside(x, y, r))) grip *= SAND;
        else if (slick || c.ice?.some((r) => inside(x, y, r))) grip *= ICE;
        // Nobody should watch a ball glide or circle for ten seconds.
        if (f > TIRED) grip *= 1 + (f - TIRED) / 20;
        const pulled = ax * ax + ay * ay > grip * grip;
        if (speed < 1.2 && !pulled && !inWall && (!inLane() || ++idle > LANE_WAIT)) return path;
        if (inWall) {
          // A ghost never stops inside a wall.
          if (speed > 0 && speed < 25) (vx *= 25 / speed), (vy *= 25 / speed);
        } else {
          const slow = (grip + (speed * DRAG * grip) / FRICTION) * dt;
          const keep = speed > slow ? (speed - slow) / speed : 0;
          vx = vx * keep + ax * dt;
          vy = vy * keep + ay * dt;
        }
        const now2 = vx * vx + vy * vy;
        if (now2 > TOP_V * TOP_V) {
          const cut = TOP_V / Math.sqrt(now2);
          vx *= cut;
          vy *= cut;
        }
      }
      x += vx * dt;
      y += vy * dt;
      if (x < R) (x = R), bounce(1, 0, 0.78, f);
      if (x > W - R) (x = W - R), bounce(-1, 0, 0.78, f);
      if (y < R) (y = R), bounce(0, 1, 0.78, f);
      if (y > H - R) (y = H - R), bounce(0, -1, 0.78, f);
      c.gems.forEach((g, i) => {
        if (near(x, y, g, GEM_R) && !path.gems.some((h) => h[0] === i)) path.gems.push([i, f]);
      });
      c.boxes.forEach((b, i) => {
        if (near(x, y, b, BOX_R) && !path.boxes.some((h) => h[0] === i)) path.boxes.push([i, f]);
      });
      if (air > 0) continue;

      const first = f === 1 && k === 0;
      if (!ghost) {
        for (const r of c.walls ?? []) hitRect(r, f);
        for (const [bx, by, br] of c.bumps ?? []) hitRound(bx, by, br + R, 1, f);
        for (const s of c.sliders ?? []) {
          const [p, u] = sway(t, s.period);
          const at: Rect = [s.r[0] + s.d[0] * p, s.r[1] + s.d[1] * p, s.r[2], s.r[3]];
          const on = inside(x, y, [at[0] - R, at[1] - R, at[2] + 2 * R, at[3] + 2 * R]);
          if (first && on) free.add(s);
          if (free.has(s) && on) continue;
          free.delete(s);
          hitRect(at, f, s.d[0] * u, s.d[1] * u);
        }
        for (const m of c.mills ?? []) {
          if (!near(x, y, [m.x, m.y], m.len + MILL_THICK + R)) continue;
          hitRound(m.x, m.y, HUB_R + R, 0.78, f);
          const w = 6.283185307179586 / m.period;
          const arms = armsAt(m, t).map(([dx, dy]) => [dx, dy, Math.max(0, Math.min(m.len, (x - m.x) * dx + (y - m.y) * dy))]);
          const on = arms.some(([dx, dy, s]) => near(x, y, [m.x + dx * s, m.y + dy * s], MILL_THICK + R));
          if (first && on) free.add(m);
          if (free.has(m) && on) continue;
          free.delete(m);
          for (const [dx, dy, s] of arms) {
            hitRound(m.x + dx * s, m.y + dy * s, MILL_THICK + R, 0.5, f, -dy * s * w, dx * s * w);
          }
        }
      }
      if (c.portals) {
        const pair = c.portals.find((p) => near(x, y, p[0], PORTAL_R - 1) || near(x, y, p[1], PORTAL_R - 1));
        if (pair && !locked) {
          [x, y] = near(x, y, pair[0], PORTAL_R - 1) ? pair[1] : pair[0];
          locked = true;
          path.portals.push(f);
        } else if (locked && !c.portals.some((p) => near(x, y, p[0], PORTAL_R) || near(x, y, p[1], PORTAL_R))) locked = false;
      }
      const hole = holeAt(c, t);
      if (near(x, y, hole, HOLE_R) && vx * vx + vy * vy < sinkV * sinkV) {
        path.frames.push([hole[0], hole[1], 0]);
        path.in = true;
        return path;
      }
      if (c.water?.some((r) => inside(x, y, r)) || c.wells?.some(([wx, wy]) => near(x, y, [wx, wy], WELL_CORE))) {
        path.frames.push([x, y, 0]);
        path.water = true;
        return path;
      }
      if (!flying && c.ramps?.some(({ r, d }) => inside(x, y, r) && vx * d[0] + vy * d[1] > RAMP_V)) {
        air = AIR_S;
        path.bounces.push(f);
      }
    }
    const h = air / AIR_S;
    path.frames.push([x, y, 4 * h * (1 - h)]);
  }
  return path;
}
