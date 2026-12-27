import { createRng, secretSeed, shuffle, type Rng } from '../../core/rng';
import { rankByScore } from '../../core/ranking';
import type { GameResult, PlayerId } from '../../core/types';

/**
 * Kör Kaptan (team game): the captain sees the sea chart (rocks, treasures,
 * whirlpools) but cannot steer. The crew steers but sees only open water:
 * each crew member owns one or two directions. The captain calls orders with
 * buttons, the crew rows. Every treasure scores for the whole team.
 */

export const MIN_PLAYERS = 2;
export const PAUSE_MS = 6_000;
export const START_HP = 3;
export const ORDERS = ['⬆ Kuzey', '➡ Doğu', '⬇ Güney', '⬅ Batı', '✋ Dur!', '🐢 Yavaş', '👏 Aferin', '⚠️ Dikkat!'];
export const DIRS = [
  { dr: -1, dc: 0 },
  { dr: 0, dc: 1 },
  { dr: 1, dc: 0 },
  { dr: 0, dc: -1 },
];

export const LEVELS = [
  { n: 8, rocks: 8, treasures: 3, whirls: 0, sailMs: 150_000 },
  { n: 9, rocks: 13, treasures: 4, whirls: 0, sailMs: 120_000 },
  { n: 10, rocks: 18, treasures: 5, whirls: 2, sailMs: 100_000 },
];

/** Voyages get harder one by one: a bigger sea, more rocks, then whirlpools and another treasure. */
export const VOYAGES = ['🏝️ Sakin Koy', '🌊 Dalgalı Deniz', '⛈️ Fırtına', '🐙 Kraken Suları'];
export const voyageName = (round: number) => VOYAGES[Math.max(0, Math.min(VOYAGES.length - 1, round - 1))];

export function voyageDef(level: number, round: number) {
  const L = levelOf(level);
  const k = Math.max(0, Math.min(3, round - 1));
  return {
    n: L.n + Math.min(2, k),
    rocks: L.rocks + 3 * k,
    treasures: L.treasures + (k >= 2 ? 1 : 0),
    whirls: L.whirls + (k >= 1 ? 1 : 0),
    sailMs: L.sailMs + 10_000 * k,
  };
}

/** Personal points: rowing onto a treasure, bumping a rock, a captain's stars. */
export const GRAB_PTS = 2;
export const BUMP_PTS = -1;

/**
 * Stars for a voyage: ⭐ half the treasures, ⭐⭐ all of them, ⭐⭐⭐ all of
 * them without touching a rock.
 */
export function voyageStars(treasures: number, total: number, hp: number): number {
  if (total > 0 && treasures >= total) return hp >= START_HP ? 3 : 2;
  return treasures * 2 >= total && treasures > 0 ? 1 : 0;
}

export interface SeaMap {
  rocks: number[];
  treasures: number[];
  whirls: number[];
}

export type Phase = 'sail' | 'pause' | 'over';

export interface KaptanState {
  level: number;
  n: number;
  players: PlayerId[];
  gone: PlayerId[];
  rounds: number;
  round: number;
  captain: PlayerId;
  /** Directions each crew member steers. */
  oars: Record<PlayerId, number[]>;
  phase: Phase;
  phaseEnd: number;
  /** Host-only chart. Null in the public copy. */
  map: SeaMap | null;
  seed: number;
  treasureCount: number;
  ship: number;
  hp: number;
  hitRocks: number[];
  hitWhirls: number[];
  collected: number[];
  order: { o: number; n: number } | null;
  /** Result of the last finished voyage. */
  last: { round: number; treasures: number; bonus: number; sunk: boolean; stars: number } | null;
  team: number;
  /** Stars earned over all voyages. */
  stars: number;
  /** Personal points on top of the team's (treasure grabs, rock bumps, captain stars). */
  mine: Record<PlayerId, number>;
  scores: Record<PlayerId, number>;
}

export type KaptanAction = { t: 'row'; d: number } | { t: 'order'; o: number };

const levelOf = (l: number) => LEVELS[l] ?? LEVELS[1];
export const active = (s: KaptanState) => s.players.filter((p) => !s.gone.includes(p));
export const START = 0;

export function move(n: number, from: number, d: number): number {
  const D = DIRS[d];
  if (!D) return -1;
  const r = Math.floor(from / n) + D.dr;
  const c = (from % n) + D.dc;
  return r < 0 || c < 0 || r >= n || c >= n ? -1 : r * n + c;
}

function reachable(n: number, rocks: Set<number>): Set<number> {
  const seen = new Set([START]);
  const queue = [START];
  while (queue.length) {
    const i = queue.shift()!;
    for (let d = 0; d < 4; d++) {
      const j = move(n, i, d);
      if (j >= 0 && !seen.has(j) && !rocks.has(j)) {
        seen.add(j);
        queue.push(j);
      }
    }
  }
  return seen;
}

/** A chart where every treasure can be reached from the start. */
export function makeMap(n: number, level: number, seed: number, round = 1): SeaMap {
  const L = voyageDef(level, round);
  const rng = createRng(seed);
  for (let attempt = 0; attempt < 50; attempt++) {
    const cells = shuffle(
      rng,
      Array.from({ length: n * n }, (_, i) => i).filter((i) => i !== START && i !== START + 1 && i !== n),
    );
    const rocks = cells.slice(0, L.rocks);
    const free = cells.slice(L.rocks);
    const ok = reachable(n, new Set(rocks));
    const spots = free.filter((i) => ok.has(i));
    // Treasures spread out: prefer cells far from the start.
    const far = spots.filter((i) => Math.floor(i / n) + (i % n) >= n / 2);
    if (far.length < L.treasures + L.whirls) continue;
    return { rocks, treasures: far.slice(0, L.treasures), whirls: far.slice(L.treasures, L.treasures + L.whirls) };
  }
  return { rocks: [], treasures: [n * n - 1], whirls: [] };
}

/** Splits the four directions over the crew (one sailor rows everything). */
export function assignOars(crew: PlayerId[]): Record<PlayerId, number[]> {
  const out: Record<PlayerId, number[]> = Object.fromEntries(crew.map((p) => [p, []]));
  if (!crew.length) return out;
  for (let d = 0; d < 4; d++) out[crew[d % crew.length]].push(d);
  return out;
}

function voyage(s: KaptanState, round: number, now: number): KaptanState {
  const players = active(s);
  const captain = s.players[(round - 1) % s.players.length];
  const cap = players.includes(captain) ? captain : players[0];
  const seed = (Math.imul(s.seed || secretSeed(), 2654435761) + round) >>> 0;
  const def = voyageDef(s.level, round);
  const map = makeMap(def.n, s.level, seed, round);
  return {
    ...s,
    n: def.n,
    round,
    captain: cap,
    oars: assignOars(players.filter((p) => p !== cap)),
    phase: 'sail',
    phaseEnd: now ? now + def.sailMs : 0,
    map,
    seed,
    treasureCount: map.treasures.length,
    ship: START,
    hp: START_HP,
    hitRocks: [],
    hitWhirls: [],
    collected: [],
    order: null,
  };
}

export function init(players: PlayerId[], rng: Rng, level: number, now = 0): KaptanState {
  const lvl = Math.max(0, Math.min(2, level | 0));
  const order = shuffle(rng, players);
  const s: KaptanState = {
    level: lvl,
    n: levelOf(lvl).n,
    players: order,
    gone: [],
    rounds: Math.min(order.length, 4),
    round: 0,
    captain: order[0],
    oars: {},
    phase: 'sail',
    phaseEnd: 0,
    map: null,
    seed: secretSeed(),
    treasureCount: 0,
    ship: START,
    hp: START_HP,
    hitRocks: [],
    hitWhirls: [],
    collected: [],
    order: null,
    last: null,
    team: 0,
    stars: 0,
    mine: Object.fromEntries(players.map((p) => [p, 0])),
    scores: Object.fromEntries(players.map((p) => [p, 0])),
  };
  return voyage(s, 1, now);
}

/** Points for a voyage: 3 per treasure, plus a bonus for finding them all (hull and time left). */
export function voyagePoints(treasures: number, all: boolean, hp: number, msLeft: number): { pts: number; bonus: number } {
  const bonus = all ? hp + Math.floor(Math.max(0, msLeft) / 10_000) : 0;
  return { pts: treasures * 3 + bonus, bonus };
}

function endVoyage(s: KaptanState, now: number, sunk: boolean): KaptanState {
  const all = s.collected.length >= s.treasureCount;
  const { pts, bonus } = voyagePoints(s.collected.length, all, s.hp, s.phaseEnd - now);
  const stars = voyageStars(s.collected.length, s.treasureCount, sunk ? 0 : s.hp);
  const scores = { ...s.scores };
  for (const p of active(s)) scores[p] += pts;
  const mine = { ...(s.mine ?? {}) };
  if (active(s).includes(s.captain)) {
    mine[s.captain] = (mine[s.captain] ?? 0) + stars;
    scores[s.captain] += stars;
  }
  const last = s.round >= s.rounds || active(s).length < 2;
  return {
    ...s,
    scores,
    mine,
    team: s.team + pts,
    stars: (s.stars ?? 0) + stars,
    last: { round: s.round, treasures: s.collected.length, bonus, sunk, stars },
    phase: last ? 'over' : 'pause',
    phaseEnd: last ? 0 : now + PAUSE_MS,
  };
}

function personal(s: KaptanState, by: PlayerId, pts: number): KaptanState {
  return { ...s, mine: { ...(s.mine ?? {}), [by]: (s.mine?.[by] ?? 0) + pts }, scores: { ...s.scores, [by]: (s.scores[by] ?? 0) + pts } };
}

/** Player with the most personal points (the MVP), or null on a tie or with no points. */
export function mvp(s: KaptanState): PlayerId | null {
  const live = active(s);
  const best = Math.max(0, ...live.map((p) => s.mine?.[p] ?? 0));
  const top = live.filter((p) => (s.mine?.[p] ?? 0) === best);
  return best > 0 && top.length === 1 ? top[0] : null;
}

export function act(s: KaptanState, by: PlayerId, a: KaptanAction, now = 0): KaptanState | null {
  if (!a || s.phase !== 'sail' || !active(s).includes(by) || !s.map) return null;
  if (a.t === 'order') {
    if (by !== s.captain || !Number.isInteger(a.o) || a.o < 0 || a.o >= ORDERS.length) return null;
    return { ...s, order: { o: a.o, n: (s.order?.n ?? 0) + 1 } };
  }
  if (a.t === 'row') {
    if (!s.oars[by]?.includes(a.d)) return null;
    const to = move(s.n, s.ship, a.d);
    if (to < 0) return null;
    if (s.map.rocks.includes(to)) {
      const hp = s.hp - 1;
      const next = { ...personal(s, by, BUMP_PTS), hp, hitRocks: s.hitRocks.includes(to) ? s.hitRocks : [...s.hitRocks, to] };
      return hp <= 0 ? endVoyage(next, now, true) : next;
    }
    if (s.map.whirls.includes(to)) {
      return { ...s, ship: START, hitWhirls: s.hitWhirls.includes(to) ? s.hitWhirls : [...s.hitWhirls, to] };
    }
    const found = s.map.treasures.includes(to) && !s.collected.includes(to);
    const next = { ...(found ? personal(s, by, GRAB_PTS) : s), ship: to, collected: found ? [...s.collected, to] : s.collected };
    return next.collected.length >= next.treasureCount ? endVoyage(next, now, false) : next;
  }
  return null;
}

export function tick(s: KaptanState, now: number): KaptanState {
  if (s.phase === 'over') return s;
  if (s.phaseEnd === 0) return { ...s, phaseEnd: now + (s.phase === 'sail' ? voyageDef(s.level, s.round).sailMs : PAUSE_MS) };
  if (now < s.phaseEnd) return s;
  return s.phase === 'sail' ? endVoyage(s, now, false) : voyage(s, s.round + 1, now);
}

export function drop(s: KaptanState, id: PlayerId, now: number): KaptanState {
  if (s.gone.includes(id) || !s.players.includes(id)) return s;
  const next: KaptanState = { ...s, gone: [...s.gone, id] };
  if (next.phase === 'over') return next;
  if (active(next).length < 2) return { ...next, phase: 'over', phaseEnd: 0 };
  if (next.phase !== 'sail') return next;
  // The captain left: the voyage ends here. A sailor left: their oars go to the others.
  if (id === s.captain) return endVoyage(next, now, false);
  return { ...next, oars: assignOars(active(next).filter((p) => p !== next.captain)) };
}

export function result(s: KaptanState): GameResult | null {
  if (s.phase !== 'over') return null;
  const most = 3 * Math.max(1, s.rounds);
  return { ...rankByScore(active(s), s.scores, s.gone, `Takım ${s.team} puan, ${s.stars}/${most} ⭐ topladı`), coop: (s.stars ?? 0) / most };
}

export function publicView(s: KaptanState): KaptanState {
  return { ...s, map: null, seed: 0 };
}

export function privateView(s: KaptanState, id: PlayerId): SeaMap | null {
  return s.map && id === s.captain && s.phase !== 'over' ? s.map : null;
}

/** The chart left with the old host: the current voyage starts over on a new chart. */
export function restore(pub: KaptanState): KaptanState {
  if (pub.map !== null) return pub;
  const s = { ...pub, seed: secretSeed() };
  if (s.phase !== 'sail') return { ...s, map: { rocks: [], treasures: [], whirls: [] } };
  return voyage(s, s.round, 0);
}
