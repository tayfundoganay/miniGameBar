import { createRng, secretSeed, shuffle, type Rng } from '../../core/rng';
import { splitAlternate, teamResult } from '../../core/teams';
import type { GameResult, PlayerId } from '../../core/types';

/**
 * Kaptanlar Savaşı: Kör Kaptan as a team battle in stages. Two teams sail on
 * the same sea at the same time, each from its own harbour (opposite corners;
 * the chart is point-symmetric, so both sides are equally hard). In each team
 * the captain sees the chart but cannot steer, the crew rows but sees no
 * rocks. A treasure belongs to whoever reaches it first.
 *
 * The game runs through stages (Koy → Açık Deniz → Fırtına…): every stage the
 * sea gets bigger and harder, treasures are worth more, and from the second
 * stage on the captains get a cannon to hit a nearby enemy ship. Captains
 * rotate inside each team every stage. The team with the most points after
 * the last stage wins.
 */

export const START_HP = 3;
export const READY_MS = 4_000;
export const PAUSE_MS = 9_000;
export const CANNON_RANGE = 2;
export const CANNON_COOLDOWN_MS = 8_000;
export const ORDERS = ['⬆ Kuzey', '➡ Doğu', '⬇ Güney', '⬅ Batı', '✋ Dur!', '2️⃣ İki kare', '3️⃣ Üç kare', '⚠️ Dikkat!', '🏃 Hızlı!', '👏 Aferin'];
export const DIRS = [
  { dr: -1, dc: 0 },
  { dr: 0, dc: 1 },
  { dr: 1, dc: 0 },
  { dr: 0, dc: -1 },
];

export interface StageDef {
  name: string;
  icon: string;
  /** Odd, so the middle cell holds the big treasure. */
  n: number;
  /** Rock pairs (each rock has its mirror). */
  rocks: number;
  /** Treasure pairs (plus the 💎 in the middle). */
  pairs: number;
  /** Whirlpool pairs. */
  whirls: number;
  cannon: boolean;
  sailMs: number;
}

export const STAGES: StageDef[] = [
  { name: 'Koy', icon: '🏝️', n: 7, rocks: 4, pairs: 2, whirls: 0, cannon: false, sailMs: 75_000 },
  { name: 'Açık Deniz', icon: '🌊', n: 9, rocks: 7, pairs: 3, whirls: 1, cannon: true, sailMs: 90_000 },
  { name: 'Fırtına', icon: '⛈️', n: 11, rocks: 11, pairs: 4, whirls: 2, cannon: true, sailMs: 105_000 },
  { name: 'Kraken Körfezi', icon: '🐙', n: 11, rocks: 15, pairs: 4, whirls: 4, cannon: true, sailMs: 110_000 },
];

/** Per level: how many stages and how rocky the sea is. */
export const LEVELS = [
  { stages: 3, rockMul: 0.6, timeMul: 1.15 },
  { stages: 3, rockMul: 1, timeMul: 1 },
  { stages: 4, rockMul: 1.25, timeMul: 0.9 },
];

export interface SeaMap {
  rocks: number[];
  /** Treasure cells; the middle one is the 💎. */
  treasures: number[];
  whirls: number[];
}

export interface Ship {
  pos: number;
  hp: number;
  sunk: boolean;
  /** Host clock when the cannon can fire again. */
  reload: number;
}

export interface StageLog {
  stage: number;
  /** Points each team scored in that stage (treasures, sinking, stage win). */
  pts: [number, number];
  winner: number;
}

export type Phase = 'sail' | 'pause' | 'over';

export interface SavasState {
  level: number;
  teams: PlayerId[][];
  gone: PlayerId[];
  /** 1-based stage number. */
  stage: number;
  stages: number;
  n: number;
  captains: [PlayerId | null, PlayerId | null];
  oars: Record<PlayerId, number[]>;
  phase: Phase;
  /** Rowing opens at this host time (the captains get a head start to read the chart). */
  startAt: number;
  phaseEnd: number;
  /** Host-only during a stage; revealed to everyone once the stage is over. */
  map: SeaMap | null;
  seed: number;
  treasureCount: number;
  ships: [Ship, Ship];
  hitRocks: number[];
  hitWhirls: number[];
  /** Treasure cell → team that took it. */
  taken: Record<number, number>;
  /** Last order per team. */
  orders: [{ o: number; n: number } | null, { o: number; n: number } | null];
  /** Last cannon shot, for the flash. */
  shot: { by: number; hit: boolean; at: number; n: number } | null;
  /** Points this stage, per team. */
  stagePts: [number, number];
  score: [number, number];
  log: StageLog[];
}

export type SavasAction = { t: 'row'; d: number } | { t: 'order'; o: number } | { t: 'fire' };

const levelOf = (l: number) => LEVELS[l] ?? LEVELS[1];
export const stageDef = (stage: number): StageDef => STAGES[Math.max(0, Math.min(STAGES.length - 1, stage - 1))];
export const liveTeam = (s: SavasState, t: number) => (s.teams[t] ?? []).filter((p) => !s.gone.includes(p));
export const teamIndex = (s: SavasState, id: PlayerId) => s.teams.findIndex((t) => t.includes(id));
export const harbour = (n: number, team: number) => (team === 0 ? 0 : n * n - 1);
export const mirror = (n: number, i: number) => n * n - 1 - i;
export const middle = (n: number) => (n * n - 1) / 2;
/** Points for one treasure in a stage (the 💎 in the middle is worth three). */
export const treasureValue = (stage: number, cell: number, n: number) => stage * (cell === middle(n) ? 3 : 1);
export const sinkBonus = (stage: number) => stage * 2;
export const stageBonus = (stage: number) => stage * 2;

export function move(n: number, from: number, d: number): number {
  const D = DIRS[d];
  if (!D) return -1;
  const r = Math.floor(from / n) + D.dr;
  const c = (from % n) + D.dc;
  return r < 0 || c < 0 || r >= n || c >= n ? -1 : r * n + c;
}

export function distance(n: number, a: number, b: number): number {
  return Math.max(Math.abs(Math.floor(a / n) - Math.floor(b / n)), Math.abs((a % n) - (b % n)));
}

function reachable(n: number, blocked: Set<number>, from: number): Set<number> {
  const seen = new Set([from]);
  const queue = [from];
  while (queue.length) {
    const i = queue.shift()!;
    for (let d = 0; d < 4; d++) {
      const j = move(n, i, d);
      if (j >= 0 && !seen.has(j) && !blocked.has(j)) {
        seen.add(j);
        queue.push(j);
      }
    }
  }
  return seen;
}

/**
 * A point-symmetric chart: every rock, treasure and whirlpool has its mirror,
 * so both harbours face the same sea. Every treasure can be reached from both
 * harbours without passing a whirlpool.
 */
export function makeMap(stage: number, level: number, seed: number): SeaMap {
  const def = stageDef(stage);
  const n = def.n;
  const rockPairs = Math.max(1, Math.round(def.rocks * levelOf(level).rockMul));
  const mid = middle(n);
  const rng = createRng(seed);
  // Cells kept clear: both harbours, their neighbours and the middle.
  const keep = new Set<number>([mid]);
  for (const h of [harbour(n, 0), harbour(n, 1)]) {
    keep.add(h);
    for (let d = 0; d < 4; d++) {
      const j = move(n, h, d);
      if (j >= 0) keep.add(j);
    }
  }
  // One cell of each mirror pair, from the first half.
  const half = Array.from({ length: mid }, (_, i) => i).filter((i) => !keep.has(i) && !keep.has(mirror(n, i)));
  for (let attempt = 0; attempt < 80; attempt++) {
    const cells = shuffle(rng, half);
    const rocks = cells.slice(0, rockPairs).flatMap((i) => [i, mirror(n, i)]);
    const blocked = new Set(rocks);
    const ok = reachable(n, blocked, harbour(n, 0));
    if (!ok.has(mid)) continue;
    const free = cells.slice(rockPairs).filter((i) => ok.has(i));
    // Treasures out at sea (not right next to a harbour), spread over the board.
    const far = free.filter((i) => distance(n, i, harbour(n, 0)) >= 2 && distance(n, i, harbour(n, 1)) >= 2);
    if (far.length < def.pairs + def.whirls) continue;
    const tre = far.slice(0, def.pairs);
    const whirlHalf = far.slice(def.pairs, def.pairs + def.whirls);
    const whirls = whirlHalf.flatMap((i) => [i, mirror(n, i)]);
    const treasures = [...tre.flatMap((i) => [i, mirror(n, i)]), mid];
    // Whirlpools must not cut off a treasure.
    const ok2 = reachable(n, new Set([...rocks, ...whirls]), harbour(n, 0));
    if (!treasures.every((t) => ok2.has(t))) continue;
    return { rocks, treasures, whirls };
  }
  return { rocks: [], treasures: [mid], whirls: [] };
}

/** Splits the four directions over a team's crew; a captain alone rows everything. */
export function assignOars(crew: PlayerId[]): Record<PlayerId, number[]> {
  const out: Record<PlayerId, number[]> = Object.fromEntries(crew.map((p) => [p, []]));
  if (!crew.length) return out;
  for (let d = 0; d < 4; d++) out[crew[d % crew.length]].push(d);
  return out;
}

/** Captain of team `t` for a stage: members take turns, stage by stage. */
function captainFor(s: SavasState, t: number, stage: number): PlayerId | null {
  const team = s.teams[t] ?? [];
  const live = liveTeam(s, t);
  if (!live.length) return null;
  for (let k = 0; k < team.length; k++) {
    const p = team[(stage - 1 + k) % team.length];
    if (live.includes(p)) return p;
  }
  return live[0];
}

function crewOars(s: SavasState, captains: [PlayerId | null, PlayerId | null]): Record<PlayerId, number[]> {
  const out: Record<PlayerId, number[]> = {};
  for (const t of [0, 1]) {
    const live = liveTeam(s, t);
    const crew = live.filter((p) => p !== captains[t]);
    Object.assign(out, crew.length ? assignOars(crew) : captains[t] ? assignOars([captains[t]!]) : {});
  }
  return out;
}

const freshShip = (n: number, t: number): Ship => ({ pos: harbour(n, t), hp: START_HP, sunk: false, reload: 0 });

function startStage(s: SavasState, stage: number, now: number): SavasState {
  const def = stageDef(stage);
  const seed = (Math.imul(s.seed || secretSeed(), 2654435761) + stage * 7919) >>> 0;
  const map = makeMap(stage, s.level, seed);
  const captains: [PlayerId | null, PlayerId | null] = [captainFor(s, 0, stage), captainFor(s, 1, stage)];
  const sailMs = Math.round(def.sailMs * levelOf(s.level).timeMul);
  return {
    ...s,
    stage,
    n: def.n,
    captains,
    oars: crewOars(s, captains),
    phase: 'sail',
    startAt: now ? now + READY_MS : 0,
    phaseEnd: now ? now + READY_MS + sailMs : 0,
    map,
    seed,
    treasureCount: map.treasures.length,
    ships: [freshShip(def.n, 0), freshShip(def.n, 1)],
    hitRocks: [],
    hitWhirls: [],
    taken: {},
    orders: [null, null],
    shot: null,
    stagePts: [0, 0],
  };
}

export function initTeams(teams: PlayerId[][], _rng: Rng, level = 1, now = 0): SavasState {
  const lvl = Math.max(0, Math.min(2, Math.round(level) || 0));
  const s: SavasState = {
    level: lvl,
    teams: [teams[0]?.slice() ?? [], teams[1]?.slice() ?? []],
    gone: [],
    stage: 0,
    stages: levelOf(lvl).stages,
    n: STAGES[0].n,
    captains: [null, null],
    oars: {},
    phase: 'sail',
    startAt: 0,
    phaseEnd: 0,
    map: null,
    seed: secretSeed(),
    treasureCount: 0,
    ships: [freshShip(STAGES[0].n, 0), freshShip(STAGES[0].n, 1)],
    hitRocks: [],
    hitWhirls: [],
    taken: {},
    orders: [null, null],
    shot: null,
    stagePts: [0, 0],
    score: [0, 0],
    log: [],
  };
  return startStage(s, 1, now);
}

export const init = (players: PlayerId[], rng: Rng, level = 1, now = 0) => initTeams(splitAlternate(shuffle(rng, players)), rng, level, now);

/** Is the stage over by itself (all treasures gone, or no ship left afloat)? */
function stageDone(s: SavasState): boolean {
  if (Object.keys(s.taken).length >= s.treasureCount) return true;
  const afloat = [0, 1].filter((t) => !s.ships[t].sunk && liveTeam(s, t).length > 0);
  return afloat.length === 0;
}

function endStage(s: SavasState, now: number): SavasState {
  const pts: [number, number] = [...s.stagePts];
  const winner = pts[0] === pts[1] ? -1 : pts[0] > pts[1] ? 0 : 1;
  if (winner >= 0) pts[winner as 0 | 1] += stageBonus(s.stage);
  const score: [number, number] = [s.score[0] + pts[0], s.score[1] + pts[1]];
  const last = s.stage >= s.stages || liveTeam(s, 0).length === 0 || liveTeam(s, 1).length === 0;
  return {
    ...s,
    score,
    stagePts: pts,
    log: [...s.log, { stage: s.stage, pts, winner }],
    phase: last ? 'over' : 'pause',
    phaseEnd: last ? 0 : now + PAUSE_MS,
    orders: [null, null],
  };
}

const after = (s: SavasState, now: number) => (stageDone(s) ? endStage(s, now) : s);

export function act(s: SavasState, by: PlayerId, a: SavasAction, now = 0): SavasState | null {
  if (!a || s.phase !== 'sail' || !s.map) return null;
  const t = teamIndex(s, by);
  if (t < 0 || s.gone.includes(by)) return null;
  const ship = s.ships[t];
  if (a.t === 'order') {
    if (by !== s.captains[t] || !Number.isInteger(a.o) || a.o < 0 || a.o >= ORDERS.length) return null;
    const orders: SavasState['orders'] = [...s.orders];
    orders[t] = { o: a.o, n: (s.orders[t]?.n ?? 0) + 1 };
    return { ...s, orders };
  }
  if (now && now < s.startAt) return null;
  if (ship.sunk) return null;
  if (a.t === 'fire') {
    if (by !== s.captains[t] || !stageDef(s.stage).cannon || (now && now < ship.reload)) return null;
    const foe = s.ships[1 - t];
    const hit = !foe.sunk && distance(s.n, ship.pos, foe.pos) <= CANNON_RANGE;
    const ships: [Ship, Ship] = [...s.ships];
    ships[t] = { ...ship, reload: now + CANNON_COOLDOWN_MS };
    let stagePts = s.stagePts;
    if (hit) {
      const hp = foe.hp - 1;
      ships[1 - t] = { ...foe, hp, sunk: hp <= 0 };
      if (hp <= 0) {
        stagePts = [...s.stagePts];
        stagePts[t] += sinkBonus(s.stage);
      }
    }
    return after({ ...s, ships, stagePts, shot: { by: t, hit, at: now, n: (s.shot?.n ?? 0) + 1 } }, now);
  }
  if (a.t === 'row') {
    if (!s.oars[by]?.includes(a.d)) return null;
    const to = move(s.n, ship.pos, a.d);
    if (to < 0) return null;
    const foe = s.ships[1 - t];
    if (!foe.sunk && foe.pos === to) return null;
    const ships: [Ship, Ship] = [...s.ships];
    if (s.map.rocks.includes(to)) {
      const hp = ship.hp - 1;
      ships[t] = { ...ship, hp, sunk: hp <= 0 };
      let stagePts = s.stagePts;
      if (hp <= 0) {
        // Wrecked on a rock: the other team still gets the sinking bonus.
        stagePts = [...s.stagePts];
        stagePts[1 - t] += sinkBonus(s.stage);
      }
      return after({ ...s, ships, stagePts, hitRocks: s.hitRocks.includes(to) ? s.hitRocks : [...s.hitRocks, to] }, now);
    }
    if (s.map.whirls.includes(to)) {
      ships[t] = { ...ship, pos: harbour(s.n, t) };
      return { ...s, ships, hitWhirls: s.hitWhirls.includes(to) ? s.hitWhirls : [...s.hitWhirls, to] };
    }
    ships[t] = { ...ship, pos: to };
    if (s.map.treasures.includes(to) && s.taken[to] === undefined) {
      const stagePts: [number, number] = [...s.stagePts];
      stagePts[t] += treasureValue(s.stage, to, s.n);
      return after({ ...s, ships, stagePts, taken: { ...s.taken, [to]: t } }, now);
    }
    return { ...s, ships };
  }
  return null;
}

export function tick(s: SavasState, now: number): SavasState {
  if (s.phase === 'over') return s;
  if (s.phaseEnd === 0) {
    if (s.phase === 'sail') {
      const sailMs = Math.round(stageDef(s.stage).sailMs * levelOf(s.level).timeMul);
      return { ...s, startAt: now + READY_MS, phaseEnd: now + READY_MS + sailMs };
    }
    return { ...s, phaseEnd: now + PAUSE_MS };
  }
  if (now < s.phaseEnd) return s;
  return s.phase === 'sail' ? endStage(s, now) : startStage(s, s.stage + 1, now);
}

export function drop(s: SavasState, id: PlayerId, now: number): SavasState {
  if (s.gone.includes(id) || teamIndex(s, id) < 0) return s;
  let next: SavasState = { ...s, gone: [...s.gone, id] };
  if (next.phase === 'over') return next;
  if (liveTeam(next, 0).length === 0 || liveTeam(next, 1).length === 0) {
    return next.phase === 'sail' ? endStage(next, now) : { ...next, phase: 'over', phaseEnd: 0 };
  }
  if (next.phase !== 'sail') return next;
  // A captain left: the next teammate takes the chart. Oars are shared out again.
  const t = teamIndex(next, id);
  const captains: [PlayerId | null, PlayerId | null] = [...next.captains];
  if (captains[t] === id) captains[t] = captainFor(next, t, next.stage);
  next = { ...next, captains, oars: crewOars(next, captains) };
  return next;
}

export function result(s: SavasState): GameResult | null {
  if (s.phase !== 'over') return null;
  return teamResult(s.teams, s.score, s.gone);
}

/** During a stage the chart stays on the host; afterwards everyone sees it. */
export function publicView(s: SavasState): SavasState {
  return s.phase === 'sail' ? { ...s, map: null, seed: 0 } : { ...s, seed: 0 };
}

export function privateView(s: SavasState, id: PlayerId): SeaMap | null {
  return s.map && s.phase === 'sail' && s.captains.includes(id) ? s.map : null;
}

/** The chart left with the old host: the stage starts over on a new chart (points of earlier stages stay). */
export function restore(pub: SavasState): SavasState {
  const s = { ...pub, seed: secretSeed() };
  if (s.phase !== 'sail') return s.map ? s : { ...s, map: { rocks: [], treasures: [], whirls: [] } };
  return startStage(s, s.stage, 0);
}
