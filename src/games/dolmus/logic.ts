import { rankByScore } from '../../core/ranking';
import { createRng, secretSeed, shuffle, type Rng } from '../../core/rng';
import type { GameResult, PlayerId } from '../../core/types';
import { napEnd, sleep, wake } from '../parti/asleep';

/**
 * Dolmuş: numbered passengers and four minibuses with five seats each.
 * Everybody secretly picks a passenger; they are revealed together and board
 * from the lowest number up, each behind the closest lower number. Whoever
 * brings the sixth passenger pays the fares of the five on board and their
 * passenger starts the empty bus. A passenger lower than every bus makes its
 * player choose a bus to pay for.
 */

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 8;
export const BUSES = 4;
export const SEATS = 5;
export const HAND = 10;
export const MAX_CARD = 104;
/** Money everyone starts with; fares are paid from it. */
export const PURSE = 60;
export const PICK_MS = 25_000;
/** Time to watch one passenger board; shorter in a full room, where many board every turn. */
export const stepMs = (players: number) => (players <= 4 ? 1_300 : players <= 6 ? 1_050 : 850);
export const CHOOSE_MS = 12_000;
export const SUMMARY_MS = 9_000;
/** Hands per level. */
export const HANDS = [1, 2, 3];

/** Fare of a passenger. */
export function fare(card: number): number {
  if (card === 55) return 7;
  if (card % 11 === 0) return 5;
  if (card % 10 === 0) return 3;
  if (card % 5 === 0) return 2;
  return 1;
}
export const busFare = (bus: number[]) => bus.reduce((n, c) => n + fare(c), 0);

/** Highest passenger number in play: at Efsane the deck holds exactly the dealt cards. */
export const topCard = (level: number, players: number) => (level === 2 ? players * HAND + BUSES : MAX_CARD);

export interface Boarding {
  p: PlayerId;
  card: number;
  bus: number;
  /** What the player paid, 0 when they just sat down. */
  paid: number;
}

export interface DolmusState {
  level: number;
  players: PlayerId[];
  gone: PlayerId[];
  /** Players who let the clock run out; nobody waits long for them. */
  asleep: PlayerId[];
  hands: number;
  /** 1-based. */
  hand: number;
  phase: 'pick' | 'board' | 'choose' | 'summary' | 'over';
  phaseEnd: number;
  buses: number[][];
  /** Null in the public copy. */
  cards: Record<PlayerId, number[]> | null;
  /** Null in the public copy. */
  picks: Record<PlayerId, number> | null;
  picked: PlayerId[];
  /** Cards left per player (public). */
  left: number;
  /** Revealed passengers still waiting to board, lowest first. */
  queue: { p: PlayerId; card: number }[];
  /** The passengers of this turn, for display. */
  turn: { p: PlayerId; card: number }[];
  last: Boarding | null;
  /** Counts boardings, so views can animate each one once. */
  step: number;
  money: Record<PlayerId, number>;
  /** Fares paid in this hand. */
  paid: Record<PlayerId, number>;
  ready: PlayerId[];
}

export type DolmusAction = { t: 'pick'; card: number } | { t: 'bus'; bus: number } | { t: 'ready' };

export const active = (s: DolmusState) => s.players.filter((p) => !s.gone.includes(p));

function deal(s: DolmusState, rng: Rng, now: number): DolmusState {
  const live = active(s);
  const top = topCard(s.level, s.players.length);
  const deck = shuffle(rng, Array.from({ length: top }, (_, i) => i + 1));
  const cards: Record<PlayerId, number[]> = {};
  live.forEach((p, i) => (cards[p] = deck.slice(i * HAND, (i + 1) * HAND).sort((a, b) => a - b)));
  const from = live.length * HAND;
  return {
    ...s,
    phase: 'pick',
    phaseEnd: now ? now + PICK_MS : 0,
    buses: deck
      .slice(from, from + BUSES)
      .sort((a, b) => a - b)
      .map((c) => [c]),
    cards,
    picks: {},
    picked: [],
    left: HAND,
    queue: [],
    turn: [],
    last: null,
    paid: Object.fromEntries(s.players.map((p) => [p, 0])),
    ready: [],
  };
}

export function init(players: PlayerId[], _rng: Rng, level = 1, now = 0): DolmusState {
  const lvl = HANDS[level] ? level : 1;
  const s: DolmusState = {
    level: lvl,
    players: players.slice(),
    gone: [],
    asleep: [],
    hands: HANDS[lvl],
    hand: 1,
    phase: 'pick',
    phaseEnd: 0,
    buses: [],
    cards: {},
    picks: {},
    picked: [],
    left: HAND,
    queue: [],
    turn: [],
    last: null,
    step: 0,
    money: Object.fromEntries(players.map((p) => [p, PURSE])),
    paid: {},
    ready: [],
  };
  return deal(s, createRng(secretSeed()), now);
}

/** The bus a passenger has to board, or -1 when it is lower than all of them. */
export function busFor(buses: number[][], card: number): number {
  let best = -1;
  buses.forEach((b, i) => {
    const end = b[b.length - 1];
    if (end < card && (best < 0 || end > buses[best][buses[best].length - 1])) best = i;
  });
  return best;
}

/** Card played for someone who ran out of time: the one that fits closest behind a bus with room. */
export function safest(buses: number[][], cards: number[]): number {
  const risk = (c: number) => {
    const b = busFor(buses, c);
    if (b < 0) return 500 + c;
    return (buses[b].length >= SEATS ? 1000 : 0) + c - buses[b][buses[b].length - 1];
  };
  return cards.reduce((a, b) => (risk(b) < risk(a) ? b : a));
}

export const cheapest = (buses: number[][]) => buses.reduce((a, b, i) => (busFare(b) < busFare(buses[a]) ? i : a), 0);

function reveal(s: DolmusState, now: number): DolmusState {
  const cards = { ...s.cards };
  const queue = active(s).map((p) => ({ p, card: s.picks?.[p] ?? safest(s.buses, cards[p]) }));
  for (const q of queue) cards[q.p] = cards[q.p].filter((c) => c !== q.card);
  queue.sort((a, b) => a.card - b.card);
  return { ...s, cards, picks: {}, picked: [], left: s.left - 1, queue, turn: queue, last: null, phase: 'board', phaseEnd: now + stepMs(s.players.length) };
}

function seat(s: DolmusState, bus: number, pay: boolean, now: number): DolmusState {
  const [{ p, card }, ...queue] = s.queue;
  const fine = pay ? busFare(s.buses[bus]) : 0;
  return {
    ...s,
    buses: s.buses.map((b, i) => (i !== bus ? b : pay ? [card] : [...b, card])),
    queue,
    last: { p, card, bus, paid: fine },
    step: s.step + 1,
    money: { ...s.money, [p]: s.money[p] - fine },
    paid: { ...s.paid, [p]: s.paid[p] + fine },
    phase: 'board',
    phaseEnd: now + stepMs(s.players.length) + (fine ? 700 : 0),
  };
}

/** Boards the next passenger, or moves on when all are seated. */
function step(s: DolmusState, now: number): DolmusState {
  const next = s.queue[0];
  if (next) {
    const bus = busFor(s.buses, next.card);
    if (bus < 0) return { ...s, phase: 'choose', phaseEnd: now + CHOOSE_MS };
    return seat(s, bus, s.buses[bus].length >= SEATS, now);
  }
  if (s.left > 0) return { ...s, phase: 'pick', phaseEnd: napEnd(now + PICK_MS, now, active(s), s.asleep), turn: [], last: null };
  return { ...s, phase: 'summary', phaseEnd: now + SUMMARY_MS, ready: [] };
}

function nextHand(s: DolmusState, now: number): DolmusState {
  if (s.hand >= s.hands) return { ...s, phase: 'over', phaseEnd: 0 };
  return deal({ ...s, hand: s.hand + 1 }, createRng(secretSeed()), now);
}

function advance(s: DolmusState, now: number): DolmusState {
  const live = active(s);
  if (s.phase === 'pick' && s.cards && live.every((p) => s.picked.includes(p))) return reveal(s, now);
  if (s.phase === 'summary' && live.every((p) => s.ready.includes(p))) return nextHand(s, now);
  if (s.phase === 'pick') return { ...s, phaseEnd: napEnd(s.phaseEnd, now, live.filter((p) => !s.picked.includes(p)), s.asleep) };
  return s;
}

export function act(s: DolmusState, by: PlayerId, a: DolmusAction, now = 0): DolmusState | null {
  if (!a || !active(s).includes(by)) return null;
  if (a.t === 'pick') {
    if (s.phase !== 'pick' || !s.cards?.[by]?.includes(a.card)) return null;
    const picked = s.picked.includes(by) ? s.picked : [...s.picked, by];
    return advance({ ...s, picks: { ...s.picks, [by]: a.card }, picked, asleep: wake(s.asleep, by) }, now);
  }
  if (a.t === 'bus') {
    if (s.phase !== 'choose' || s.queue[0]?.p !== by || !Number.isInteger(a.bus) || !s.buses[a.bus]) return null;
    return seat({ ...s, asleep: wake(s.asleep, by) }, a.bus, true, now);
  }
  if (a.t === 'ready') {
    if (s.phase !== 'summary' || s.ready.includes(by)) return null;
    return advance({ ...s, ready: [...s.ready, by] }, now);
  }
  return null;
}

export function tick(s: DolmusState, now: number): DolmusState {
  if (s.phase === 'over') return s;
  if (!s.phaseEnd) return { ...s, phaseEnd: now + (s.phase === 'pick' ? PICK_MS : s.phase === 'choose' ? CHOOSE_MS : stepMs(s.players.length)) };
  if (now < s.phaseEnd) return s;
  if (s.phase === 'pick') return reveal({ ...s, asleep: sleep(s.asleep, active(s).filter((p) => !s.picked.includes(p))) }, now);
  if (s.phase === 'choose') return seat(s, cheapest(s.buses), true, now);
  if (s.phase === 'summary') return nextHand(s, now);
  return step(s, now);
}

export function drop(s: DolmusState, id: PlayerId, now: number): DolmusState {
  if (s.gone.includes(id) || !s.players.includes(id)) return s;
  const not = (p: PlayerId) => p !== id;
  const waited = s.phase === 'choose' && s.queue[0]?.p === id;
  const t: DolmusState = { ...s, gone: [...s.gone, id], picked: s.picked.filter(not), ready: s.ready.filter(not), queue: s.queue.filter((q) => q.p !== id) };
  if (t.phase === 'over') return t;
  if (active(t).length < 2) return { ...t, phase: 'over', phaseEnd: 0 };
  if (waited) return { ...t, phase: 'board', phaseEnd: now + stepMs(s.players.length) };
  return advance(t, now);
}

export function result(s: DolmusState): GameResult | null {
  if (s.phase !== 'over') return null;
  const live = active(s);
  const best = Math.max(...live.map((p) => s.money[p]));
  return rankByScore(live, s.money, s.gone, `Cebinde en çok para kalan ${best} ₺ ile kazandı.`);
}

export const publicView = (s: DolmusState): DolmusState => ({ ...s, cards: null, picks: null });

export interface DolmusSecret {
  cards: number[];
  pick: number | null;
}
export const privateView = (s: DolmusState, id: PlayerId): DolmusSecret | null => (s.cards?.[id] ? { cards: s.cards[id], pick: s.picks?.[id] ?? null } : null);

/** The hands left with the old host: this hand is dealt again and its fares are given back. */
export function restore(pub: DolmusState): DolmusState {
  if (pub.cards) return pub;
  if (pub.phase === 'over' || pub.phase === 'summary') return { ...pub, cards: {}, picks: {} };
  const money = Object.fromEntries(pub.players.map((p) => [p, pub.money[p] + (pub.paid[p] ?? 0)]));
  return deal({ ...pub, money }, createRng(secretSeed()), 0);
}
