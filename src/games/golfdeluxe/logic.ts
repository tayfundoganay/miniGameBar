import { rankByScore } from '../../core/ranking';
import { createRng, shuffle, type Rng } from '../../core/rng';
import type { GameResult, PlayerId } from '../../core/types';
import { clampVec } from '../saha/canvas';
import { COURSES, EASY, W, type DeluxeCourse, type Point, type Rect } from './courses';
import { FPS, MAX_V, simulate, type Effect, type Path } from './physics';

/**
 * Mini Golf Deluxe: like Mini Golf everyone plays the same hole at once with
 * their own ball, but obstacles move, gems go to whoever gets there first, and
 * mystery boxes hold items: three help your own next shot, three spoil a
 * rival's. The last hole pays double.
 */

export const HOLE_MS = 80_000;
export const SCORE_MS = 8_000;
export const MAX_STROKES = 8;
/** Points for sinking the ball with 1, 2, 3… strokes. */
export const POINTS = [12, 9, 7, 5, 4, 3, 2, 1];
export const FIRST_BONUS = 1;
export const GEM_POINTS = 1;
export const MAX_ITEMS = 3;
/** A shot may arrive this much before the host thinks the ball stopped. */
const SLACK_MS = 300;
/** How far a shot's own clock may be off from the host's. */
const CLOCK_MS = 4_000;
/** A curse this old counts even if the shooter claims not to have seen it. */
const CURSE_SEEN_MS = 2_500;

export const HELPS = ['ghost', 'magnet', 'aim'] as const;
export const CURSES = ['giant', 'ice', 'fog'] as const;
export type Help = (typeof HELPS)[number];
export type CurseId = (typeof CURSES)[number];
export type Item = Help | CurseId;
export const isCurse = (k: Item): k is CurseId => (CURSES as readonly string[]).includes(k);

export const ITEM_INFO: Record<Item, { icon: string; name: string; text: string }> = {
  ghost: { icon: '👻', name: 'Hayalet', text: 'Sonraki vuruşun duvarlardan ve engellerden geçer' },
  magnet: { icon: '🧲', name: 'Mıknatıs', text: 'Sonraki vuruşunda delik topu kendine çeker' },
  aim: { icon: '🎯', name: 'Keskin Göz', text: 'Sonraki vuruşta topun bütün yolunu görürsün' },
  giant: { icon: '🐘', name: 'Dev Top', text: 'Rakibin sonraki vuruşunda topu kocaman olur' },
  ice: { icon: '🧊', name: 'Buz', text: 'Rakibin sonraki vuruşu buzdaymış gibi kayar' },
  fog: { icon: '☁️', name: 'Sis', text: 'Rakip sonraki vuruşunu sisin içinden yapar' },
};

/** Balls to pick from; the first is the plain one in your own color. */
export const SKINS = ['', '⚽', '🏀', '🏐', '🎱', '🍩', '🌍', '👁️', '🐸', '🍉'];

export interface Curse {
  k: CurseId;
  by: PlayerId;
  at: number;
}

export interface Ball {
  /** Where the ball lies (after `restAt`). */
  x: number;
  y: number;
  /** Strokes on this hole, penalties included. */
  strokes: number;
  /** Shots taken on this hole; numbers the animations. */
  shots: number;
  /** Last shot, for everyone's animation. */
  from: Point;
  v: Point;
  /** Host clock when it was hit. */
  at: number;
  fx: Effect[];
  restAt: number;
  in: boolean;
  /** Items picked up by the last shot. */
  got: Item[];
}

export interface Stats {
  aces: number;
  gems: number;
  curses: number;
  splashes: number;
}

export interface DeluxeState {
  level: number;
  seed: number;
  players: PlayerId[];
  gone: PlayerId[];
  /** Course index per hole, and whether it is played mirrored. */
  courses: { i: number; flip: boolean }[];
  /** 0-based. */
  hole: number;
  /** Host clock when the hole opened; obstacles move from here. */
  openAt: number;
  phase: 'play' | 'score' | 'over';
  phaseEnd: number;
  balls: Record<PlayerId, Ball>;
  items: Record<PlayerId, Item[]>;
  curses: Record<PlayerId, Curse>;
  /** Who reached each gem of this hole first, and when. */
  gems: ({ by: PlayerId; at: number } | null)[];
  /** Boxes of this hole each player has opened. */
  opened: Record<PlayerId, number[]>;
  /** Strokes per finished hole; 0 = never got in. */
  cards: Record<PlayerId, number[]>;
  points: Record<PlayerId, number>;
  /** Points of the hole just played. */
  gained: Record<PlayerId, number>;
  first: PlayerId | null;
  /** Got a free item for being last when this hole opened. */
  gift: PlayerId | null;
  stats: Record<PlayerId, Stats>;
  skins: Record<PlayerId, number>;
}

export type DeluxeAction =
  | {
      t: 'shot';
      h: number;
      n: number;
      v: Point;
      /** The shooter's estimate of the host clock at the hit. */
      at: number;
      use?: Help | null;
      /** The curse the shooter saw and played with. */
      curse?: CurseId | null;
    }
  | { t: 'curse'; k: CurseId; to: PlayerId }
  | { t: 'skin'; i: number };

export const active = (s: DeluxeState) => s.players.filter((p) => !s.gone.includes(p));
export const isLast = (s: DeluxeState) => s.hole >= s.courses.length - 1;
/** The golden last hole pays double. */
export const multiplier = (s: DeluxeState) => (isLast(s) ? 2 : 1);

/** The course as played, mirrored left-right when `flip` is set. */
export function courseAt({ i, flip }: { i: number; flip: boolean }): DeluxeCourse {
  const c = COURSES[i] ?? COURSES[0];
  if (!flip) return c;
  const r = ([x, y, w, h]: Rect): Rect => [W - x - w, y, w, h];
  const p = ([x, y]: Point): Point => [W - x, y];
  const d = ([x, y]: Point): Point => [-x, y];
  const round = ([x, y, q]: [number, number, number]): [number, number, number] => [W - x, y, q];
  return {
    ...c,
    start: p(c.start),
    hole: p(c.hole),
    roam: c.roam && { ...c.roam, d: d(c.roam.d) },
    walls: c.walls?.map(r),
    sand: c.sand?.map(r),
    water: c.water?.map(r),
    ice: c.ice?.map(r),
    bumps: c.bumps?.map(round),
    wells: c.wells?.map(round),
    boost: c.boost?.map((b) => ({ r: r(b.r), d: d(b.d) })),
    ramps: c.ramps?.map((b) => ({ r: r(b.r), d: d(b.d) })),
    sliders: c.sliders?.map((b) => ({ ...b, r: r(b.r), d: d(b.d) })),
    mills: c.mills?.map((m) => ({ ...m, x: W - m.x, period: -m.period, phase: 0.5 - (m.phase ?? 0) })),
    portals: c.portals?.map(([a, b]) => [p(a), p(b)]),
    gems: c.gems.map(p),
    boxes: c.boxes.map(p),
  };
}

export const currentCourse = (s: DeluxeState) => courseAt(s.courses[s.hole]);

export const pathMs = (p: Path) => (p.frames.length / FPS) * 1000 + (p.water ? 500 : 0);
export const finished = (b: Ball) => b.in || b.strokes >= MAX_STROKES;

/** What modifies a shot's roll; aim and fog only change what the shooter sees. */
export const effectsOf = (use: Help | null | undefined, curse: CurseId | null | undefined): Effect[] => [
  ...(use === 'ghost' || use === 'magnet' ? [use] : []),
  ...(curse === 'giant' || curse === 'ice' ? [curse] : []),
];

const ALL: Item[] = [...HELPS, ...CURSES];
function draw(seed: number, hole: number, player: number, slot: number): Item {
  const rng = createRng((seed ^ Math.imul(hole * 64 + player * 8 + slot + 1, 0x9e3779b1)) >>> 0);
  rng();
  return ALL[Math.floor(rng() * ALL.length)];
}

/** Everything that starts fresh on a hole. */
function openHole(s: DeluxeState, hole: number, now: number): DeluxeState {
  const c = courseAt(s.courses[hole]);
  const ball: Ball = { x: c.start[0], y: c.start[1], strokes: 0, shots: 0, from: c.start, v: [0, 0], at: 0, fx: [], restAt: 0, in: false, got: [] };
  const t: DeluxeState = {
    ...s,
    hole,
    phase: 'play',
    openAt: now,
    phaseEnd: now ? now + HOLE_MS : 0,
    balls: Object.fromEntries(s.players.map((p) => [p, ball])),
    gems: c.gems.map(() => null),
    opened: Object.fromEntries(s.players.map((p) => [p, []])),
    gained: {},
    first: null,
    gift: null,
  };
  if (!hole) return t;
  // A little help for whoever is alone in last place.
  const ids = active(t).sort((a, b) => t.points[a] - t.points[b]);
  const last = ids[0];
  if (ids.length < 2 || t.points[last] === t.points[ids[1]] || t.items[last].length >= MAX_ITEMS) return t;
  const gift = draw(t.seed, hole, t.players.indexOf(last), 7);
  return { ...t, gift: last, items: { ...t.items, [last]: [...t.items[last], gift] } };
}

export function init(players: PlayerId[], rng: Rng, level = 1, now = 0): DeluxeState {
  const lvl = Math.max(0, Math.min(2, Math.round(level) || 0));
  const easy = shuffle(rng, EASY.map((_, i) => i));
  const hard = shuffle(rng, COURSES.slice(EASY.length).map((_, i) => i + EASY.length));
  const picked = lvl === 0 ? easy.slice(0, 4) : lvl === 1 ? [...easy.slice(0, 2), ...hard.slice(0, 4)] : hard.slice(0, 7);
  const seed = Math.floor(rng() * 0x7fffffff);
  const each = <T,>(f: (p: PlayerId, i: number) => T) => Object.fromEntries(players.map((p, i) => [p, f(p, i)]));
  const s: DeluxeState = {
    level: lvl,
    seed,
    players: players.slice(),
    gone: [],
    courses: picked.map((i) => ({ i, flip: rng() < 0.5 })),
    hole: 0,
    openAt: now,
    phase: 'play',
    phaseEnd: 0,
    balls: {},
    items: each((_, i) => [draw(seed, 0, i, 7)]),
    curses: {},
    gems: [],
    opened: {},
    cards: each(() => []),
    points: each(() => 0),
    gained: {},
    first: null,
    gift: null,
    stats: each(() => ({ aces: 0, gems: 0, curses: 0, splashes: 0 })),
    skins: each(() => 0),
  };
  return openHole(s, 0, now);
}

/** Whether `by` may curse `to` right now. */
export function canCurse(s: DeluxeState, by: PlayerId, to: PlayerId): boolean {
  if (s.phase !== 'play' || by === to || !active(s).includes(to) || s.curses[to]) return false;
  // On the last hole a curse on someone who is done would be wasted.
  return !(isLast(s) && finished(s.balls[to]));
}

const without = (items: Item[], k: Item): Item[] => {
  const i = items.indexOf(k);
  return items.filter((_, j) => j !== i);
};

function shoot(s: DeluxeState, id: PlayerId, a: Extract<DeluxeAction, { t: 'shot' }>, now: number): DeluxeState | null {
  const b = s.balls[id];
  if (a.h !== s.hole || finished(b) || a.n !== b.shots + 1 || now < b.restAt - SLACK_MS || (s.phaseEnd && now >= s.phaseEnd)) return null;
  if (!Array.isArray(a.v) || !Number.isFinite(a.v[0]) || !Number.isFinite(a.v[1])) return null;
  const v = clampVec(a.v[0], a.v[1], MAX_V);
  if (v[0] * v[0] + v[1] * v[1] < 9) return null;
  const at = Number.isFinite(a.at) && Math.abs(a.at - now) <= CLOCK_MS ? Math.round(a.at) : now;
  const use = a.use && (HELPS as readonly string[]).includes(a.use) && s.items[id].includes(a.use) ? a.use : null;
  // A curse that landed while the shot was on its way waits for the next one.
  const curse = s.curses[id];
  const hexed = !!curse && (a.curse === curse.k || now - curse.at > CURSE_SEEN_MS);
  const fx = effectsOf(use, hexed ? curse.k : null);

  const from: Point = [b.x, b.y];
  const path = simulate(currentCourse(s), from, v, (at - s.openAt) / 1000, fx);
  const last = path.frames[path.frames.length - 1];
  const end = path.water ? from : last;

  let items = use ? without(s.items[id], use) : s.items[id];
  const fresh = path.boxes.map(([i]) => i).filter((i) => !s.opened[id].includes(i));
  const got = fresh.map((i) => draw(s.seed, s.hole, s.players.indexOf(id), i)).slice(0, Math.max(0, MAX_ITEMS - items.length));
  items = [...items, ...got];
  const gems = s.gems.slice();
  for (const [i, f] of path.gems) {
    const when = at + (f / FPS) * 1000;
    const g = gems[i];
    if (!g || when < g.at) gems[i] = { by: id, at: when };
  }
  const curses = { ...s.curses };
  if (hexed) delete curses[id];
  const ball: Ball = {
    x: end[0],
    y: end[1],
    strokes: Math.min(MAX_STROKES, b.strokes + 1 + (path.water ? 1 : 0)),
    shots: a.n,
    from,
    v,
    at,
    fx,
    restAt: at + pathMs(path),
    in: path.in,
    got,
  };
  const st = s.stats[id];
  const stats = { ...s.stats, [id]: { ...st, splashes: st.splashes + (path.water ? 1 : 0), aces: st.aces + (path.in && ball.strokes === 1 ? 1 : 0) } };
  return {
    ...s,
    balls: { ...s.balls, [id]: ball },
    items: { ...s.items, [id]: items },
    opened: { ...s.opened, [id]: [...s.opened[id], ...fresh] },
    curses,
    gems,
    stats,
  };
}

export function act(s: DeluxeState, id: PlayerId, a: DeluxeAction, now = 0): DeluxeState | null {
  if (!a || s.phase === 'over' || !active(s).includes(id)) return null;
  if (a.t === 'skin') {
    if (!Number.isInteger(a.i) || a.i < 0 || a.i >= SKINS.length || a.i === s.skins[id]) return null;
    return { ...s, skins: { ...s.skins, [id]: a.i } };
  }
  if (s.phase !== 'play') return null;
  if (a.t === 'shot') return shoot(s, id, a, now);
  if (a.t !== 'curse' || !(CURSES as readonly string[]).includes(a.k) || !s.items[id].includes(a.k) || !canCurse(s, id, a.to)) return null;
  const st = s.stats[id];
  return {
    ...s,
    items: { ...s.items, [id]: without(s.items[id], a.k) },
    curses: { ...s.curses, [a.to]: { k: a.k, by: id, at: now } },
    stats: { ...s.stats, [id]: { ...st, curses: st.curses + 1 } },
  };
}

function closeHole(s: DeluxeState, now: number): DeluxeState {
  const ids = active(s);
  const inIds = ids.filter((p) => s.balls[p].in).sort((a, b) => s.balls[a].restAt - s.balls[b].restAt);
  const first = inIds[0] ?? null;
  const gained: Record<PlayerId, number> = {};
  const points = { ...s.points };
  const cards = { ...s.cards };
  const stats = { ...s.stats };
  for (const p of ids) {
    const b = s.balls[p];
    const gems = s.gems.filter((g) => g?.by === p).length;
    gained[p] = ((b.in ? POINTS[b.strokes - 1] + (p === first ? FIRST_BONUS : 0) : 0) + gems * GEM_POINTS) * multiplier(s);
    points[p] += gained[p];
    cards[p] = [...cards[p], b.in ? b.strokes : 0];
    stats[p] = { ...stats[p], gems: stats[p].gems + gems };
  }
  const last = isLast(s);
  return { ...s, gained, points, cards, stats, first, phase: last ? 'over' : 'score', phaseEnd: last ? 0 : now + SCORE_MS };
}

export function tick(s: DeluxeState, now: number): DeluxeState {
  if (s.phase === 'over') return s;
  if (!s.phaseEnd) return { ...s, openAt: s.openAt || now, phaseEnd: now + (s.phase === 'play' ? HOLE_MS : SCORE_MS) };
  if (s.phase === 'play') {
    const balls = active(s).map((p) => s.balls[p]);
    const resting = balls.every((b) => now >= b.restAt + 900);
    // Balls still rolling at the bell may finish their roll.
    return resting && (now >= s.phaseEnd || balls.every(finished)) ? closeHole(s, now) : s;
  }
  return now < s.phaseEnd ? s : openHole(s, s.hole + 1, now);
}

export function drop(s: DeluxeState, id: PlayerId): DeluxeState {
  if (s.gone.includes(id) || !s.players.includes(id)) return s;
  const curses = { ...s.curses };
  delete curses[id];
  const t: DeluxeState = { ...s, curses, gone: [...s.gone, id] };
  return t.phase !== 'over' && active(t).length < 2 ? { ...t, phase: 'over', phaseEnd: 0 } : t;
}

export function result(s: DeluxeState): GameResult | null {
  if (s.phase !== 'over') return null;
  return rankByScore(active(s), s.points, s.gone);
}

/** Little titles for the end screen: the best (at least 1) in each stat, shared when tied. */
export function awards(s: DeluxeState): { icon: string; title: string; who: PlayerId[]; n: number }[] {
  const list: [keyof Stats, string, string][] = [
    ['aces', '🤩', 'Tek Atış Ustası'],
    ['gems', '💎', 'Elmas Avcısı'],
    ['curses', '😈', 'Baş Belası'],
    ['splashes', '🤿', 'Dalgıç'],
  ];
  return list.flatMap(([k, icon, title]) => {
    const n = Math.max(0, ...active(s).map((p) => s.stats[p][k]));
    return n ? [{ icon, title, n, who: active(s).filter((p) => s.stats[p][k] === n) }] : [];
  });
}
