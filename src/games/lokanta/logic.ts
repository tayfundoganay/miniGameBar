import { createRng, pick, type Rng } from '../../core/rng';
import { rankByScore } from '../../core/ranking';
import type { GameResult, PlayerId } from '../../core/types';
import { walk } from '../arena/walk';

/**
 * Lokanta: one kitchen, one team. Tap a station and your cook walks there and
 * does whatever makes sense with what they hold. Walks are stored as a route
 * with a start time, so the state only changes when something happens.
 */

export const W = 9;
export const H = 8;
/** Walking time per cell. */
export const STEP_MS = 200;
export const READY_MS = 5_000;
export const CHOP_MS = 2_000;
export const COOK_MS = 6_000;
export const MAX_ORDERS = 4;
export const LATE_LOSS = 5;
export const TIP = 5;

/**
 * D domates, M marul, E et, B ekmek, K kesme tahtası, O ocak, P tabak,
 * T tezgâh, S servis, C çöp, # duvar, . zemin
 */
export const LEVELS = [
  {
    seconds: 150,
    every: 15_000,
    patience: 75_000,
    burn: 14_000,
    recipes: ['salata', 'kofte', 'corba'],
    map: ['#DMEB#KK#', '#.......O', 'T.......O', 'T..TTT..#', 'T.......P', '#.......P', 'C.......#', '###SS####'],
  },
  {
    seconds: 180,
    every: 14_000,
    patience: 65_000,
    burn: 12_000,
    recipes: ['salata', 'kofte', 'corba', 'burger'],
    map: ['#DME#OOP#', '#...T...B', 'K...T...S', 'K...T...S', 'K...T...#', 'C...T...C', '#.......#', '#########'],
  },
  {
    seconds: 210,
    every: 14_000,
    patience: 60_000,
    burn: 10_000,
    recipes: ['salata', 'kofte', 'corba', 'burger', 'izgara'],
    map: ['#DM###BE#', '#...T...#', 'K...T...O', 'K...T...O', 'P...T...S', 'C...T...C', '#.......#', '####K####'],
  },
];

export const RECIPES: Record<string, { name: string; icon: string; parts: string[] }> = {
  salata: { name: 'Salata', icon: '🥗', parts: ['domates.d', 'marul.d'] },
  kofte: { name: 'Köfte ekmek', icon: '🥪', parts: ['ekmek', 'et.p'] },
  corba: { name: 'Domates çorbası', icon: '🍲', parts: ['domates.p'] },
  burger: { name: 'Hamburger', icon: '🍔', parts: ['ekmek', 'et.p', 'marul.d'] },
  izgara: { name: 'Izgara tabağı', icon: '🍛', parts: ['domates.p', 'et.p', 'marul.d'] },
};
export const worth = (recipe: string) => 10 + 5 * RECIPES[recipe].parts.length;

const CRATES: Record<string, string> = { D: 'domates', M: 'marul', E: 'et', B: 'ekmek' };

/** Something a cook can hold: "et", "et.d" (doğranmış), "et.p" (pişmiş), "yanik", or a plate "tabak:ekmek+et.p". */
export type Item = string;
export const isPlate = (i: Item) => i.startsWith('tabak:');
export const partsOf = (i: Item): string[] => i.slice(6).split('+').filter(Boolean);
const plate = (parts: string[]): Item => `tabak:${parts.slice().sort().join('+')}`;
const choppable = (i: Item) => i === 'domates' || i === 'marul' || i === 'et';
const cookable = (i: Item) => i === 'domates.d' || i === 'et.d';
const servable = (i: Item) => i === 'ekmek' || i.endsWith('.p') || i === 'domates.d' || i === 'marul.d';
/** Puts an ingredient on a plate, or null when it does not belong there. */
export function plateUp(dish: Item, part: Item): Item | null {
  const parts = partsOf(dish);
  return servable(part) && parts.length < 3 && !parts.includes(part) ? plate([...parts, part]) : null;
}
export const recipeOf = (dish: Item) => Object.keys(RECIPES).find((r) => plate(RECIPES[r].parts) === dish);

export interface Slot {
  item: Item | null;
  /** Stove: when it was put on. Board: when the current chopping started. */
  since: number;
  /** Board: chopping still to do (ms). */
  left: number;
  /** Board: who is chopping. */
  by: PlayerId | null;
}

export interface Cook {
  /** Cells of the walk; the last one is where the cook stands afterwards. */
  path: number[];
  /** When the walk started. */
  at: number;
  /** Station to use on arrival. */
  go: number | null;
  hand: Item | null;
  /** Board this cook is chopping at. */
  work: number | null;
}

export interface Order {
  id: number;
  recipe: string;
  at: number;
  until: number;
}

export interface Pop {
  id: number;
  at: number;
  cell: number;
  text: string;
  bad?: boolean;
}

export interface LokantaState {
  level: number;
  order: PlayerId[];
  gone: PlayerId[];
  /** Cooks at the start: the target stays fair when someone leaves. */
  crew: number;
  cooks: Record<PlayerId, Cook>;
  slots: Record<number, Slot>;
  orders: Order[];
  orderId: number;
  nextOrder: number;
  seed: number;
  points: number;
  served: number;
  missed: number;
  scores: Record<PlayerId, number>;
  pops: Pop[];
  popId: number;
  startAt: number;
  endAt: number;
  done: boolean;
}

export type LokantaAction = { t: 'use'; cell: number };

export const active = (s: LokantaState) => s.order.filter((p) => !s.gone.includes(p));
export const kind = (s: Pick<LokantaState, 'level'>, cell: number) => LEVELS[s.level].map[Math.floor(cell / W)]?.[cell % W] ?? '#';
export const isStation = (k: string) => k !== '#' && k !== '.';
const beside = (a: number, b: number) => Math.abs((a % W) - (b % W)) + Math.abs(Math.floor(a / W) - Math.floor(b / W)) === 1;
export const cookCell = (c: Cook, now: number) => c.path[Math.max(0, Math.min(c.path.length - 1, Math.floor((now - c.at) / STEP_MS)))];
const arrived = (c: Cook, now: number) => now >= c.at + (c.path.length - 1) * STEP_MS;

/** Points for three stars; about three quarters of what the flawless bot kitchen in tests/lokanta.test.ts earns. */
export const TARGET = [
  [0, 100, 160, 210, 260],
  [0, 130, 220, 280, 340],
  [0, 120, 190, 240, 270],
];
export const target = (s: Pick<LokantaState, 'level' | 'crew'>) => TARGET[s.level][Math.min(4, Math.max(1, s.crew))];
export const stars = (s: LokantaState) => Math.min(3, Math.floor((3 * s.points) / target(s)));
/** More cooks, more guests. */
const gapFor = (s: LokantaState) => LEVELS[s.level].every / (0.4 + 0.3 * Math.max(1, active(s).length));

export function init(players: PlayerId[], rng: Rng, level = 1, now = 0): LokantaState {
  const lvl = Math.max(0, Math.min(2, Math.round(level) || 0));
  const slots: Record<number, Slot> = {};
  const map = LEVELS[lvl].map;
  for (let c = 0; c < W * H; c++) if ('KOT'.includes(map[Math.floor(c / W)][c % W])) slots[c] = { item: null, since: 0, left: 0, by: null };
  // Two on each side of the kitchen.
  const starts = [2 * W + 2, 2 * W + 6, 5 * W + 2, 5 * W + 6];
  return {
    level: lvl,
    order: players.slice(),
    gone: [],
    crew: players.length,
    cooks: Object.fromEntries(players.map((p, i) => [p, { path: [starts[i % 4]], at: now, go: null, hand: null, work: null }])),
    slots,
    orders: [],
    orderId: 0,
    nextOrder: now + READY_MS,
    seed: Math.floor(rng() * 0xffffffff) >>> 0,
    points: 0,
    served: 0,
    missed: 0,
    scores: Object.fromEntries(players.map((p) => [p, 0])),
    pops: [],
    popId: 0,
    startAt: now + READY_MS,
    endAt: now ? now + READY_MS + LEVELS[lvl].seconds * 1000 : 0,
    done: false,
  };
}

const pop = (s: LokantaState, now: number, cell: number, text: string, bad = false): LokantaState => ({
  ...s,
  popId: s.popId + 1,
  pops: [...s.pops.filter((p) => now - p.at < 3000).slice(-5), { id: s.popId + 1, at: now, cell, text, ...(bad ? { bad } : {}) }],
});
const setCook = (s: LokantaState, p: PlayerId, c: Partial<Cook>): LokantaState => ({ ...s, cooks: { ...s.cooks, [p]: { ...s.cooks[p], ...c } } });
const setSlot = (s: LokantaState, cell: number, v: Partial<Slot>): LokantaState => ({ ...s, slots: { ...s.slots, [cell]: { ...s.slots[cell], ...v } } });
const credit = (s: LokantaState, p: PlayerId, n: number): LokantaState => ({ ...s, scores: { ...s.scores, [p]: (s.scores[p] ?? 0) + n } });

/** Puts the knife down; the board remembers how much is left. */
function stopChopping(s: LokantaState, p: PlayerId, now: number): LokantaState {
  const cell = s.cooks[p].work;
  if (cell === null) return s;
  const b = s.slots[cell];
  return setCook(setSlot(s, cell, { by: null, left: Math.max(0, b.left - (now - b.since)) }), p, { work: null });
}

function serve(s: LokantaState, p: PlayerId, cell: number, dish: Item, now: number): LokantaState {
  const recipe = recipeOf(dish);
  const o = s.orders.filter((x) => x.recipe === recipe).sort((a, b) => a.until - b.until)[0];
  if (!recipe || !o) return pop(s, now, cell, 'Böyle sipariş yok', true);
  const tip = o.until - now >= (o.until - o.at) / 2 ? TIP : 0;
  const gain = worth(recipe) + tip;
  const t: LokantaState = { ...setCook(s, p, { hand: null }), orders: s.orders.filter((x) => x !== o), points: s.points + gain, served: s.served + 1 };
  return pop(credit(t, p, 2), now, cell, tip ? `+${gain} bahşişli!` : `+${gain}`);
}

/** The cook stands at the station: do what makes sense with what they hold. */
function use(s: LokantaState, p: PlayerId, cell: number, now: number): LokantaState {
  const hand = s.cooks[p].hand;
  const k = kind(s, cell);
  const no = (text: string) => pop(s, now, cell, text, true);
  const take = (t: LokantaState, item: Item | null) => setCook(t, p, { hand: item });

  if (CRATES[k]) {
    if (!hand) return take(s, CRATES[k]);
    const dish = isPlate(hand) ? plateUp(hand, CRATES[k]) : null;
    return dish ? credit(take(s, dish), p, 1) : no('Elin dolu');
  }
  if (k === 'C') return hand ? take(s, null) : s;
  if (k === 'P') {
    if (!hand) return take(s, plate([]));
    if (isPlate(hand)) return partsOf(hand).length ? no('Elinde tabak var') : take(s, null);
    const dish = plateUp(plate([]), hand);
    return dish ? credit(take(s, dish), p, 1) : no('Bu tabağa konmaz');
  }
  if (k === 'S') return hand && isPlate(hand) ? serve(s, p, cell, hand, now) : no('Önce tabağa koy');

  const slot = s.slots[cell];
  if (!slot) return s;
  if (!slot.item) {
    if (!hand) return s;
    if (k === 'K') {
      if (!choppable(hand)) return no('Bu doğranmaz');
      return setCook(setSlot(s, cell, { item: hand, since: now, left: CHOP_MS, by: p }), p, { hand: null, work: cell });
    }
    if (k === 'O') {
      if (!cookable(hand)) return no(hand === 'et' || hand === 'domates' ? 'Önce doğra' : 'Bu pişmez');
      return credit(take(setSlot(s, cell, { item: hand, since: now }), null), p, 1);
    }
    return take(setSlot(s, cell, { item: hand }), null);
  }

  const free = (t: LokantaState) => setSlot(t, cell, { item: null, since: 0, left: 0, by: null });
  if (k === 'K' && choppable(slot.item)) {
    if (slot.by) return no('Tahta dolu');
    return hand ? no('Elin dolu') : setCook(setSlot(s, cell, { by: p, since: now }), p, { work: cell });
  }
  if (k === 'O' && cookable(slot.item)) return no('Daha pişmedi');
  if (!hand) return free(take(s, slot.item));
  if (isPlate(hand)) {
    const dish = plateUp(hand, slot.item);
    if (dish) return free(credit(take(s, dish), p, 1));
  } else if (isPlate(slot.item)) {
    const dish = plateUp(slot.item, hand);
    if (dish) return credit(take(setSlot(s, cell, { item: dish }), null), p, 1);
  }
  return no('Burası dolu');
}

export function act(s: LokantaState, id: PlayerId, a: LokantaAction, now = 0): LokantaState | null {
  if (s.done || !a || a.t !== 'use' || now < s.startAt || !active(s).includes(id)) return null;
  if (!Number.isInteger(a.cell) || a.cell < 0 || a.cell >= W * H || !isStation(kind(s, a.cell))) return null;
  const cook = s.cooks[id];
  if (cook.work === a.cell) return null;
  const path = walk(W, H, (c) => kind(s, c) === '.', cookCell(cook, now), (c) => beside(c, a.cell));
  if (!path) return null;
  const t = setCook(stopChopping(s, id, now), id, { path, at: now, go: a.cell });
  return path.length === 1 ? setCook(use(t, id, a.cell, now), id, { go: null }) : t;
}

export function tick(s: LokantaState, now: number): LokantaState {
  if (s.done) return s;
  let t = s;
  const L = LEVELS[t.level];
  if (!t.endAt) t = { ...t, startAt: now, nextOrder: now, endAt: now + L.seconds * 1000 };
  if (now < t.startAt) return t;
  for (const p of active(t)) {
    const c = t.cooks[p];
    if (c.go !== null && arrived(c, now)) t = setCook(use(t, p, c.go, now), p, { go: null });
  }
  for (const key of Object.keys(t.slots)) {
    const cell = Number(key);
    const b = t.slots[cell];
    if (b.by && now - b.since >= b.left) t = credit(setCook(setSlot(t, cell, { item: `${b.item}.d`, by: null, left: 0 }), b.by, { work: null }), b.by, 1);
    else if (b.item && kind(t, cell) === 'O') {
      if (cookable(b.item) && now - b.since >= COOK_MS) t = setSlot(t, cell, { item: b.item.replace('.d', '.p') });
      else if (b.item.endsWith('.p') && now - b.since >= COOK_MS + L.burn) t = pop(setSlot(t, cell, { item: 'yanik' }), now, cell, 'Yandı!', true);
    }
  }
  const late = t.orders.filter((o) => now >= o.until);
  if (late.length) {
    t = { ...t, orders: t.orders.filter((o) => now < o.until), points: Math.max(0, t.points - LATE_LOSS * late.length), missed: t.missed + late.length };
    t = pop(t, now, Math.floor(H / 2) * W + 4, `Müşteri gitti −${LATE_LOSS * late.length}`, true);
  }
  if (now >= t.nextOrder || !t.orders.length) {
    if (t.orders.length < MAX_ORDERS) {
      const rng = createRng((t.seed ^ Math.imul(t.orderId + 1, 0x9e3779b1)) >>> 0);
      const last = t.orders.at(-1)?.recipe;
      const recipe = pick(rng, L.recipes.filter((r) => r !== last));
      t = { ...t, orderId: t.orderId + 1, orders: [...t.orders, { id: t.orderId + 1, recipe, at: now, until: now + L.patience }], nextOrder: now + gapFor(t) };
    }
  }
  return now >= t.endAt ? { ...t, done: true } : t;
}

export function drop(s: LokantaState, id: PlayerId, now = 0): LokantaState {
  if (s.gone.includes(id) || !s.order.includes(id)) return s;
  const t: LokantaState = { ...stopChopping(s, id, now), gone: [...s.gone, id] };
  return active(t).length < 1 ? { ...t, done: true } : t;
}

export function result(s: LokantaState): GameResult | null {
  if (!s.done) return null;
  const n = stars(s);
  return {
    ...rankByScore(active(s), s.scores, s.gone, `${s.served} tabak servis edildi, ${s.points} puan ${'⭐'.repeat(n) || '(yıldız yok)'}`),
    coop: Math.min(1, s.points / target(s)),
  };
}
