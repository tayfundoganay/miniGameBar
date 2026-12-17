import { createRng, secretSeed, shuffle, type Rng } from '../../core/rng';
import type { GameResult, PlayerId } from '../../core/types';

/**
 * Kervan Pazarı: a trading game. Every round each merchant gets goods from
 * their workshops plus a little luck, then everyone trades freely at the same
 * time: offers to one player or to all, deliveries to public orders, the
 * harbour (bank) and new workshops. Most gold after the last round wins.
 * Everything is public; only the seed (future orders and events) stays on the host.
 */

export const GOODS = ['baharat', 'ipek', 'cay', 'seramik'] as const;
export type Good = (typeof GOODS)[number];
export const GOOD_NAMES: Record<Good, string> = { baharat: 'Baharat', ipek: 'İpek', cay: 'Çay', seramik: 'Seramik' };
export const GOOD_ICONS: Record<Good, string> = { baharat: '🌶️', ipek: '🧵', cay: '🍵', seramik: '🏺' };

export const MIN_PLAYERS = 2;
export const ROUNDS = [6, 8, 10];
export const TRADE_MS = [100_000, 85_000, 70_000];
export const SUMMARY_MS = 7_000;
export const START_GOLD = 5;
export const SELL_PRICE = 1;
export const BUY_PRICE = 3;
export const WORKSHOP_COST = 8;
export const CHEAP_WORKSHOP = 5;
export const RANDOM_INCOME = 2;
export const ORDER_SLOTS = 4;
export const MAX_OFFERS = 3;
export const MAX_QTY = 20;
export const EVENT_BONUS = 3;

export type Bag = Record<Good, number>;
/** Goods plus gold, for trade offers. */
export type Lot = Bag & { altin: number };

export interface Order {
  id: number;
  need: Bag;
  /** Rounds this order has been on the board. */
  age: number;
}

export interface Offer {
  id: number;
  from: PlayerId;
  /** One player, or null for anyone. */
  to: PlayerId | null;
  give: Lot;
  want: Lot;
}

export interface Merchant {
  gold: number;
  goods: Bag;
  workshops: Bag;
  /** Orders delivered (for the summary). */
  delivered: number;
}

export type EventId = 'sakin' | 'talep-baharat' | 'talep-ipek' | 'talep-cay' | 'talep-seramik' | 'firtina' | 'bereket' | 'kitlik' | 'ucuz-atolye';

export const EVENTS: Record<EventId, { icon: string; title: string; text: string }> = {
  sakin: { icon: '☀️', title: 'Sakin pazar', text: 'Bu tur olağan bir gün.' },
  'talep-baharat': { icon: '🌶️', title: 'Baharat rüzgârı', text: `İçinde baharat olan siparişler +${EVENT_BONUS} altın öder.` },
  'talep-ipek': { icon: '🧵', title: 'İpek modası', text: `İçinde ipek olan siparişler +${EVENT_BONUS} altın öder.` },
  'talep-cay': { icon: '🍵', title: 'Çay şenliği', text: `İçinde çay olan siparişler +${EVENT_BONUS} altın öder.` },
  'talep-seramik': { icon: '🏺', title: 'Saray seramiği istiyor', text: `İçinde seramik olan siparişler +${EVENT_BONUS} altın öder.` },
  firtina: { icon: '⛈️', title: 'Fırtına', text: 'Liman kapalı: bu tur bankaya mal satılamaz, alınamaz.' },
  bereket: { icon: '🌾', title: 'Bereket', text: `Herkes bu tur ${RANDOM_INCOME} yerine ${RANDOM_INCOME + 2} rastgele mal aldı.` },
  kitlik: { icon: '🥀', title: 'Kıtlık', text: 'Bu tur kimse rastgele mal almadı, sadece atölyeler üretti.' },
  'ucuz-atolye': { icon: '🔨', title: 'Usta kalfalar', text: `Atölye kurmak bu tur ${CHEAP_WORKSHOP} altın.` },
};
const RANDOM_EVENTS: EventId[] = ['talep-baharat', 'talep-ipek', 'talep-cay', 'talep-seramik', 'firtina', 'bereket', 'kitlik', 'ucuz-atolye', 'sakin'];

export type Phase = 'trade' | 'summary' | 'over';

export interface KervanState {
  level: number;
  order: PlayerId[];
  gone: PlayerId[];
  rounds: number;
  /** 1-based round. */
  round: number;
  phase: Phase;
  phaseEnd: number;
  tradeMs: number;
  event: EventId;
  merchants: Record<PlayerId, Merchant>;
  orders: Order[];
  offers: Offer[];
  ready: PlayerId[];
  /** Short public log of what happened. */
  log: { n: number; text: string }[];
  logN: number;
  nextId: number;
  /** Gold per player at the start of the round, to show the round's gain. */
  roundStart: Record<PlayerId, number>;
  /** Host-only: drives future orders, events and luck. 0 in the public copy. */
  seed: number;
}

export type KervanAction =
  | { t: 'offer'; to: PlayerId | null; give: Lot; want: Lot }
  | { t: 'cancel'; id: number }
  | { t: 'accept'; id: number }
  | { t: 'decline'; id: number }
  | { t: 'fill'; id: number }
  | { t: 'sell'; g: Good }
  | { t: 'buy'; g: Good }
  | { t: 'build'; g: Good }
  | { t: 'ready'; on: boolean };

// ---------- Helpers ----------

export const emptyBag = (): Bag => ({ baharat: 0, ipek: 0, cay: 0, seramik: 0 });
export const emptyLot = (): Lot => ({ ...emptyBag(), altin: 0 });
export const bagSize = (b: Bag) => GOODS.reduce((n, g) => n + b[g], 0);
export const lotEmpty = (l: Lot) => bagSize(l) + l.altin === 0;

export function hasBag(m: Merchant, need: Bag): boolean {
  return GOODS.every((g) => m.goods[g] >= need[g]);
}

export function hasLot(m: Merchant, lot: Lot): boolean {
  return hasBag(m, lot) && m.gold >= lot.altin;
}

/** Validates a lot coming from a client: whole numbers in range. */
export function cleanLot(v: unknown): Lot | null {
  if (!v || typeof v !== 'object') return null;
  const out = emptyLot();
  for (const k of [...GOODS, 'altin'] as const) {
    const n = (v as Record<string, unknown>)[k] ?? 0;
    if (typeof n !== 'number' || !Number.isInteger(n) || n < 0 || n > MAX_QTY * (k === 'altin' ? 10 : 1)) return null;
    out[k] = n;
  }
  return out;
}

/** Base value of an order: 2 per good, 3 per extra kind, 2 more for big ones. */
export function baseValue(need: Bag): number {
  const n = bagSize(need);
  const kinds = GOODS.filter((g) => need[g] > 0).length;
  return 2 * n + 3 * (kinds - 1) + (n >= 5 ? 2 : 0);
}

export function orderValue(o: Order, event: EventId): number {
  const g = event.startsWith('talep-') ? (event.slice(6) as Good) : null;
  return baseValue(o.need) + (g && o.need[g] > 0 ? EVENT_BONUS : 0);
}

export function workshopCost(event: EventId): number {
  return event === 'ucuz-atolye' ? CHEAP_WORKSHOP : WORKSHOP_COST;
}

export function active(s: KervanState): PlayerId[] {
  return s.order.filter((p) => !s.gone.includes(p));
}

function rngFor(s: KervanState, salt: number): Rng {
  return createRng((s.seed ^ Math.imul(s.round + 1, 0x9e3779b1) ^ Math.imul(s.nextId + 1, 0x85ebca6b) ^ salt) >>> 0);
}

function randomGood(rng: Rng): Good {
  return GOODS[Math.floor(rng() * GOODS.length)];
}

function newOrder(s: KervanState, salt: number): Order {
  const rng = rngFor(s, salt);
  // Çaylak 3-4 goods, Usta 3-5, Efsane 4-6.
  const size = (s.level === 2 ? 4 : 3) + Math.floor(rng() * (s.level === 0 ? 2 : 3));
  const need = emptyBag();
  for (let i = 0; i < size; i++) need[randomGood(rng)]++;
  return { id: s.nextId, need, age: 0 };
}

function addLog(s: KervanState, text: string): Pick<KervanState, 'log' | 'logN'> {
  const n = s.logN + 1;
  return { log: [...s.log, { n, text }].slice(-30), logN: n };
}

function setMerchant(s: KervanState, id: PlayerId, m: Merchant): Record<PlayerId, Merchant> {
  return { ...s.merchants, [id]: m };
}

function move(m: Merchant, lot: Lot, sign: 1 | -1): Merchant {
  const goods = { ...m.goods };
  for (const g of GOODS) goods[g] += sign * lot[g];
  return { ...m, goods, gold: m.gold + sign * lot.altin };
}

// ---------- Setup and rounds ----------

/** Pays income and opens round `round` (or ends the game). */
function openRound(s: KervanState, round: number, now: number): KervanState {
  if (round > s.rounds || active(s).length < MIN_PLAYERS) return { ...s, phase: 'over', phaseEnd: 0, offers: [], ready: [] };
  let next: KervanState = { ...s, round };
  const rng = rngFor(next, 11);
  const event: EventId = round === 1 ? 'sakin' : RANDOM_EVENTS[Math.floor(rng() * RANDOM_EVENTS.length)];
  const extra = event === 'bereket' ? RANDOM_INCOME + 2 : event === 'kitlik' ? 0 : RANDOM_INCOME;
  const merchants = { ...next.merchants };
  for (const id of active(next)) {
    const m = merchants[id];
    const goods = { ...m.goods };
    for (const g of GOODS) goods[g] += m.workshops[g];
    for (let i = 0; i < extra; i++) goods[randomGood(rng)]++;
    merchants[id] = { ...m, goods };
  }
  // The oldest unfilled order leaves the market every round after the first, a new one arrives.
  let orders = next.orders.map((o) => ({ ...o, age: o.age + 1 }));
  if (round > 1 && orders.length) {
    const oldest = orders.reduce((a, b) => (b.age > a.age || (b.age === a.age && b.id < a.id) ? b : a));
    orders = orders.filter((o) => o !== oldest);
  }
  next = { ...next, merchants, orders };
  while (next.orders.length < ORDER_SLOTS) {
    next = { ...next, orders: [...next.orders, newOrder(next, 17 + next.orders.length)], nextId: next.nextId + 1 };
  }
  return {
    ...next,
    phase: 'trade',
    phaseEnd: now ? now + next.tradeMs : 0,
    event,
    offers: [],
    ready: [],
    roundStart: Object.fromEntries(active(next).map((p) => [p, next.merchants[p].gold])),
    ...addLog(next, `${round}. tur: ${EVENTS[event].icon} ${EVENTS[event].title}`),
  };
}

export function init(players: PlayerId[], _rng: Rng, level: number, now = 0): KervanState {
  const lvl = Math.max(0, Math.min(2, level | 0));
  const seed = secretSeed();
  // Every merchant starts with a different speciality: two workshops of one good.
  const kinds = shuffle(createRng(seed), GOODS);
  const specials = players.map((_, i) => kinds[i % kinds.length]);
  const merchants: Record<PlayerId, Merchant> = {};
  players.forEach((p, i) => {
    const workshops = emptyBag();
    workshops[specials[i]] = 2;
    merchants[p] = { gold: START_GOLD, goods: emptyBag(), workshops, delivered: 0 };
  });
  const s: KervanState = {
    level: lvl,
    order: players.slice(),
    gone: [],
    rounds: ROUNDS[lvl],
    round: 0,
    phase: 'trade',
    phaseEnd: 0,
    tradeMs: TRADE_MS[lvl],
    event: 'sakin',
    merchants,
    orders: [],
    offers: [],
    ready: [],
    log: [],
    logN: 0,
    nextId: 1,
    roundStart: {},
    seed,
  };
  return openRound(s, 1, now);
}

function endRound(s: KervanState, now: number): KervanState {
  const last = s.round >= s.rounds;
  return {
    ...s,
    phase: last ? 'over' : 'summary',
    phaseEnd: last ? 0 : now + SUMMARY_MS,
    offers: [],
    ready: [],
    ...addLog(s, `${s.round}. tur bitti.`),
  };
}

// ---------- Moves ----------

export function act(s: KervanState, by: PlayerId, a: KervanAction, now = 0): KervanState | null {
  if (!a || typeof a !== 'object' || s.phase !== 'trade' || !s.order.includes(by) || s.gone.includes(by)) return null;
  const me = s.merchants[by];

  switch (a.t) {
    case 'offer': {
      const give = cleanLot(a.give);
      const want = cleanLot(a.want);
      if (!give || !want || (lotEmpty(give) && lotEmpty(want)) || !hasLot(me, give)) return null;
      if (a.to !== null && (a.to === by || !active(s).includes(a.to))) return null;
      if (s.offers.filter((o) => o.from === by).length >= MAX_OFFERS) return null;
      const offer: Offer = { id: s.nextId, from: by, to: a.to, give, want };
      return { ...s, offers: [...s.offers, offer], nextId: s.nextId + 1 };
    }
    case 'cancel': {
      const o = s.offers.find((x) => x.id === a.id);
      if (!o || o.from !== by) return null;
      return { ...s, offers: s.offers.filter((x) => x !== o) };
    }
    case 'decline': {
      const o = s.offers.find((x) => x.id === a.id);
      if (!o || o.to !== by) return null;
      return { ...s, offers: s.offers.filter((x) => x !== o) };
    }
    case 'accept': {
      const o = s.offers.find((x) => x.id === a.id);
      if (!o || o.from === by || (o.to !== null && o.to !== by)) return null;
      const seller = s.merchants[o.from];
      if (!seller || s.gone.includes(o.from) || !hasLot(seller, o.give) || !hasLot(me, o.want)) return null;
      const merchants = {
        ...s.merchants,
        [o.from]: move(move(seller, o.give, -1), o.want, 1),
        [by]: move(move(me, o.want, -1), o.give, 1),
      };
      return { ...s, merchants, offers: s.offers.filter((x) => x !== o) };
    }
    case 'fill': {
      const o = s.orders.find((x) => x.id === a.id);
      if (!o || !hasBag(me, o.need)) return null;
      const value = orderValue(o, s.event);
      const goods = { ...me.goods };
      for (const g of GOODS) goods[g] -= o.need[g];
      let next: KervanState = {
        ...s,
        merchants: setMerchant(s, by, { ...me, goods, gold: me.gold + value, delivered: me.delivered + 1 }),
        orders: s.orders.filter((x) => x !== o),
      };
      next = { ...next, orders: [...next.orders, newOrder(next, 29)], nextId: next.nextId + 1 };
      return { ...next, ...addLog(next, `@${by} bir siparişi teslim etti: +${value} altın`) };
    }
    case 'sell': {
      if (!GOODS.includes(a.g) || s.event === 'firtina' || me.goods[a.g] < 1) return null;
      return { ...s, merchants: setMerchant(s, by, { ...me, goods: { ...me.goods, [a.g]: me.goods[a.g] - 1 }, gold: me.gold + SELL_PRICE }) };
    }
    case 'buy': {
      if (!GOODS.includes(a.g) || s.event === 'firtina' || me.gold < BUY_PRICE) return null;
      return { ...s, merchants: setMerchant(s, by, { ...me, goods: { ...me.goods, [a.g]: me.goods[a.g] + 1 }, gold: me.gold - BUY_PRICE }) };
    }
    case 'build': {
      const cost = workshopCost(s.event);
      if (!GOODS.includes(a.g) || me.gold < cost) return null;
      const next = { ...s, merchants: setMerchant(s, by, { ...me, gold: me.gold - cost, workshops: { ...me.workshops, [a.g]: me.workshops[a.g] + 1 } }) };
      return { ...next, ...addLog(next, `@${by} ${GOOD_NAMES[a.g].toLocaleLowerCase('tr')} atölyesi kurdu`) };
    }
    case 'ready': {
      const ready = a.on ? (s.ready.includes(by) ? s.ready : [...s.ready, by]) : s.ready.filter((p) => p !== by);
      if (ready === s.ready) return null;
      const next = { ...s, ready };
      return active(s).every((p) => ready.includes(p)) ? endRound(next, now) : next;
    }
  }
  return null;
}

export function tick(s: KervanState, now: number): KervanState {
  if (s.phase === 'over') return s;
  if (s.phaseEnd === 0) return { ...s, phaseEnd: now + (s.phase === 'trade' ? s.tradeMs : SUMMARY_MS) };
  if (now < s.phaseEnd) return s;
  return s.phase === 'trade' ? endRound(s, now) : openRound(s, s.round + 1, now);
}

export function drop(s: KervanState, id: PlayerId, now: number): KervanState {
  if (s.gone.includes(id) || !s.order.includes(id)) return s;
  const next: KervanState = {
    ...s,
    gone: [...s.gone, id],
    offers: s.offers.filter((o) => o.from !== id && o.to !== id),
    ready: s.ready.filter((p) => p !== id),
    ...addLog(s, `@${id} pazardan ayrıldı`),
  };
  if (next.phase === 'over') return next;
  if (active(next).length < MIN_PLAYERS) return { ...next, phase: 'over', phaseEnd: 0 };
  if (next.phase === 'trade' && active(next).every((p) => next.ready.includes(p))) return endRound(next, now);
  return next;
}

/** Final worth: gold, ties broken by goods left. */
export function result(s: KervanState): GameResult | null {
  if (s.phase !== 'over') return null;
  const key = (p: PlayerId) => s.merchants[p].gold * 1000 + bagSize(s.merchants[p].goods);
  const stayed = active(s).sort((a, b) => key(b) - key(a));
  const ranking: PlayerId[][] = [];
  for (const id of stayed) {
    const last = ranking[ranking.length - 1];
    if (last && key(last[0]) === key(id)) last.push(id);
    else ranking.push([id]);
  }
  if (s.gone.length) ranking.push(s.gone.slice());
  const best = stayed[0];
  return { ranking, scores: Object.fromEntries(stayed.map((p) => [p, s.merchants[p].gold])), summary: best ? `En zengin tüccar ${s.merchants[best].gold} altınla bitirdi` : undefined };
}

export function publicView(s: KervanState): KervanState {
  return { ...s, seed: 0 };
}

/** Nothing is lost on a host change except the seed: draw a new one. */
export function restore(pub: KervanState): KervanState {
  return { ...pub, seed: secretSeed(), phaseEnd: pub.phase === 'over' ? 0 : pub.phaseEnd };
}
