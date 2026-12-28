import { createRng } from '../../core/rng';

/**
 * Boss fights. Your ship slides along the bottom and fires by itself; you only
 * steer. Each boss has three phases with their own attacks. Everything
 * dangerous is announced: shots are slow, claws and arms light up their
 * column first.
 */

export const W = 100;
export const H = 130;
export const STEP = 1 / 120;
export const SHIP_Y = 116;
export const SHIP_R = 3.6;
export const BOSS_Y = 24;
export const BOSS_R = 13;
export const DURATION = 100;
/** Width of a claw or arm strike. */
export const COLUMN = 20;
const WARN = 1.15;
const STRIKE = 0.35;
const SHIP_SPEED = 95;
const RELOAD = 0.36;
const BALL_SPEED = 120;
const SAFE = 1.4;
const POWER = 5;

/** Storm boss: a gust blows for the last `GUST` seconds of every `GUST_EVERY`. */
const GUST_EVERY = 7;
const GUST = 3;
/** How hard a gust bends the shots, and how much it slows (or helps) the ship. */
const GUST_PULL = 10;
const GUST_SHIP = 25;

/** Per boss (one per region): health per phase, attack gap and shot speed per phase. */
export const BOSSES = [
  { hp: 26, gap: [2, 1.9, 1.85], shot: [30, 33, 35], drift: [14, 20, 25] },
  { hp: 32, gap: [1.9, 1.75, 1.7], shot: [33, 36, 39], drift: [16, 22, 28] },
  { hp: 33, gap: [2, 1.9, 1.85], shot: [33, 35, 37], drift: [16, 22, 26] },
];

export interface Shot {
  x: number;
  y: number;
  vx: number;
  vy: number;
}
export interface Strike {
  x: number;
  /** Seconds since it was announced. */
  t: number;
}

export interface Fight {
  t: number;
  x: number;
  hull: number;
  safe: number;
  boss: number;
  dir: number;
  /** Health left over all three phases. */
  hp: number;
  phaseHp: number;
  reload: number;
  attack: number;
  attacks: number;
  balls: { x: number; y: number }[];
  shots: Shot[];
  strikes: Strike[];
  crate: { x: number; y: number } | null;
  power: number;
  /** Boss was hit just now (for a flash). */
  flash: number;
  /** Quiet moment after a phase ends. */
  calm: number;
}

const spec = (r: number) => BOSSES[r - 1] ?? BOSSES[0];
/** Every lost fight tires the boss by a tenth, down to six tenths. */
export const phaseHp = (r: number, fails = 0) => Math.ceil(spec(r).hp * (1 - 0.1 * Math.min(4, fails)));
/** 0, 1 or 2. */
export const phaseOf = (f: Fight) => Math.min(2, Math.floor((f.phaseHp * 3 - f.hp) / f.phaseHp));
export const isStriking = (s: Strike) => s.t >= WARN;
export const warnShare = (s: Strike) => Math.max(0, Math.min(1, s.t / WARN));
/** 100 only for a win. */
export const scoreOf = (f: Fight) => (f.hp <= 0 ? 100 : Math.min(99, Math.floor((1 - f.hp / (f.phaseHp * 3)) * 100)));

export const init = (hull: number, r: number, fails = 0): Fight => ({
  t: 0,
  x: W / 2,
  hull,
  safe: 0,
  boss: W / 2,
  dir: 1,
  hp: phaseHp(r, fails) * 3,
  phaseHp: phaseHp(r, fails),
  reload: 0.5,
  attack: 1.6,
  attacks: 0,
  balls: [],
  shots: [],
  strikes: [],
  crate: null,
  power: 0,
  flash: 0,
  calm: 0,
});

/** Wind over the fight: direction, and whether it blows yet or is only announced. */
export function gust(t: number, seed: number, r: number): { dir: number; on: boolean } {
  const at = t % GUST_EVERY;
  if (r !== 3 || at < GUST_EVERY - GUST - 1) return { dir: 0, on: false };
  const rng = createRng((seed ^ Math.imul(Math.floor(t / GUST_EVERY) + 1, 0x85ebca6b)) >>> 0);
  return { dir: rng() < 0.5 ? -1 : 1, on: at >= GUST_EVERY - GUST };
}

function fan(f: Fight, n: number, spread: number, speed: number): Shot[] {
  const aim = Math.atan2(f.x - f.boss, SHIP_Y - BOSS_Y);
  return Array.from({ length: n }, (_, i) => {
    const a = aim + (n > 1 ? (i / (n - 1) - 0.5) * spread : 0);
    return { x: f.boss, y: BOSS_Y + 8, vx: Math.sin(a) * speed, vy: Math.cos(a) * speed };
  });
}

/** A falling row with one opening. */
function wall(gapAt: number, speed: number): Shot[] {
  const out: Shot[] = [];
  for (let x = 5; x < W; x += 9) if (Math.abs(x - gapAt) > 15) out.push({ x, y: BOSS_Y + 6, vx: 0, vy: speed * 0.85 });
  return out;
}

function strike(f: Fight, seed: number, r: number): Pick<Fight, 'shots' | 'strikes'> {
  const phase = phaseOf(f);
  const rng = createRng((seed ^ Math.imul(f.attacks + 1, 0x9e3779b1)) >>> 0);
  const speed = spec(r).shot[phase];
  const at = (x: number): Strike => ({ x: Math.max(COLUMN / 2, Math.min(W - COLUMN / 2, x)), t: 0 });
  const turn = f.attacks % 3;
  const shots: Shot[] = [];
  const strikes: Strike[] = [];
  if (r === 1) {
    if (phase === 0) shots.push(...fan(f, turn === 2 ? 3 : 1, 0.7, speed));
    else if (phase === 1) {
      if (turn === 0) strikes.push(at(f.x));
      else shots.push(...fan(f, 3, 0.8, speed));
    } else if (turn === 0) strikes.push(at(f.x), at(f.x + (f.x < W / 2 ? 34 : -34)));
    else shots.push(...fan(f, turn === 1 ? 4 : 3, 0.9, speed));
  } else if (r === 3) {
    if (phase === 0) {
      if (turn === 2) strikes.push(at(f.x), at(rng() * W));
      else shots.push(...fan(f, 3, 0.8, speed));
    } else if (phase === 1) {
      // Lightning walks across the sea.
      const dir = rng() < 0.5 ? 1 : -1;
      if (turn === 0) for (const k of [0, 1, 2]) strikes.push({ ...at(W / 2 + dir * (k - 1) * 30), t: -0.3 * k });
      else if (turn === 1) shots.push(...fan(f, 4, 1, speed));
      else shots.push(...wall(22 + rng() * 56, speed));
    } else if (turn === 0) strikes.push(at(f.x), at(f.x + (f.x < W / 2 ? 36 : -36)));
    else if (turn === 1) shots.push(...fan(f, 4, 1.1, speed));
    else shots.push(...wall(22 + rng() * 56, speed));
  } else {
    if (phase === 0) {
      if (turn === 1) strikes.push(at(f.x));
      else shots.push(...fan(f, 3, 0.75, speed));
    } else if (phase === 1) {
      if (turn === 0) shots.push(...wall(18 + rng() * 64, speed));
      else if (turn === 1) shots.push(...fan(f, 4, 0.95, speed));
      else strikes.push(at(f.x), at(rng() * W));
    } else if (turn === 0) strikes.push(at(f.x), at(f.x - 38), at(f.x + 38));
    else if (turn === 1) shots.push(...wall(18 + rng() * 64, speed));
    else shots.push(...fan(f, 4, 1.1, speed));
  }
  return { shots: [...f.shots, ...shots], strikes: [...f.strikes, ...strikes] };
}

/** Moves the fight on by one step. `to` is where the player wants the ship. */
export function step(prev: Fight, seed: number, r: number, to: number): Fight {
  if (prev.hull <= 0 || prev.hp <= 0) return prev;
  const f = { ...prev, t: prev.t + STEP };
  const dt = STEP;
  const wind = gust(f.t, seed, r);
  const push = wind.on ? wind.dir : 0;
  const move = (SHIP_SPEED + GUST_SHIP * push * Math.sign(to - f.x)) * dt;
  f.x = Math.max(SHIP_R, Math.min(W - SHIP_R, f.x + Math.max(-move, Math.min(move, to - f.x))));
  f.safe = Math.max(0, f.safe - dt);
  f.power = Math.max(0, f.power - dt);
  f.flash = Math.max(0, f.flash - dt);
  f.calm = Math.max(0, f.calm - dt);
  const phase = phaseOf(f);

  f.boss += f.dir * spec(r).drift[phase] * dt;
  if (f.boss > W - BOSS_R - 4) f.dir = -1;
  if (f.boss < BOSS_R + 4) f.dir = 1;

  f.reload -= dt;
  if (f.reload <= 0) {
    f.reload = RELOAD;
    const from = f.power > 0 ? [-4, 0, 4] : [0];
    f.balls = [...f.balls, ...from.map((dx) => ({ x: f.x + dx, y: SHIP_Y - 6 }))];
  }
  f.balls = f.balls.flatMap((b) => {
    const y = b.y - BALL_SPEED * dt;
    if (Math.hypot(b.x - f.boss, (y - BOSS_Y) * 1.2) < BOSS_R) {
      f.hp -= 1;
      f.flash = 0.12;
      return [];
    }
    return y < -4 ? [] : [{ x: b.x, y }];
  });
  if (f.hp <= 0) return { ...f, hp: 0, shots: [], strikes: [] };
  if (phaseOf(f) !== phase) {
    // The sea clears, a crate floats down and the next phase takes a breath.
    f.shots = [];
    f.strikes = [];
    f.calm = 2;
    f.attack = 2.2;
    f.crate = { x: f.boss < W / 2 ? W * 0.72 : W * 0.28, y: BOSS_Y + 10 };
  }

  f.attack -= dt;
  if (f.attack <= 0) {
    Object.assign(f, strike(f, seed, r));
    f.attacks++;
    f.attack = spec(r).gap[phaseOf(f)];
  }

  let hit = false;
  f.shots = f.shots.flatMap((s) => {
    const vx = s.vx + push * GUST_PULL * dt;
    const n = { ...s, vx, x: s.x + vx * dt, y: s.y + s.vy * dt };
    if (Math.hypot(n.x - f.x, n.y - SHIP_Y) < SHIP_R + 1.2) {
      hit = true;
      return f.safe > 0 ? [n] : [];
    }
    return n.y > H + 4 || n.x < -6 || n.x > W + 6 ? [] : [n];
  });
  f.strikes = f.strikes.flatMap((s) => {
    const n = { ...s, t: s.t + dt };
    if (isStriking(n) && Math.abs(f.x - n.x) < COLUMN / 2 + SHIP_R * 0.4) hit = true;
    return n.t > WARN + STRIKE ? [] : [n];
  });
  if (f.crate) {
    const c = { ...f.crate, y: f.crate.y + 24 * dt };
    const got = Math.hypot(c.x - f.x, c.y - SHIP_Y) < 8;
    if (got) f.power = POWER;
    f.crate = got || c.y > H + 4 ? null : c;
  }
  if (hit && f.safe <= 0) {
    f.hull -= 1;
    f.safe = SAFE;
  }
  return f;
}
