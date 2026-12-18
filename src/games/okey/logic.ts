import { createRng, secretSeed, type Rng } from '../../core/rng';
import { rankByScore } from '../../core/ranking';
import type { GameResult, PlayerId } from '../../core/types';
import { FALSE_JOKERS, TILE_COUNT, finishOf, finishingTile, isFalse, isOkey, isTile, okeyOf, type Face, type Tile } from './tiles';

/**
 * Okey for 2-4 players (everyone for themselves).
 *
 * 106 tiles: four colours of 1-13, two of each, plus two false jokers. An
 * indicator tile is turned up; the tile one above it in the same colour is the
 * okey (wild), and the false jokers stand in for that okey's face. The
 * starter gets 15 tiles, everyone else 14.
 *
 * On your turn you take the top of the centre stack or the tile the player
 * before you just threw, then throw one tile. You finish by throwing your
 * 15th tile while the other 14 split into runs (same colour, in a row) and
 * groups (same number, different colours), or into seven pairs.
 *
 * A finish is worth 2 points, 4 when it is seven pairs or the thrown tile is
 * an okey. Hands and the centre stack stay on the host.
 */

export const TURN_MS = 40_000;
export const HAND_END_MS = 12_000;
export const HAND = 14;
export const DEALS = [1, 2, 3] as const;
export const WIN = 2;
export const BIG_WIN = 4;

export type Phase = 'play' | 'handEnd' | 'over';
export type OkeyAction =
  | { t: 'draw'; from: 'deck' | 'discard' }
  | { t: 'throw'; tile: Tile }
  | { t: 'finish'; tile: Tile }
  | { t: 'next' };

export interface DealEnd {
  by: PlayerId | null;
  points: number;
  how: 'groups' | 'pairs' | 'okey' | 'empty';
  /** The winner's 14 tiles, shown to everyone. */
  tiles: Tile[];
}

export interface OkeyState {
  level: number;
  order: PlayerId[];
  gone: PlayerId[];
  deals: number;
  deal: number;
  phase: Phase;
  turn: PlayerId | null;
  /** Has the player on turn taken a tile already? */
  drawn: boolean;
  turnEnd: number;
  indicator: Tile;
  okey: Face;
  /** Host only. */
  hands: Record<PlayerId, Tile[]>;
  counts: Record<PlayerId, number>;
  /** Host only. */
  deck: Tile[];
  deckCount: number;
  /** Tiles each player threw, top last (the next player may take the top). */
  discards: Record<PlayerId, Tile[]>;
  last: { by: PlayerId; did: 'deck' | 'discard' | 'throw'; tile?: Tile } | null;
  end: DealEnd | null;
  scores: Record<PlayerId, number>;
  phaseEnd: number;
  ready: PlayerId[];
  seed: number;
  epoch: number;
  note: string | null;
}

export const active = (s: OkeyState) => s.order.filter((p) => !s.gone.includes(p));

function dealRng(s: OkeyState): Rng {
  return createRng((s.seed ^ Math.imul(s.deal + 1, 0x9e3779b1) ^ Math.imul(s.epoch + 1, 0x85ebca6b)) >>> 0);
}

function shuffled(rng: Rng): Tile[] {
  const a = Array.from({ length: TILE_COUNT }, (_, i) => i);
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function step(s: OkeyState, from: PlayerId, dir: 1 | -1): PlayerId {
  const live = active(s);
  const n = s.order.length;
  let i = s.order.indexOf(from);
  for (let k = 0; k < n; k++) {
    i = (i + dir + n) % n;
    if (live.includes(s.order[i])) return s.order[i];
  }
  return from;
}
const nextPlayer = (s: OkeyState, from: PlayerId) => step(s, from, 1);
/** Whose thrown tiles `id` may take. */
export const feeder = (s: OkeyState, id: PlayerId) => step(s, id, -1);

export function dealHands(s: OkeyState, d: number, now: number): OkeyState {
  const base = { ...s, deal: d };
  let deck = shuffled(dealRng(base));
  // The indicator is a numbered tile.
  const at = deck.findIndex((t) => !isFalse(t));
  const indicator = deck[at];
  deck = [...deck.slice(0, at), ...deck.slice(at + 1)];
  const live = active(base);
  const starter = live[d % live.length];
  const hands: Record<PlayerId, Tile[]> = {};
  for (const p of live) hands[p] = deck.splice(0, p === starter ? HAND + 1 : HAND);
  return {
    ...base,
    phase: 'play',
    turn: starter,
    drawn: true,
    turnEnd: now ? now + TURN_MS : 0,
    indicator,
    okey: okeyOf(indicator),
    hands,
    counts: Object.fromEntries(s.order.map((p) => [p, hands[p]?.length ?? 0])),
    deck,
    deckCount: deck.length,
    discards: Object.fromEntries(s.order.map((p) => [p, []])),
    last: null,
    end: null,
    phaseEnd: 0,
    ready: [],
  };
}

export function init(players: PlayerId[], _rng: Rng, level = 1, now = 0, seed = secretSeed()): OkeyState {
  const lvl = Math.max(0, Math.min(2, Math.round(level) || 0));
  const s: OkeyState = {
    level: lvl,
    order: players.slice(0, 4),
    gone: [],
    deals: DEALS[lvl],
    deal: 0,
    phase: 'play',
    turn: null,
    drawn: false,
    turnEnd: 0,
    indicator: 0,
    okey: okeyOf(0),
    hands: {},
    counts: {},
    deck: [],
    deckCount: 0,
    discards: {},
    last: null,
    end: null,
    scores: Object.fromEntries(players.map((p) => [p, 0])),
    phaseEnd: 0,
    ready: [],
    seed,
    epoch: 0,
    note: null,
  };
  return dealHands(s, 0, now);
}

function endDeal(s: OkeyState, end: DealEnd, now: number): OkeyState {
  const scores = { ...s.scores };
  if (end.by) scores[end.by] += end.points;
  const last = s.deal + 1 >= s.deals || active(s).length < 2;
  return { ...s, end, scores, turn: null, drawn: false, phase: last ? 'over' : 'handEnd', phaseEnd: last ? 0 : now + HAND_END_MS };
}

function draw(s: OkeyState, by: PlayerId, from: 'deck' | 'discard', now: number): OkeyState | null {
  if (from === 'discard') {
    const src = feeder(s, by);
    const pile = s.discards[src] ?? [];
    if (!pile.length || src === by) return null;
    const tile = pile[pile.length - 1];
    const hand = [...s.hands[by], tile];
    return {
      ...s,
      drawn: true,
      hands: { ...s.hands, [by]: hand },
      counts: { ...s.counts, [by]: hand.length },
      discards: { ...s.discards, [src]: pile.slice(0, -1) },
      last: { by, did: 'discard', tile },
    };
  }
  if (!s.deck.length) return endDeal(s, { by: null, points: 0, how: 'empty', tiles: [] }, now);
  const hand = [...s.hands[by], s.deck[0]];
  const deck = s.deck.slice(1);
  return { ...s, drawn: true, hands: { ...s.hands, [by]: hand }, counts: { ...s.counts, [by]: hand.length }, deck, deckCount: deck.length, last: { by, did: 'deck' } };
}

function throwTile(s: OkeyState, by: PlayerId, tile: Tile, now: number): OkeyState {
  const hand = s.hands[by].filter((t) => t !== tile);
  const t: OkeyState = {
    ...s,
    hands: { ...s.hands, [by]: hand },
    counts: { ...s.counts, [by]: hand.length },
    discards: { ...s.discards, [by]: [...(s.discards[by] ?? []), tile] },
    last: { by, did: 'throw', tile },
  };
  return { ...t, turn: nextPlayer(t, by), drawn: false, turnEnd: now ? now + TURN_MS : 0 };
}

function finish(s: OkeyState, by: PlayerId, tile: Tile, now: number): OkeyState | null {
  const rest = s.hands[by].filter((t) => t !== tile);
  const how = finishOf(rest, s.okey);
  if (!how) return null;
  const big = how === 'pairs' || isOkey(tile, s.okey);
  const t: OkeyState = { ...s, discards: { ...s.discards, [by]: [...(s.discards[by] ?? []), tile] }, last: { by, did: 'throw', tile } };
  return endDeal(t, { by, points: big ? BIG_WIN : WIN, how: how === 'pairs' ? 'pairs' : isOkey(tile, s.okey) ? 'okey' : 'groups', tiles: rest }, now);
}

export function act(s: OkeyState, by: PlayerId, a: OkeyAction, now = 0): OkeyState | null {
  if (!a || !active(s).includes(by)) return null;
  if (a.t === 'next') {
    if (s.phase !== 'handEnd' || s.ready.includes(by)) return null;
    const ready = [...s.ready, by];
    return active(s).every((p) => ready.includes(p)) ? dealHands({ ...s, ready: [] }, s.deal + 1, now) : { ...s, ready };
  }
  if (s.phase !== 'play' || s.turn !== by || !s.hands[by]) return null;
  if (a.t === 'draw') {
    if (s.drawn || (a.from !== 'deck' && a.from !== 'discard')) return null;
    return draw(s, by, a.from, now);
  }
  if (a.t === 'throw' || a.t === 'finish') {
    if (!s.drawn || !isTile(a.tile) || !s.hands[by].includes(a.tile)) return null;
    return a.t === 'throw' ? throwTile(s, by, a.tile, now) : finish(s, by, a.tile, now);
  }
  return null;
}

/** Tile thrown for a player whose time ran out: one that finishes, else a lone high tile. */
export function autoThrow(hand: Tile[], okey: Face): { tile: Tile; finish: boolean } {
  const win = finishingTile(hand, okey);
  if (win !== null) return { tile: win, finish: true };
  const plain = hand.filter((t) => !isOkey(t, okey) && !FALSE_JOKERS.includes(t));
  const near = (t: Tile) =>
    plain.filter((u) => u !== t && ((Math.floor(u / 26) === Math.floor(t / 26) && Math.abs((u % 13) - (t % 13)) <= 2) || u % 13 === t % 13)).length;
  const pick = plain.slice().sort((a, b) => near(a) - near(b) || (b % 13) - (a % 13))[0];
  return { tile: pick ?? hand[hand.length - 1], finish: false };
}

export function tick(s: OkeyState, now: number): OkeyState {
  if (s.phase === 'over') return s;
  if (s.phase === 'handEnd') {
    if (!s.phaseEnd) return { ...s, phaseEnd: now + HAND_END_MS };
    return now >= s.phaseEnd ? dealHands({ ...s, ready: [] }, s.deal + 1, now) : s;
  }
  if (!s.turn) return s;
  if (!s.turnEnd) return { ...s, turnEnd: now + TURN_MS };
  if (now < s.turnEnd || !s.hands[s.turn]) return s;
  const by = s.turn;
  let t: OkeyState = s;
  if (!t.drawn) {
    t = draw(t, by, 'deck', now)!;
    if (t.phase !== 'play') return t;
  }
  const pick = autoThrow(t.hands[by], t.okey);
  return (pick.finish && finish(t, by, pick.tile, now)) || throwTile(t, by, pick.tile, now);
}

export function drop(s: OkeyState, id: PlayerId, now: number): OkeyState {
  if (s.gone.includes(id) || !s.order.includes(id)) return s;
  const t: OkeyState = { ...s, gone: [...s.gone, id], ready: s.ready.filter((p) => p !== id) };
  if (t.phase === 'over') return t;
  if (active(t).length < 2) return { ...t, phase: 'over', phaseEnd: 0, turn: null };
  if (t.phase === 'play') {
    const hands = { ...t.hands };
    delete hands[id];
    const next: OkeyState = { ...t, hands, counts: { ...t.counts, [id]: 0 } };
    if (s.turn === id) return { ...next, turn: nextPlayer(next, id), drawn: false, turnEnd: now + TURN_MS };
    return next;
  }
  if (t.phase === 'handEnd' && active(t).every((p) => t.ready.includes(p))) return dealHands({ ...t, ready: [] }, t.deal + 1, now);
  return t;
}

export function result(s: OkeyState): GameResult | null {
  if (s.phase !== 'over') return null;
  return rankByScore(active(s), s.scores, s.gone);
}

export function publicView(s: OkeyState): OkeyState {
  return { ...s, hands: {}, deck: [], seed: 0 };
}

export function privateView(s: OkeyState, id: PlayerId): { hand: Tile[]; win: Tile | null } | null {
  if (s.phase !== 'play' || !s.hands[id]) return null;
  // Çaylak and Usta point out a finishing tile; Efsane leaves it to you.
  const win = s.level < 2 && s.turn === id && s.drawn ? finishingTile(s.hands[id], s.okey) : null;
  return { hand: s.hands[id], win };
}

/** A new host does not know the tiles: the current deal is dealt again (scores stay). */
export function restore(pub: OkeyState, seed = secretSeed()): OkeyState {
  const s: OkeyState = { ...pub, seed, epoch: pub.epoch + 1 };
  if (s.phase !== 'play') return s;
  return { ...dealHands(s, s.deal, 0), note: 'Bağlantı değişti, bu el yeniden dağıtıldı.' };
}
