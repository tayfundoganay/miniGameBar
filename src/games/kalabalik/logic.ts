import { createRng, pick, randInt, secretSeed, shuffle, type Rng } from '../../core/rng';
import { rankByScore } from '../../core/ranking';
import type { GameResult, PlayerId } from '../../core/types';
import { runSteps } from '../arena/kit';
import { walk } from '../arena/walk';

/**
 * Kalabalıkta Saklan: a square full of people. Most are moved by the host, a
 * few are the players, and only you know which one is you. Players and extras
 * walk with the very same code, so nothing but behaviour gives a player away.
 *
 * Who is who, everyone's errands and where anybody is heading stay with the
 * host (`secret`); the shared state only has the positions everybody can see.
 */

export const W = 12;
export const STEP_MS = 500;
export const READY_MS = 6_000;
/** Steps next to a place that finish an errand there. */
export const DWELL = 5;
/** How far you can grab, in cells (diagonal counts as one). */
export const REACH = 2;
export const CATCH_COOLDOWN_MS = 6_000;
/** How long a wrong grab gives your character away. */
export const EXPOSED_MS = 4_000;
export const TASK_POINTS = 2;
export const CATCH_POINTS = 3;
export const CAUGHT_LOSS = 2;
export const WRONG_LOSS = 1;
export const TASKS = 3;

export const LEVELS = [
  { seconds: 150, extras: 16, looks: 12, tellsPlace: true },
  { seconds: 180, extras: 20, looks: 4, tellsPlace: true },
  { seconds: 180, extras: 24, looks: 1, tellsPlace: false },
];

export const PLACES = [
  { icon: '🥨', name: 'Simitçi' },
  { icon: '⛲', name: 'Çeşme' },
  { icon: '📰', name: 'Gazeteci' },
  { icon: '🎻', name: 'Kemancı' },
  { icon: '💐', name: 'Çiçekçi' },
  { icon: '🐈', name: 'Kedi' },
  { icon: '🍦', name: 'Dondurmacı' },
] as const;

/** Rough homes of the places; each round shuffles which place stands where. */
const HOMES: [number, number][] = [
  [2, 2],
  [9, 2],
  [2, 9],
  [9, 9],
  [6, 5],
  [5, 1],
  [6, 10],
];
const TREES: [number, number][] = [
  [0, 0],
  [11, 0],
  [0, 11],
  [11, 11],
  [0, 5],
  [11, 6],
  [3, 6],
  [9, 6],
];

export interface News {
  id: number;
  at: number;
  kind: 'gorev' | 'yakala' | 'yanlis' | 'karisti';
  /** gorev: the place, unless the level keeps it quiet. */
  place?: number;
  by?: PlayerId;
  who?: PlayerId;
  /** yanlis: the character that gave itself away. */
  c?: number;
  /** Where it happened. */
  cell?: number;
}

interface Trip {
  to: number | null;
  /** Place the trip leads to, or -1. */
  place: number;
  turn: number;
  /** Steps an extra still stands still. */
  wait: number;
}

export interface Secret {
  seed: number;
  n: number;
  owner: Record<PlayerId, number>;
  tasks: Record<PlayerId, number[]>;
  /** Place the player stands at, and for how many steps. */
  dwell: Record<PlayerId, { place: number; steps: number }>;
  trips: Trip[];
}

export interface KalabalikState {
  level: number;
  order: PlayerId[];
  gone: PlayerId[];
  /** Cell of every character. */
  pos: number[];
  /** Outfit of every character. */
  looks: number[];
  /** Cell of every place (index into PLACES). */
  places: number[];
  scores: Record<PlayerId, number>;
  caught: Record<PlayerId, number>;
  errands: Record<PlayerId, number>;
  ready: Record<PlayerId, number>;
  news: News[];
  newsId: number;
  stepAt: number;
  startAt: number;
  endAt: number;
  done: boolean;
  secret: Secret | null;
  /** Who was who, shown when the round is over. */
  reveal: Record<PlayerId, number> | null;
}

export interface Mine {
  c: number;
  tasks: number[];
  /** Place where an errand is running right now, and when it finishes. */
  busy: { place: number; until: number } | null;
}

export type KalabalikAction = { t: 'go'; cell: number } | { t: 'catch'; c: number };

export const active = (s: KalabalikState) => s.order.filter((p) => !s.gone.includes(p));
export const dist = (a: number, b: number) => Math.max(Math.abs((a % W) - (b % W)), Math.abs(Math.floor(a / W) - Math.floor(b / W)));
const TREE_CELLS = new Set(TREES.map(([x, y]) => y * W + x));
export const isTree = (cell: number) => TREE_CELLS.has(cell);
export const isOpen = (s: Pick<KalabalikState, 'places'>, cell: number) => !isTree(cell) && !s.places.includes(cell);

/** Every random choice during the round gets its own stream, so the state stays plain data. */
function dice(h: Secret): Rng {
  return createRng((h.seed ^ Math.imul(++h.n, 0x9e3779b1)) >>> 0);
}

const cloneSecret = (h: Secret): Secret => ({ ...h, owner: { ...h.owner }, tasks: { ...h.tasks }, dwell: { ...h.dwell }, trips: h.trips.slice() });

function newSecret(s: KalabalikState, seed: number): Secret {
  const h: Secret = { seed, n: 0, owner: {}, tasks: {}, dwell: {}, trips: [] };
  const rng = dice(h);
  const bodies = shuffle(rng, s.pos.map((_, i) => i));
  active(s).forEach((p, i) => {
    h.owner[p] = bodies[i];
    h.tasks[p] = shuffle(rng, PLACES.map((_, k) => k)).slice(0, TASKS);
  });
  h.trips = s.pos.map(() => ({ to: null, place: -1, turn: 0, wait: randInt(rng, 0, 8) }));
  return h;
}

export function init(players: PlayerId[], rng: Rng, level = 1, now = 0, seed = secretSeed()): KalabalikState {
  const lvl = Math.max(0, Math.min(2, Math.round(level) || 0));
  const L = LEVELS[lvl];
  const homes = shuffle(rng, HOMES);
  const places = PLACES.map((_, i) => homes[i][1] * W + homes[i][0]);
  const free = shuffle(
    rng,
    Array.from({ length: W * W }, (_, c) => c).filter((c) => isOpen({ places }, c)),
  );
  const count = L.extras + players.length;
  const zero = () => Object.fromEntries(players.map((p) => [p, 0]));
  const s: KalabalikState = {
    level: lvl,
    order: players.slice(),
    gone: [],
    pos: free.slice(0, count),
    looks: shuffle(rng, Array.from({ length: count }, (_, i) => i % L.looks)),
    places,
    scores: zero(),
    caught: zero(),
    errands: zero(),
    ready: zero(),
    news: [],
    newsId: 0,
    stepAt: now + READY_MS + STEP_MS,
    startAt: now + READY_MS,
    endAt: now ? now + READY_MS + L.seconds * 1000 : 0,
    done: false,
    secret: null,
    reveal: null,
  };
  return { ...s, secret: newSecret(s, seed) };
}

const taken = (s: KalabalikState, trips: Trip[], cell: number, me: number) => s.pos.some((p, i) => i !== me && p === cell && trips[i].to === null);

/** Nearest cell to `cell` where character `c` can stand; next to `place` when there is room. */
function standAt(s: KalabalikState, trips: Trip[], cell: number, place: number, c: number, turn: number): number {
  const near = (x: number) => place < 0 || dist(x, s.places[place]) === 1;
  const ok = (x: number) => isOpen(s, x) && !taken(s, trips, x, c);
  const from = isOpen(s, cell) ? cell : s.pos[c];
  const open = (x: number) => isOpen(s, x);
  const path = walk(W, W, open, from, (x) => ok(x) && near(x), turn) ?? walk(W, W, open, from, ok, turn);
  return path ? path[path.length - 1] : s.pos[c];
}

/** An extra picks where to go next: usually a place, sometimes just somewhere. */
function wander(s: KalabalikState, h: Secret, c: number): Trip {
  const rng = dice(h);
  const turn = randInt(rng, 0, 3);
  if (rng() < 0.7) {
    const place = randInt(rng, 0, PLACES.length - 1);
    const ring = Array.from({ length: W * W }, (_, x) => x).filter((x) => isOpen(s, x) && dist(x, s.places[place]) === 1);
    return { to: standAt(s, h.trips, pick(rng, ring), place, c, turn), place, turn, wait: 0 };
  }
  const cell = randInt(rng, 0, W * W - 1);
  return { to: standAt(s, h.trips, cell, -1, c, turn), place: -1, turn, wait: 0 };
}

const addNews = (s: KalabalikState, n: Omit<News, 'id'>): KalabalikState => ({ ...s, newsId: s.newsId + 1, news: [...s.news.slice(-5), { ...n, id: s.newsId + 1 }] });

function finishTask(s: KalabalikState, h: Secret, p: PlayerId, place: number, now: number): KalabalikState {
  const others = PLACES.map((_, k) => k).filter((k) => !h.tasks[p].includes(k));
  h.tasks[p] = h.tasks[p].map((k) => (k === place ? pick(dice(h), others) : k));
  delete h.dwell[p];
  return addNews(
    { ...s, scores: { ...s.scores, [p]: s.scores[p] + TASK_POINTS }, errands: { ...s.errands, [p]: s.errands[p] + 1 } },
    { at: now, kind: 'gorev', ...(LEVELS[s.level].tellsPlace ? { place } : {}) },
  );
}

function step(s: KalabalikState, now: number): KalabalikState {
  if (now < s.startAt || !s.secret) return s;
  const h = cloneSecret(s.secret);
  const players = new Map(active(s).map((p) => [h.owner[p], p]));
  const pos = s.pos.slice();
  let t: KalabalikState = { ...s, pos, secret: h };
  for (let c = 0; c < pos.length; c++) {
    let trip = h.trips[c];
    if (trip.to === null) {
      if (players.has(c)) continue;
      if (trip.wait > 0) {
        h.trips[c] = { ...trip, wait: trip.wait - 1 };
        continue;
      }
      trip = wander(t, h, c);
    }
    let path = walk(W, W, (x) => isOpen(t, x), pos[c], (x) => x === trip.to, trip.turn);
    // Someone took the spot meanwhile: stand beside them instead.
    if (path && path.length <= 2 && taken(t, h.trips, trip.to!, c)) {
      trip = { ...trip, to: standAt(t, h.trips, trip.to!, trip.place, c, trip.turn) };
      path = walk(W, W, (x) => isOpen(t, x), pos[c], (x) => x === trip.to, trip.turn);
    }
    if (path && path.length > 1) pos[c] = path[1];
    const there = !path || pos[c] === trip.to;
    h.trips[c] = there ? { to: null, place: trip.place, turn: trip.turn, wait: players.has(c) ? 0 : trip.place >= 0 ? randInt(dice(h), 4, 12) : randInt(dice(h), 1, 8) } : trip;
  }
  // Errands: standing beside one of your places for a moment.
  for (const [c, p] of players) {
    if (h.trips[c].to !== null) {
      delete h.dwell[p];
      continue;
    }
    const place = h.tasks[p].find((k) => dist(pos[c], t.places[k]) === 1);
    if (place === undefined) {
      delete h.dwell[p];
      continue;
    }
    const before = h.dwell[p]?.place === place ? h.dwell[p].steps : 0;
    if (before + 1 > DWELL) t = finishTask(t, h, p, place, now);
    else h.dwell[p] = { place, steps: before + 1 };
  }
  return t;
}

export function tick(s: KalabalikState, now: number): KalabalikState {
  if (s.done) return s;
  let t = s;
  if (!t.endAt) t = { ...t, startAt: now, stepAt: now + STEP_MS, endAt: now + LEVELS[t.level].seconds * 1000 };
  t = runSteps(t, now, STEP_MS, step);
  return now >= t.endAt ? finish(t) : t;
}

const finish = (s: KalabalikState): KalabalikState => ({ ...s, done: true, reveal: s.secret ? { ...s.secret.owner } : s.reveal });

/** A new body for a player: an extra far away from where they were seen. */
function disguise(s: KalabalikState, h: Secret, p: PlayerId, from: number): void {
  const rng = dice(h);
  const used = new Set(active(s).map((q) => h.owner[q]));
  const extras = shuffle(rng, s.pos.map((_, i) => i).filter((i) => !used.has(i)));
  const old = h.owner[p];
  const next = extras.find((i) => dist(s.pos[i], from) >= 4) ?? extras[0];
  h.owner[p] = next;
  // Both go on as if nothing happened: the old body walks off, the new one finishes its trip.
  h.trips[old] = { ...h.trips[old], to: null, wait: randInt(rng, 1, 4) };
  delete h.dwell[p];
}

export function act(s: KalabalikState, id: PlayerId, a: KalabalikAction, now = 0): KalabalikState | null {
  if (s.done || !a || !s.secret || now < s.startAt || !active(s).includes(id)) return null;
  const me = s.secret.owner[id];
  if (a.t === 'go') {
    if (!Number.isInteger(a.cell) || a.cell < 0 || a.cell >= W * W) return null;
    const h = cloneSecret(s.secret);
    const turn = randInt(dice(h), 0, 3);
    // Tapping a place, or a cell beside it, means standing beside it.
    const place = s.places.indexOf(a.cell);
    const to = standAt(s, h.trips, a.cell, place, me, turn);
    if (to === s.pos[me] && h.trips[me].to === null) return null;
    h.trips[me] = { to: to === s.pos[me] ? null : to, place, turn, wait: 0 };
    return { ...s, secret: h };
  }
  if (a.t === 'catch') {
    // One extra cell of tolerance: people keep walking while the tap travels.
    if (!Number.isInteger(a.c) || a.c < 0 || a.c >= s.pos.length || a.c === me || now < s.ready[id] || dist(s.pos[me], s.pos[a.c]) > REACH + 1) return null;
    const h = cloneSecret(s.secret);
    const who = active(s).find((p) => h.owner[p] === a.c);
    let t: KalabalikState = { ...s, secret: h, ready: { ...s.ready, [id]: now + CATCH_COOLDOWN_MS } };
    if (!who) {
      t = { ...t, scores: { ...t.scores, [id]: Math.max(0, t.scores[id] - WRONG_LOSS) } };
      return addNews(t, { at: now, kind: 'yanlis', by: id, c: me, cell: s.pos[me] });
    }
    t = {
      ...t,
      scores: { ...t.scores, [id]: t.scores[id] + CATCH_POINTS, [who]: Math.max(0, t.scores[who] - CAUGHT_LOSS) },
      caught: { ...t.caught, [id]: t.caught[id] + 1 },
    };
    disguise(t, h, who, s.pos[a.c]);
    disguise(t, h, id, s.pos[me]);
    return addNews(t, { at: now, kind: 'yakala', by: id, who, cell: s.pos[a.c] });
  }
  return null;
}

export function drop(s: KalabalikState, id: PlayerId): KalabalikState {
  if (s.gone.includes(id) || !s.order.includes(id)) return s;
  let t: KalabalikState = { ...s, gone: [...s.gone, id] };
  if (s.secret) {
    // Their character stays on the square as one more extra.
    const h = cloneSecret(s.secret);
    delete h.owner[id];
    delete h.tasks[id];
    delete h.dwell[id];
    t = { ...t, secret: h };
  }
  return active(t).length < 2 ? finish(t) : t;
}

export function result(s: KalabalikState): GameResult | null {
  if (!s.done) return null;
  const sum = (r: Record<PlayerId, number>) => Object.values(r).reduce((n, x) => n + x, 0);
  return rankByScore(active(s), s.scores, s.gone, `Meydanda ${sum(s.errands)} görev yapıldı, ${sum(s.caught)} kişi yakalandı`);
}

export function publicView(s: KalabalikState): KalabalikState {
  return { ...s, secret: null };
}

export function privateView(s: KalabalikState, id: PlayerId): Mine | null {
  const h = s.secret;
  if (!h || s.done || h.owner[id] === undefined) return null;
  const d = h.dwell[id];
  return { c: h.owner[id], tasks: h.tasks[id], busy: d ? { place: d.place, until: s.stepAt + (DWELL - d.steps) * STEP_MS } : null };
}

/** The old host took the secrets along: everybody slips into a new character. */
export function restore(pub: KalabalikState): KalabalikState {
  if (pub.secret || pub.done) return pub;
  const s = addNews(pub, { at: pub.stepAt, kind: 'karisti' });
  return { ...s, secret: newSecret(s, secretSeed()) };
}
