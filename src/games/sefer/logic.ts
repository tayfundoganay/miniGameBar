import { createRng, randInt, secretSeed, shuffle, type Rng } from '../../core/rng';
import type { GameResult, PlayerId } from '../../core/types';

/**
 * Kayıp Vadi Seferi: one game in three linked stages.
 *
 *  1. Çarşı (market): sealed bids decide who picks gear first from the stall.
 *     Gold you do not spend is worth points at the end.
 *  2. Kanyon (canyon): at every pass everyone secretly picks one of three paths.
 *     Crowded paths split the loot, one path hides a hazard. Steps cost food;
 *     gear from the market (rope, map, camel, food) changes everything here.
 *  3. Tapınak (temple): explorers dig hidden tiles in turn. Whoever got deepest
 *     in the canyon digs first; lanterns from the market let you peek.
 *
 * Score = gold left + canyon loot + temple treasure.
 */

export const MIN_PLAYERS = 2;
export const START_GOLD = 10;
export const START_FOOD = 2;
export const MARKET_ROUNDS = 2;
export const STEPS = [4, 5, 6];
export const HAZARD_LOSS = [2, 3, 4];
export const TRAP_VALUE = [-3, -3, -4];
export const DIGS_EACH = 3;
export const PEEKS_PER_LANTERN = 2;
export const CAMEL_BONUS = 2;
export const PURSE_GOLD = 4;

export const INTRO_MS = 9_000;
export const BID_MS = 20_000;
export const PICK_MS = 15_000;
export const CHOOSE_MS = 20_000;
export const REVEAL_MS = 7_000;
export const DIG_MS = 15_000;

export type ItemId = 'erzak' | 'ip' | 'harita' | 'fener' | 'deve' | 'kese';
export const ITEMS: Record<ItemId, { icon: string; name: string; text: string }> = {
  erzak: { icon: '🥫', name: 'Erzak çantası', text: '+3 erzak. Kanyonda her ilerleyiş 1 erzak yer.' },
  ip: { icon: '🪢', name: 'Halat', text: 'Kanyonda seni bir tehlikeden bir kez kurtarır.' },
  harita: { icon: '🗺️', name: 'Eski harita', text: 'Kanyonda her geçitte tehlikeli yolu sana gizlice gösterir.' },
  fener: { icon: '🔦', name: 'Fener', text: `Tapınakta ${PEEKS_PER_LANTERN} taşın altını gizlice görürsün.` },
  deve: { icon: '🐪', name: 'Deve', text: `Kanyonda ganimet aldığın her geçitte +${CAMEL_BONUS} ganimet taşır.` },
  kese: { icon: '💰', name: 'Altın kesesi', text: `Hemen +${PURSE_GOLD} altın (oyun sonunda puan).` },
};
export const ITEM_IDS = Object.keys(ITEMS) as ItemId[];
/** Market deck; the first 2 × players cards are used. */
const DECK: ItemId[] = ['harita', 'fener', 'deve', 'ip', 'erzak', 'erzak', 'kese', 'fener', 'ip', 'erzak', 'deve', 'kese'];

export const HAZARDS = ['🪨 Kaya düşmesi', '🦂 Akrep yuvası', '🌪️ Kum fırtınası', '🌉 Çöken köprü', '🐍 Yılan çukuru'];
export const PATH_NAMES = ['Sol yol', 'Orta yol', 'Sağ yol'];

export type Stage = 'carsi' | 'kanyon' | 'tapinak' | 'over';
export type Phase = 'intro' | 'bid' | 'pick' | 'choose' | 'reveal' | 'dig' | 'over';

export interface Explorer {
  gold: number;
  food: number;
  gear: Record<ItemId, number>;
  loot: number;
  depth: number;
  treasure: number;
}

export interface Path {
  loot: number;
  dist: number;
}

export interface StepResult {
  step: number;
  hazard: number;
  hazardName: string;
  /** Path index per explorer, -1 = camped. */
  choices: Record<PlayerId, number>;
  gains: Record<PlayerId, { loot: number; dist: number; saved: boolean; hit: boolean; food: number }>;
}

export interface Tile {
  /** null while hidden (public copy) or before digging. */
  value: number | null;
  by: PlayerId | null;
}

export interface SeferState {
  level: number;
  order: PlayerId[];
  gone: PlayerId[];
  stage: Stage;
  phase: Phase;
  phaseEnd: number;
  /** Players who asked to skip the intro / reveal pause. */
  ready: PlayerId[];
  explorers: Record<PlayerId, Explorer>;
  // Market
  marketRound: number;
  stall: ItemId[];
  /** Sealed bids. Null in the public copy. */
  bids: Record<PlayerId, number> | null;
  /** Who has bid (public). */
  bidders: PlayerId[];
  /** Revealed bids of the current market round (after bidding). */
  shownBids: Record<PlayerId, number>;
  /** Turn queue for picking gear or digging; the head is on turn. */
  queue: PlayerId[];
  // Canyon
  step: number;
  steps: number;
  paths: Path[];
  /** Hazard path per step. Host only: empty in the public copy. */
  hazards: number[];
  choices: Record<PlayerId, number> | null;
  chosen: PlayerId[];
  lastStep: StepResult | null;
  // Temple
  /** Hidden values. Host only: empty in the public copy. */
  vault: number[];
  tiles: Tile[];
  /** Tiles each lantern holder may peek at. Host only. */
  peeks: Record<PlayerId, number[]>;
  digRound: number;
  log: { n: number; text: string }[];
  logN: number;
  /** Host-only seed. 0 in the public copy. */
  seed: number;
}

export type SeferAction =
  | { t: 'ready' }
  | { t: 'bid'; gold: number }
  | { t: 'pick'; slot: number }
  | { t: 'path'; path: number }
  | { t: 'dig'; tile: number };

// ---------- helpers ----------

export const active = (s: SeferState) => s.order.filter((p) => !s.gone.includes(p));
export const emptyGear = (): Record<ItemId, number> => ({ erzak: 0, ip: 0, harita: 0, fener: 0, deve: 0, kese: 0 });
export const scoreOf = (e: Explorer) => e.gold + e.loot + e.treasure;

function rngFor(s: SeferState, salt: number): Rng {
  return createRng((s.seed ^ Math.imul(salt + 1, 0x9e3779b1) ^ Math.imul(s.step + s.marketRound * 31 + s.digRound * 7 + 1, 0x85ebca6b)) >>> 0);
}

function addLog(s: SeferState, text: string): Pick<SeferState, 'log' | 'logN'> {
  const n = s.logN + 1;
  return { log: [...s.log, { n, text }].slice(-30), logN: n };
}

function withExplorer(s: SeferState, id: PlayerId, e: Explorer): Record<PlayerId, Explorer> {
  return { ...s.explorers, [id]: e };
}

/** Order for the temple: deepest first, then most loot, then seat. */
export function templeOrder(s: SeferState): PlayerId[] {
  const seat = (p: PlayerId) => s.order.indexOf(p);
  return active(s).sort((a, b) => {
    const A = s.explorers[a];
    const B = s.explorers[b];
    return B.depth - A.depth || B.loot - A.loot || seat(a) - seat(b);
  });
}

// ---------- setup ----------

export function init(players: PlayerId[], _rng: Rng, level: number, now = 0): SeferState {
  const lvl = Math.max(0, Math.min(2, level | 0));
  const explorers: Record<PlayerId, Explorer> = {};
  for (const p of players) explorers[p] = { gold: START_GOLD, food: START_FOOD, gear: emptyGear(), loot: 0, depth: 0, treasure: 0 };
  const s: SeferState = {
    level: lvl,
    order: players.slice(),
    gone: [],
    stage: 'carsi',
    phase: 'intro',
    phaseEnd: now ? now + INTRO_MS : 0,
    ready: [],
    explorers,
    marketRound: 0,
    stall: [],
    bids: {},
    bidders: [],
    shownBids: {},
    queue: [],
    step: 0,
    steps: STEPS[lvl],
    paths: [],
    hazards: [],
    choices: {},
    chosen: [],
    lastStep: null,
    vault: [],
    tiles: [],
    peeks: {},
    digRound: 0,
    log: [],
    logN: 0,
    seed: secretSeed(),
  };
  return { ...s, ...addLog(s, '🧭 Sefer başlıyor: önce çarşıda hazırlık.') };
}

// ---------- stage 1: market ----------

function openMarketRound(s: SeferState, now: number): SeferState {
  const round = s.marketRound + 1;
  const n = active(s).length;
  const deck = shuffle(createRng(s.seed ^ 0x5eed), DECK).slice(0, Math.min(DECK.length, 2 * n));
  // Fill short decks (should not happen with 6 players max) with food.
  while (deck.length < 2 * n) deck.push('erzak');
  const stall = deck.slice((round - 1) * n, round * n);
  return { ...s, marketRound: round, phase: 'bid', phaseEnd: now + BID_MS, stall, bids: {}, bidders: [], shownBids: {}, queue: [], ready: [] };
}

function closeBids(s: SeferState, now: number): SeferState {
  const bids: Record<PlayerId, number> = {};
  for (const p of active(s)) bids[p] = Math.min(s.bids?.[p] ?? 0, s.explorers[p].gold);
  const tie = rngFor(s, 3);
  const jitter = Object.fromEntries(active(s).map((p) => [p, tie()]));
  const queue = active(s).sort((a, b) => bids[b] - bids[a] || jitter[a] - jitter[b]);
  const explorers = { ...s.explorers };
  for (const p of queue) explorers[p] = { ...explorers[p], gold: explorers[p].gold - bids[p] };
  const next = { ...s, explorers, bids: {}, bidders: [], shownBids: bids, queue, phase: 'pick' as Phase, phaseEnd: now + PICK_MS };
  return { ...next, ...addLog(next, `${s.marketRound}. tezgâh: teklifler açıldı, seçim sırası belli oldu.`) };
}

function giveItem(s: SeferState, id: PlayerId, item: ItemId): Explorer {
  const e = s.explorers[id];
  const gear = { ...e.gear, [item]: e.gear[item] + 1 };
  if (item === 'erzak') return { ...e, gear, food: e.food + 3 };
  if (item === 'kese') return { ...e, gear, gold: e.gold + PURSE_GOLD };
  return { ...e, gear };
}

function pickItem(s: SeferState, id: PlayerId, slot: number, now: number): SeferState {
  const item = s.stall[slot];
  const stall = s.stall.filter((_, i) => i !== slot);
  let next: SeferState = { ...s, explorers: withExplorer(s, id, giveItem(s, id, item)), stall, queue: s.queue.slice(1), phaseEnd: now + PICK_MS };
  next = { ...next, ...addLog(next, `@${id} ${ITEMS[item].icon} ${ITEMS[item].name} aldı`) };
  return advancePicks(next, now);
}

function advancePicks(s: SeferState, now: number): SeferState {
  const queue = s.queue.filter((p) => !s.gone.includes(p));
  if (queue.length && s.stall.length) return { ...s, queue };
  if (s.marketRound < MARKET_ROUNDS) return openMarketRound({ ...s, queue: [] }, now);
  return openStage({ ...s, queue: [], stall: [] }, 'kanyon', now);
}

// ---------- stage 2: canyon ----------

function makePaths(s: SeferState): Path[] {
  const rng = rngFor(s, 5);
  const longPath = randInt(rng, 0, 2);
  return [0, 1, 2].map((i) => {
    const dist = i === longPath ? 2 : 1;
    const loot = dist === 2 ? randInt(rng, 1, 4) : randInt(rng, 3, 7) + Math.floor(s.step / 2);
    return { loot, dist };
  });
}

function openStep(s: SeferState, now: number): SeferState {
  const step = s.step + 1;
  const next = { ...s, step };
  return { ...next, paths: makePaths(next), phase: 'choose', phaseEnd: now + CHOOSE_MS, choices: {}, chosen: [], ready: [] };
}

/** Resolves a canyon step. Exported for tests. */
export function resolveStep(s: SeferState, now: number): SeferState {
  const hazard = s.hazards[s.step - 1] ?? 0;
  const choices: Record<PlayerId, number> = {};
  for (const p of active(s)) {
    const c = s.choices?.[p];
    choices[p] = c !== undefined && c >= 0 && s.explorers[p].food > 0 ? c : -1;
  }
  const crowd = [0, 0, 0];
  for (const c of Object.values(choices)) if (c >= 0) crowd[c]++;
  const explorers = { ...s.explorers };
  const gains: StepResult['gains'] = {};
  const hazardName = HAZARDS[(s.step * 7 + hazard * 3 + (s.seed % 5)) % HAZARDS.length];
  for (const p of active(s)) {
    const e = explorers[p];
    const c = choices[p];
    if (c < 0) {
      // Camp: forage one food, nothing else.
      explorers[p] = { ...e, food: e.food + 1 };
      gains[p] = { loot: 0, dist: 0, saved: false, hit: false, food: 1 };
      continue;
    }
    let gear = e.gear;
    let saved = false;
    let hit = false;
    let loot = Math.floor(s.paths[c].loot / crowd[c]);
    let dist = s.paths[c].dist;
    if (c === hazard) {
      if (e.gear.ip > 0) {
        saved = true;
        gear = { ...gear, ip: gear.ip - 1 };
      } else {
        hit = true;
        loot = -Math.min(e.loot, HAZARD_LOSS[s.level]);
        dist = 0;
      }
    }
    if (loot > 0 && e.gear.deve > 0) loot += CAMEL_BONUS * e.gear.deve;
    explorers[p] = { ...e, gear, food: e.food - 1, loot: e.loot + loot, depth: e.depth + dist };
    gains[p] = { loot, dist, saved, hit, food: -1 };
  }
  const result: StepResult = { step: s.step, hazard, hazardName, choices, gains };
  const hits = Object.values(gains).filter((g) => g.hit).length;
  const next: SeferState = { ...s, explorers, lastStep: result, choices: {}, chosen: [], phase: 'reveal', phaseEnd: now + REVEAL_MS, ready: [] };
  return {
    ...next,
    ...addLog(next, `${s.step}. geçit: ${PATH_NAMES[hazard]}nda ${hazardName}${hits ? ` (${hits} kâşif yakalandı)` : ''}`),
  };
}

// ---------- stage 3: temple ----------

function makeVault(s: SeferState): number[] {
  const rng = rngFor(s, 9);
  const n = active(s).length;
  const size = n * DIGS_EACH + 4;
  const traps = n + s.level;
  const relics = [2, 2, 3, 3, 4, 4, 5, 6, 7, 8];
  const values = [10];
  for (let i = 0; i < traps; i++) values.push(TRAP_VALUE[s.level]);
  while (values.length < size) values.push(relics[Math.floor(rng() * relics.length)]);
  return shuffle(rng, values);
}

function dealPeeks(s: SeferState, vault: number[], tiles: Tile[]): Record<PlayerId, number[]> {
  const rng = rngFor(s, 13);
  const peeks: Record<PlayerId, number[]> = {};
  const hidden = tiles.flatMap((t, i) => (t.value === null ? [i] : []));
  for (const p of active(s)) {
    const k = s.explorers[p].gear.fener * PEEKS_PER_LANTERN;
    if (k > 0) peeks[p] = shuffle(rng, hidden).slice(0, k).sort((a, b) => a - b);
  }
  void vault;
  return peeks;
}

function digQueue(s: SeferState): PlayerId[] {
  const base = templeOrder(s);
  const out: PlayerId[] = [];
  for (let r = 0; r < DIGS_EACH; r++) out.push(...(r % 2 === 0 ? base : base.slice().reverse()));
  return out;
}

function digTile(s: SeferState, id: PlayerId, tile: number, now: number): SeferState {
  const value = s.vault[tile];
  const tiles = s.tiles.map((t, i) => (i === tile ? { value, by: id } : t));
  const e = s.explorers[id];
  let next: SeferState = {
    ...s,
    tiles,
    explorers: withExplorer(s, id, { ...e, treasure: e.treasure + value }),
    queue: s.queue.slice(1),
    phaseEnd: now + DIG_MS,
  };
  const text = value === 10 ? '🗿 ALTIN PUTU buldu! +10' : value < 0 ? `💀 tuzağa bastı ${value}` : `💎 +${value} değerinde eser buldu`;
  next = { ...next, ...addLog(next, `@${id} ${text}`) };
  return advanceDigs(next);
}

function advanceDigs(s: SeferState): SeferState {
  const queue = s.queue.filter((p) => !s.gone.includes(p));
  if (queue.length && s.tiles.some((t) => t.by === null)) return { ...s, queue };
  return finish({ ...s, queue: [] });
}

function finish(s: SeferState): SeferState {
  // Show what was left under the untouched stones.
  const tiles = s.vault.length ? s.tiles.map((t, i) => (t.value === null ? { value: s.vault[i], by: null } : t)) : s.tiles;
  const next: SeferState = { ...s, tiles, stage: 'over', phase: 'over', phaseEnd: 0, queue: [], ready: [] };
  return { ...next, ...addLog(next, '🏁 Sefer bitti!') };
}

// ---------- stage changes ----------

function openStage(s: SeferState, stage: Stage, now: number): SeferState {
  if (active(s).length < MIN_PLAYERS) return finish(s);
  let next: SeferState = { ...s, stage, phase: 'intro', phaseEnd: now + INTRO_MS, ready: [], queue: [] };
  if (stage === 'kanyon') {
    const rng = rngFor(next, 7);
    next = { ...next, hazards: Array.from({ length: s.steps }, () => randInt(rng, 0, 2)), step: 0 };
    next = { ...next, ...addLog(next, '🏜️ Kervan kanyona girdi.') };
  }
  if (stage === 'tapinak') {
    const vault = makeVault(next);
    const tiles: Tile[] = vault.map(() => ({ value: null, by: null }));
    next = { ...next, vault, tiles, peeks: dealPeeks(next, vault, tiles), digRound: 0 };
    next = { ...next, ...addLog(next, '🛕 Tapınağın kapısı açıldı.') };
  }
  return next;
}

/** Leaves the intro or reveal pause. */
function advance(s: SeferState, now: number): SeferState {
  if (s.phase === 'intro') {
    if (s.stage === 'carsi') return openMarketRound(s, now);
    if (s.stage === 'kanyon') return openStep(s, now);
    if (s.stage === 'tapinak') return { ...s, phase: 'dig', phaseEnd: now + DIG_MS, queue: digQueue(s), ready: [] };
  }
  if (s.phase === 'reveal') {
    return s.step >= s.steps ? openStage(s, 'tapinak', now) : openStep(s, now);
  }
  return s;
}

// ---------- moves ----------

export function act(s: SeferState, by: PlayerId, a: SeferAction, now = 0): SeferState | null {
  if (!a || typeof a !== 'object' || s.phase === 'over' || !active(s).includes(by)) return null;
  switch (a.t) {
    case 'ready': {
      if ((s.phase !== 'intro' && s.phase !== 'reveal') || s.ready.includes(by)) return null;
      const ready = [...s.ready, by];
      const next = { ...s, ready };
      return active(s).every((p) => ready.includes(p)) ? advance(next, now) : next;
    }
    case 'bid': {
      if (s.phase !== 'bid' || s.bids === null) return null;
      const g = a.gold;
      if (!Number.isInteger(g) || g < 0 || g > s.explorers[by].gold) return null;
      const bids = { ...s.bids, [by]: g };
      const bidders = s.bidders.includes(by) ? s.bidders : [...s.bidders, by];
      const next = { ...s, bids, bidders };
      return active(s).every((p) => bidders.includes(p)) ? closeBids(next, now) : next;
    }
    case 'pick': {
      if (s.phase !== 'pick' || s.queue[0] !== by) return null;
      if (!Number.isInteger(a.slot) || a.slot < 0 || a.slot >= s.stall.length) return null;
      return pickItem(s, by, a.slot, now);
    }
    case 'path': {
      if (s.phase !== 'choose' || s.choices === null) return null;
      const p = a.path;
      if (!Number.isInteger(p) || p < -1 || p > 2) return null;
      if (p >= 0 && s.explorers[by].food <= 0) return null;
      const choices = { ...s.choices, [by]: p };
      const chosen = s.chosen.includes(by) ? s.chosen : [...s.chosen, by];
      const next = { ...s, choices, chosen };
      return active(s).every((x) => chosen.includes(x)) ? resolveStep(next, now) : next;
    }
    case 'dig': {
      if (s.phase !== 'dig' || s.queue[0] !== by || s.vault.length === 0) return null;
      if (!Number.isInteger(a.tile) || !s.tiles[a.tile] || s.tiles[a.tile].by !== null) return null;
      return digTile(s, by, a.tile, now);
    }
  }
  return null;
}

export function tick(s: SeferState, now: number): SeferState {
  if (s.phase === 'over') return s;
  if (s.phaseEnd === 0) {
    const ms = { intro: INTRO_MS, bid: BID_MS, pick: PICK_MS, choose: CHOOSE_MS, reveal: REVEAL_MS, dig: DIG_MS }[s.phase];
    return { ...s, phaseEnd: now + ms };
  }
  if (now < s.phaseEnd) return s;
  switch (s.phase) {
    case 'intro':
    case 'reveal':
      return advance(s, now);
    case 'bid':
      return closeBids(s, now);
    case 'pick': {
      // Time is up: the explorer on turn gets the first item on the stall.
      const id = s.queue[0];
      return id ? pickItem(s, id, 0, now) : advancePicks(s, now);
    }
    case 'choose':
      return resolveStep(s, now);
    case 'dig': {
      const id = s.queue[0];
      const free = s.tiles.findIndex((t) => t.by === null);
      return id && free >= 0 && s.vault.length ? digTile(s, id, free, now) : advanceDigs(s);
    }
  }
  return s;
}

export function drop(s: SeferState, id: PlayerId, now: number): SeferState {
  if (s.gone.includes(id) || !s.order.includes(id)) return s;
  let next: SeferState = { ...s, gone: [...s.gone, id], ready: s.ready.filter((p) => p !== id) };
  next = { ...next, ...addLog(next, `@${id} seferden ayrıldı`) };
  if (next.phase === 'over') return next;
  if (active(next).length < MIN_PLAYERS) return finish(next);
  const all = (list: PlayerId[]) => active(next).every((p) => list.includes(p));
  if ((next.phase === 'intro' || next.phase === 'reveal') && all(next.ready)) return advance(next, now);
  if (next.phase === 'bid' && all(next.bidders)) return closeBids(next, now);
  if (next.phase === 'choose' && all(next.chosen)) return resolveStep(next, now);
  if (next.phase === 'pick' && next.queue[0] === id) return advancePicks({ ...next, queue: next.queue.slice(1), phaseEnd: now + PICK_MS }, now);
  if (next.phase === 'pick') return advancePicks(next, now);
  if (next.phase === 'dig') return advanceDigs({ ...next, phaseEnd: next.queue[0] === id ? now + DIG_MS : next.phaseEnd });
  return next;
}

export function result(s: SeferState): GameResult | null {
  if (s.phase !== 'over') return null;
  const key = (p: PlayerId) => scoreOf(s.explorers[p]) * 1000 + s.explorers[p].treasure;
  const stayed = active(s).sort((a, b) => key(b) - key(a));
  const ranking: PlayerId[][] = [];
  for (const id of stayed) {
    const last = ranking[ranking.length - 1];
    if (last && key(last[0]) === key(id)) last.push(id);
    else ranking.push([id]);
  }
  if (s.gone.length) ranking.push(s.gone.slice());
  const best = stayed[0];
  return { ranking, scores: Object.fromEntries(stayed.map((p) => [p, scoreOf(s.explorers[p])])), summary: best ? `En başarılı kâşif ${scoreOf(s.explorers[best])} puanla döndü` : undefined };
}

// ---------- hidden info ----------

export function publicView(s: SeferState): SeferState {
  return { ...s, seed: 0, bids: null, choices: null, hazards: [], vault: [], peeks: {} };
}

/** What only this explorer sees: the dangerous path (map) and lantern peeks. */
export function privateView(s: SeferState, id: PlayerId): unknown {
  const e = s.explorers[id];
  if (!e) return null;
  const out: { hazard?: number; peeks?: { tile: number; value: number }[] } = {};
  if (s.stage === 'kanyon' && s.phase === 'choose' && e.gear.harita > 0) out.hazard = s.hazards[s.step - 1];
  if (s.stage === 'tapinak' && s.peeks[id]?.length) {
    out.peeks = s.peeks[id].filter((t) => s.tiles[t]?.by === null).map((tile) => ({ tile, value: s.vault[tile] }));
  }
  return out.hazard === undefined && !out.peeks ? null : out;
}

/**
 * A new host only has the public copy: draw a new seed, ask for sealed bids
 * and path choices again, and re-hide the canyon and the temple.
 */
export function restore(pub: SeferState): SeferState {
  let s: SeferState = { ...pub, seed: secretSeed(), bids: {}, bidders: [], choices: {}, chosen: [] };
  if (s.stage === 'kanyon') {
    const rng = rngFor(s, 7);
    s = { ...s, hazards: Array.from({ length: s.steps }, () => randInt(rng, 0, 2)) };
  }
  if (s.stage === 'tapinak' && s.tiles.length) {
    const fresh = makeVault(s);
    // Keep dug tiles as they were; re-draw the hidden ones.
    const vault = s.tiles.map((t, i) => (t.value !== null ? t.value : fresh[i]));
    s = { ...s, vault, peeks: dealPeeks(s, vault, s.tiles) };
  }
  return s;
}
