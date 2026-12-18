import { createRng, type Rng } from '../../core/rng';
import type { GameResult, PlayerId } from '../../core/types';

/**
 * Robot Programı: every player secretly programs a few commands for their
 * robot, then all programs run at the same time, step by step.
 *
 * - Robots push each other: walking into a robot shoves it (and anything
 *   behind it) one cell. A rock stops the whole line.
 * - Pushed off the board or into a pit, a robot falls: it loses 2 💎, the
 *   robot that pushed it gains 2, and it comes back at its start next round.
 * - 🔫 Lazer shoots straight ahead and steals 1 💎 from the first robot hit.
 * - 💎 gems are worth 1, the 🌟 star (every other round, in the middle) 3.
 *
 * Within a step the robots act one after the other; who goes first rotates
 * every round so nobody always has the edge. The host keeps the programs
 * secret until everyone is ready (or the planning clock runs out).
 */

export type Dir = 0 | 1 | 2 | 3; // up, right, down, left
export const DXY: Record<Dir, [number, number]> = { 0: [0, -1], 1: [1, 0], 2: [0, 1], 3: [-1, 0] };

/** f1/f2 forward, b1 back, tl/tr turn, ut U-turn, lz laser, w wait. */
export type Cmd = 'f1' | 'f2' | 'b1' | 'tl' | 'tr' | 'ut' | 'lz' | 'w';
export const CMDS: Cmd[] = ['f1', 'f2', 'b1', 'tl', 'tr', 'ut', 'lz', 'w'];
export const MAX_LASERS = 2;

export const ROUNDS = 6;
export const FALL_LOSS = 2;
export const PUSH_BONUS = 2;
export const STAR_VALUE = 3;
/** How long each executed step is shown before the next one. */
export const STEP_SHOW_MS = 1100;
/** Extra pause after the last step so everyone can read the result. */
export const SHOW_TAIL_MS = 2500;

export interface LevelInfo {
  /** Commands per program. */
  len: number;
  planMs: number;
  /** Share of cells that are pits. */
  pits: number;
}
export const LEVELS: LevelInfo[] = [
  { len: 3, planMs: 60_000, pits: 0.04 },
  { len: 5, planMs: 45_000, pits: 0.06 },
  { len: 5, planMs: 30_000, pits: 0.09 },
];

export interface Bot {
  x: number;
  y: number;
  dir: Dir;
  score: number;
  /** Fell this round: off the board until the round ends. */
  down: boolean;
}

export interface Gem {
  x: number;
  y: number;
  v: number;
}

export type RobotEvent =
  | { k: 'gem'; who: PlayerId; v: number; x: number; y: number }
  | { k: 'fall'; who: PlayerId; by: PlayerId | null; lost: number }
  | { k: 'shot'; by: PlayerId; who: PlayerId | null; stole: boolean }
  | { k: 'block'; who: PlayerId };

export interface Shot {
  by: PlayerId;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

/** Board after one executed step, for the replay. */
export interface Frame {
  bots: Record<PlayerId, Bot>;
  events: RobotEvent[];
  shots: Shot[];
}

export interface Replay {
  round: number;
  order: PlayerId[];
  programs: Record<PlayerId, Cmd[]>;
  start: Record<PlayerId, Bot>;
  gems: Gem[];
  frames: Frame[];
}

export interface RobotState {
  level: number;
  size: number;
  /** Row by row: '.' floor, '#' rock, 'o' pit. */
  map: string;
  order: PlayerId[];
  gone: PlayerId[];
  bots: Record<PlayerId, Bot>;
  spawns: Record<PlayerId, { x: number; y: number; dir: Dir }>;
  gems: Gem[];
  round: number;
  phase: 'plan' | 'show' | 'over';
  phaseEnd: number;
  /** Sealed programs of this round; null in the public copy. */
  programs: Record<PlayerId, Cmd[]> | null;
  ready: PlayerId[];
  replay: Replay | null;
  seed: number;
  epoch: number;
}

export type RobotAction = { t: 'prog'; cmds: Cmd[] };

export function sizeFor(players: number): number {
  return players <= 4 ? 9 : players <= 6 ? 10 : 11;
}

const at = (size: number, x: number, y: number) => y * size + x;
export const inside = (size: number, x: number, y: number) => x >= 0 && y >= 0 && x < size && y < size;
export const cell = (s: Pick<RobotState, 'size' | 'map'>, x: number, y: number) =>
  inside(s.size, x, y) ? s.map[at(s.size, x, y)] : ' ';

/** Start cells, one inside the edge, spread out for any player count. */
export function spawnCells(size: number): { x: number; y: number; dir: Dir }[] {
  const e = size - 2;
  const m = Math.floor(size / 2);
  return [
    { x: 1, y: 1, dir: 2 },
    { x: e, y: e, dir: 0 },
    { x: e, y: 1, dir: 2 },
    { x: 1, y: e, dir: 0 },
    { x: m, y: 1, dir: 2 },
    { x: m, y: e, dir: 0 },
    { x: 1, y: m, dir: 1 },
    { x: e, y: m, dir: 3 },
  ];
}

export function makeMap(size: number, pits: number, rng: Rng): string {
  // Retry a few times so every board has some pits to push robots into.
  let map = '';
  for (let attempt = 0; attempt < 30; attempt++) {
    map = drawMap(size, pits, rng);
    if ([...map].filter((c) => c === 'o').length >= Math.round(size * size * pits * 0.6)) break;
  }
  return map;
}

function drawMap(size: number, pits: number, rng: Rng): string {
  const cells = Array<string>(size * size).fill('.');
  const half = Math.ceil(size / 2);
  for (let y = 0; y < half; y++)
    for (let x = 0; x < half; x++) {
      const r = rng();
      const c = r < 0.07 ? '#' : r < 0.07 + pits * 1.4 ? 'o' : '.';
      if (c === '.') continue;
      for (const [mx, my] of [
        [x, y],
        [size - 1 - x, y],
        [x, size - 1 - y],
        [size - 1 - x, size - 1 - y],
      ])
        cells[at(size, mx, my)] = c;
    }
  const m = Math.floor(size / 2);
  const free = (x: number, y: number) => {
    if (inside(size, x, y)) cells[at(size, x, y)] = '.';
  };
  // Start cells and the two cells in front of them stay clear, so a robot is
  // never doomed before it moves; the middle stays clear for the star.
  for (const sp of spawnCells(size)) {
    const [dx, dy] = DXY[sp.dir];
    for (let i = 0; i < 3; i++) free(sp.x + dx * i, sp.y + dy * i);
  }
  free(m, m);
  return cells.join('');
}

function freeCells(s: Pick<RobotState, 'size' | 'map' | 'bots' | 'gems' | 'order' | 'gone'>): [number, number][] {
  const out: [number, number][] = [];
  for (let y = 0; y < s.size; y++)
    for (let x = 0; x < s.size; x++) {
      if (cell(s, x, y) !== '.') continue;
      if (s.gems.some((g) => g.x === x && g.y === y)) continue;
      if (onBoard(s).some((p) => s.bots[p].x === x && s.bots[p].y === y)) continue;
      out.push([x, y]);
    }
  return out;
}

export const active = (s: Pick<RobotState, 'order' | 'gone'>) => s.order.filter((p) => !s.gone.includes(p));
const onBoard = (s: Pick<RobotState, 'order' | 'gone' | 'bots'>) => active(s).filter((p) => !s.bots[p].down);

function refill(s: RobotState): RobotState {
  const rng = createRng((s.seed ^ (s.round * 7919 + s.epoch * 104729)) >>> 0);
  const gems = s.gems.slice();
  const t = { ...s, gems };
  const m = Math.floor(s.size / 2);
  if (s.round % 2 === 0 && !gems.some((g) => g.v === STAR_VALUE)) {
    const mid = freeCells(t).find(([x, y]) => x === m && y === m);
    const spot = mid ?? freeCells(t)[Math.floor(rng() * freeCells(t).length)];
    if (spot) gems.push({ x: spot[0], y: spot[1], v: STAR_VALUE });
  }
  const want = active(s).length + 3;
  while (gems.filter((g) => g.v === 1).length < want) {
    const free = freeCells(t);
    if (!free.length) break;
    const [x, y] = free[Math.floor(rng() * free.length)];
    gems.push({ x, y, v: 1 });
  }
  return t;
}

export function init(players: PlayerId[], rng: Rng, level = 1, now = 0): RobotState {
  const lv = LEVELS[level] ?? LEVELS[1];
  const size = sizeFor(players.length);
  const seed = Math.floor(rng() * 0xffffffff) >>> 0;
  const map = makeMap(size, lv.pits, rng);
  const cells = spawnCells(size);
  const spawns = Object.fromEntries(players.map((p, i) => [p, cells[i % cells.length]]));
  const bots = Object.fromEntries(players.map((p) => [p, { x: spawns[p].x, y: spawns[p].y, dir: spawns[p].dir, score: 0, down: false }]));
  const s: RobotState = {
    level: LEVELS[level] ? level : 1,
    size,
    map,
    order: players.slice(),
    gone: [],
    bots,
    spawns,
    gems: [],
    round: 1,
    phase: 'plan',
    phaseEnd: now ? now + lv.planMs : 0,
    programs: {},
    ready: [],
    replay: null,
    seed,
    epoch: 0,
  };
  return refill(s);
}

export function validProgram(cmds: unknown, len: number): cmds is Cmd[] {
  if (!Array.isArray(cmds) || cmds.length !== len) return false;
  if (!cmds.every((c) => (CMDS as unknown[]).includes(c))) return false;
  return cmds.filter((c) => c === 'lz').length <= MAX_LASERS;
}

/** Who acts first in a round (rotates every round). */
export function turnOrder(s: Pick<RobotState, 'order' | 'gone' | 'round'>): PlayerId[] {
  const a = active(s);
  if (!a.length) return a;
  const k = (s.round - 1) % a.length;
  return [...a.slice(k), ...a.slice(0, k)];
}

const clone = (bots: Record<PlayerId, Bot>) => Object.fromEntries(Object.entries(bots).map(([k, b]) => [k, { ...b }]));

/**
 * Runs the programs on the board. Pure: returns the frames and the final
 * bots and gems. Used by the host and by the view's path preview.
 */
export function execute(
  s: Pick<RobotState, 'size' | 'map' | 'gems'>,
  startBots: Record<PlayerId, Bot>,
  order: PlayerId[],
  programs: Record<PlayerId, Cmd[]>,
  len: number,
): { frames: Frame[]; bots: Record<PlayerId, Bot>; gems: Gem[] } {
  const bots = clone(startBots);
  let gems = s.gems.slice();
  const frames: Frame[] = [];
  const botAt = (x: number, y: number) => order.find((p) => !bots[p].down && bots[p].x === x && bots[p].y === y);

  for (let i = 0; i < len; i++) {
    const events: RobotEvent[] = [];
    const shots: Shot[] = [];

    const fall = (who: PlayerId, by: PlayerId | null) => {
      const b = bots[who];
      b.down = true;
      const lost = Math.min(FALL_LOSS, b.score);
      b.score -= lost;
      if (by && by !== who) bots[by].score += PUSH_BONUS;
      events.push({ k: 'fall', who, by: by && by !== who ? by : null, lost });
    };
    const arrive = (who: PlayerId, by: PlayerId) => {
      const b = bots[who];
      const c = cell(s, b.x, b.y);
      if (c === ' ' || c === 'o') return fall(who, by);
      const g = gems.find((x) => x.x === b.x && x.y === b.y);
      if (g) {
        gems = gems.filter((x) => x !== g);
        b.score += g.v;
        events.push({ k: 'gem', who, v: g.v, x: g.x, y: g.y });
      }
    };
    /** One cell in direction d, pushing whatever is in the way. False when blocked. */
    const move = (who: PlayerId, d: Dir): boolean => {
      const [dx, dy] = DXY[d];
      const chain = [who];
      let x = bots[who].x + dx;
      let y = bots[who].y + dy;
      for (let other = botAt(x, y); other; other = botAt(x, y)) {
        chain.push(other);
        x += dx;
        y += dy;
      }
      if (cell(s, x, y) === '#') {
        events.push({ k: 'block', who });
        return false;
      }
      for (let j = chain.length - 1; j >= 0; j--) {
        bots[chain[j]].x += dx;
        bots[chain[j]].y += dy;
      }
      for (let j = chain.length - 1; j >= 0; j--) arrive(chain[j], who);
      return true;
    };

    for (const id of order) {
      const b = bots[id];
      if (b.down) continue;
      const c = programs[id]?.[i] ?? 'w';
      if (c === 'f1') move(id, b.dir);
      else if (c === 'f2') {
        if (move(id, b.dir) && !b.down) move(id, b.dir);
      } else if (c === 'b1') move(id, ((b.dir + 2) % 4) as Dir);
      else if (c === 'tl') b.dir = ((b.dir + 3) % 4) as Dir;
      else if (c === 'tr') b.dir = ((b.dir + 1) % 4) as Dir;
      else if (c === 'ut') b.dir = ((b.dir + 2) % 4) as Dir;
      else if (c === 'lz') {
        const [dx, dy] = DXY[b.dir];
        let x = b.x + dx;
        let y = b.y + dy;
        let hit: PlayerId | undefined;
        while (inside(s.size, x, y) && cell(s, x, y) !== '#') {
          hit = botAt(x, y);
          if (hit) break;
          x += dx;
          y += dy;
        }
        shots.push({ by: id, x1: b.x, y1: b.y, x2: x, y2: y });
        const stole = !!hit && bots[hit].score > 0;
        if (hit && stole) {
          bots[hit].score -= 1;
          b.score += 1;
        }
        events.push({ k: 'shot', by: id, who: hit ?? null, stole });
      }
    }
    frames.push({ bots: clone(bots), events, shots });
  }
  return { frames, bots, gems };
}

function resolve(s: RobotState, now: number): RobotState {
  const len = LEVELS[s.level].len;
  const order = turnOrder(s);
  const programs = Object.fromEntries(
    order.map((p) => [p, s.programs?.[p] && validProgram(s.programs[p], len) ? s.programs[p] : Array<Cmd>(len).fill('w')]),
  );
  const { frames, bots, gems } = execute(s, s.bots, order, programs, len);
  const replay: Replay = { round: s.round, order, programs, start: clone(s.bots), gems: s.gems, frames };
  return {
    ...s,
    bots,
    gems,
    phase: 'show',
    phaseEnd: now + len * STEP_SHOW_MS + SHOW_TAIL_MS,
    programs: {},
    ready: [],
    replay,
  };
}

/** Fallen robots come back at their start (or the nearest free floor). */
function respawn(s: RobotState): RobotState {
  const bots = clone(s.bots);
  const t = { ...s, bots };
  for (const p of active(s)) {
    if (!bots[p].down) continue;
    const sp = s.spawns[p];
    const free = freeCells({ ...t, gems: [] }).sort(
      (a, b) => Math.abs(a[0] - sp.x) + Math.abs(a[1] - sp.y) - (Math.abs(b[0] - sp.x) + Math.abs(b[1] - sp.y)),
    );
    const [x, y] = free[0] ?? [sp.x, sp.y];
    bots[p] = { ...bots[p], x, y, dir: sp.dir, down: false };
    // A gem under the new spot is picked up right away.
    const g = t.gems.find((g) => g.x === x && g.y === y);
    if (g) {
      t.gems = t.gems.filter((x) => x !== g);
      bots[p].score += g.v;
    }
  }
  return t;
}

function nextRound(s: RobotState, now: number): RobotState {
  if (s.round >= ROUNDS) return { ...s, phase: 'over', phaseEnd: 0 };
  const t = respawn({ ...s, round: s.round + 1 });
  return refill({ ...t, phase: 'plan', phaseEnd: now + LEVELS[s.level].planMs, programs: {}, ready: [] });
}

export function act(s: RobotState, id: PlayerId, a: RobotAction, now: number): RobotState | null {
  if (s.phase !== 'plan' || s.programs === null || !active(s).includes(id)) return null;
  if (a?.t !== 'prog' || !validProgram(a.cmds, LEVELS[s.level].len)) return null;
  const programs = { ...s.programs, [id]: a.cmds.slice() };
  const ready = s.ready.includes(id) ? s.ready : [...s.ready, id];
  const t = { ...s, programs, ready };
  return active(t).every((p) => ready.includes(p)) ? resolve(t, now) : t;
}

export function tick(s: RobotState, now: number): RobotState {
  if (s.phase === 'over') return s;
  if (!s.phaseEnd) {
    const len = s.phase === 'plan' ? LEVELS[s.level].planMs : SHOW_TAIL_MS;
    return { ...s, phaseEnd: now + len };
  }
  if (now < s.phaseEnd) return s;
  return s.phase === 'plan' ? resolve(s, now) : nextRound(s, now);
}

export function drop(s: RobotState, id: PlayerId, now: number): RobotState {
  if (s.gone.includes(id) || !s.order.includes(id)) return s;
  const t: RobotState = { ...s, gone: [...s.gone, id], ready: s.ready.filter((p) => p !== id) };
  if (t.phase === 'over') return t;
  if (active(t).length < 2) return { ...t, phase: 'over', phaseEnd: 0 };
  if (t.phase === 'plan' && t.programs && active(t).every((p) => t.ready.includes(p))) return resolve(t, now);
  return t;
}

export function publicView(s: RobotState): RobotState {
  return { ...s, programs: null };
}

export function privateView(s: RobotState, id: PlayerId): { cmds: Cmd[] } | null {
  const cmds = s.phase === 'plan' ? s.programs?.[id] : undefined;
  return cmds ? { cmds } : null;
}

/** A new host does not know the sealed programs: everyone programs this round again. */
export function restore(pub: RobotState): RobotState {
  return { ...pub, programs: {}, ready: pub.phase === 'plan' ? [] : pub.ready, phaseEnd: 0, epoch: pub.epoch + 1 };
}

export function scores(s: RobotState): Record<PlayerId, number> {
  return Object.fromEntries(s.order.map((p) => [p, s.bots[p].score]));
}

export function result(s: RobotState): GameResult | null {
  if (s.phase !== 'over') return null;
  const stayed = active(s).sort((a, b) => s.bots[b].score - s.bots[a].score);
  const ranking: PlayerId[][] = [];
  for (const id of stayed) {
    const last = ranking[ranking.length - 1];
    if (last && s.bots[last[0]].score === s.bots[id].score) last.push(id);
    else ranking.push([id]);
  }
  if (s.gone.length) ranking.push(s.gone.slice());
  const top = stayed[0];
  return {
    ranking,
    scores: Object.fromEntries(stayed.map((p) => [p, s.bots[p].score])),
    summary: top === undefined ? undefined : `Kazanan robot ${s.bots[top].score} 💎 topladı.`,
  };
}
