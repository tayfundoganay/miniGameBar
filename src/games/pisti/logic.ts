import { createRng, secretSeed, type Rng } from '../../core/rng';
import { rankByScore } from '../../core/ranking';
import type { GameResult, PlayerId } from '../../core/types';
import { cardOf, isCard, rankOf, shuffledDeck, sortHand, type Card } from '../kartlar/cards';

/**
 * Pişti for 2-4 players (everyone for themselves).
 *
 * Four cards go to the table (three face down, the top one open) and four to
 * every player. In turn you play one card on the pile. Same rank as the top
 * card, or any Vale (J), takes the whole pile. Taking a single card with the
 * same rank is a "pişti" (10 points, 20 with a J on a J). When hands are
 * empty everyone gets four more; when the deck is done the last taker gets
 * the rest of the table.
 *
 * Points: every A and J 1, 2♣ 2, 10♦ 3, most cards 3, pişti 10 / 20.
 * Hands, the deck and the table under the top card are host-only.
 */

export const TURN_MS = 25_000;
export const HAND_END_MS = 9_000;
export const HAND = 4;
export const DEALS = [1, 2, 3] as const;
export const MOST_CARDS = 3;
export const PISTI = 10;
export const JACK_PISTI = 20;

export type Phase = 'play' | 'handEnd' | 'over';
export type PistiAction = { t: 'play'; card: Card } | { t: 'next' };

export interface DealTally {
  cards: Record<PlayerId, number>;
  points: Record<PlayerId, number>;
  pistis: Record<PlayerId, number>;
}

export interface PistiState {
  level: number;
  order: PlayerId[];
  gone: PlayerId[];
  deals: number;
  deal: number;
  phase: Phase;
  turn: PlayerId | null;
  turnEnd: number;
  /** Host only. */
  hands: Record<PlayerId, Card[]>;
  counts: Record<PlayerId, number>;
  /** Host only. */
  deck: Card[];
  deckCount: number;
  /** Host only: the pile on the table, top last. */
  table: Card[];
  tableCount: number;
  /** Open top card of the pile, null when the table is empty. */
  top: Card | null;
  /** Cards and points taken in this deal. */
  tally: DealTally;
  lastTaker: PlayerId | null;
  last: { by: PlayerId; card: Card; took: number; pisti: number } | null;
  scores: Record<PlayerId, number>;
  history: DealTally[];
  phaseEnd: number;
  ready: PlayerId[];
  seed: number;
  epoch: number;
  note: string | null;
}

export const active = (s: PistiState) => s.order.filter((p) => !s.gone.includes(p));

/** Points a captured card is worth on its own. */
export function cardValue(c: Card): number {
  if (c === cardOf(3, 2)) return 2; // sinek ikili
  if (c === cardOf(2, 10)) return 3; // karo onlu
  const r = rankOf(c);
  return r === 14 || r === 11 ? 1 : 0;
}

function dealRng(s: PistiState): Rng {
  return createRng((s.seed ^ Math.imul(s.deal + 1, 0x9e3779b1) ^ Math.imul(s.epoch + 1, 0x85ebca6b)) >>> 0);
}

function nextPlayer(s: PistiState, from: PlayerId): PlayerId {
  const live = active(s);
  const n = s.order.length;
  let i = s.order.indexOf(from);
  for (let k = 0; k < n; k++) {
    i = (i + 1) % n;
    if (live.includes(s.order[i])) return s.order[i];
  }
  return from;
}

const emptyTally = (ids: PlayerId[]): DealTally => ({
  cards: Object.fromEntries(ids.map((p) => [p, 0])),
  points: Object.fromEntries(ids.map((p) => [p, 0])),
  pistis: Object.fromEntries(ids.map((p) => [p, 0])),
});

function giveHands(s: PistiState): PistiState {
  const deck = s.deck.slice();
  const hands: Record<PlayerId, Card[]> = {};
  for (const p of active(s)) hands[p] = sortHand(deck.splice(0, HAND));
  return { ...s, hands, deck, deckCount: deck.length, counts: Object.fromEntries(s.order.map((p) => [p, hands[p]?.length ?? 0])) };
}

export function dealHands(s: PistiState, d: number, now: number): PistiState {
  const base = { ...s, deal: d };
  let deck = shuffledDeck(dealRng(base));
  // The open card on the table should not be a J.
  while (rankOf(deck[3]) === 11) deck = [...deck.slice(4), ...deck.slice(0, 4)];
  const table = deck.slice(0, 4);
  deck = deck.slice(4);
  const dealer = s.order[d % s.order.length];
  const t = giveHands({
    ...base,
    phase: 'play',
    deck,
    table,
    tableCount: table.length,
    top: table[table.length - 1],
    tally: emptyTally(s.order),
    lastTaker: null,
    last: null,
    phaseEnd: 0,
    ready: [],
  });
  const first = nextPlayer(t, dealer);
  return { ...t, turn: first, turnEnd: now ? now + TURN_MS : 0 };
}

export function init(players: PlayerId[], _rng: Rng, level = 1, now = 0, seed = secretSeed()): PistiState {
  const lvl = Math.max(0, Math.min(2, Math.round(level) || 0));
  const s: PistiState = {
    level: lvl,
    order: players.slice(0, 4),
    gone: [],
    deals: DEALS[lvl],
    deal: 0,
    phase: 'play',
    turn: null,
    turnEnd: 0,
    hands: {},
    counts: {},
    deck: [],
    deckCount: 0,
    table: [],
    tableCount: 0,
    top: null,
    tally: emptyTally(players),
    lastTaker: null,
    last: null,
    scores: Object.fromEntries(players.map((p) => [p, 0])),
    history: [],
    phaseEnd: 0,
    ready: [],
    seed,
    epoch: 0,
    note: null,
  };
  return dealHands(s, 0, now);
}

/** Does playing `card` on `table` take it? */
export const takes = (table: Card[], card: Card) => table.length > 0 && (rankOf(card) === 11 || rankOf(card) === rankOf(table[table.length - 1]));

function endDeal(s: PistiState, now: number): PistiState {
  const tally = { cards: { ...s.tally.cards }, points: { ...s.tally.points }, pistis: { ...s.tally.pistis } };
  // The last taker sweeps what is left.
  if (s.lastTaker && s.table.length) {
    tally.cards[s.lastTaker] += s.table.length;
    tally.points[s.lastTaker] += s.table.reduce((a, c) => a + cardValue(c), 0);
  }
  const live = active(s);
  const most = Math.max(...live.map((p) => tally.cards[p] ?? 0));
  const leaders = live.filter((p) => tally.cards[p] === most);
  if (leaders.length === 1) tally.points[leaders[0]] += MOST_CARDS;
  const scores = { ...s.scores };
  for (const p of live) scores[p] += tally.points[p];
  const last = s.deal + 1 >= s.deals || live.length < 2;
  return {
    ...s,
    tally,
    scores,
    history: [...s.history, tally],
    table: [],
    tableCount: 0,
    top: null,
    turn: null,
    phase: last ? 'over' : 'handEnd',
    phaseEnd: last ? 0 : now + HAND_END_MS,
  };
}

function play(s: PistiState, by: PlayerId, card: Card, now: number): PistiState {
  const hand = s.hands[by].filter((c) => c !== card);
  let t: PistiState = { ...s, hands: { ...s.hands, [by]: hand }, counts: { ...s.counts, [by]: hand.length } };
  if (takes(s.table, card)) {
    const pile = [...s.table, card];
    const single = s.table.length === 1 && rankOf(s.table[0]) === rankOf(card);
    const bonus = single ? (rankOf(card) === 11 ? JACK_PISTI : PISTI) : 0;
    const tally = {
      cards: { ...t.tally.cards, [by]: (t.tally.cards[by] ?? 0) + pile.length },
      points: { ...t.tally.points, [by]: (t.tally.points[by] ?? 0) + pile.reduce((a, c) => a + cardValue(c), 0) + bonus },
      pistis: { ...t.tally.pistis, [by]: (t.tally.pistis[by] ?? 0) + (bonus ? 1 : 0) },
    };
    t = { ...t, tally, table: [], tableCount: 0, top: null, lastTaker: by, last: { by, card, took: pile.length, pisti: bonus } };
  } else {
    const table = [...s.table, card];
    t = { ...t, table, tableCount: table.length, top: card, last: { by, card, took: 0, pisti: 0 } };
  }
  // Everyone out of cards: deal again, or end the deal when the deck is done.
  if (active(t).every((p) => (t.hands[p]?.length ?? 0) === 0)) {
    if (t.deck.length >= HAND * active(t).length) t = giveHands(t);
    else return endDeal(t, now);
  }
  return { ...t, turn: nextPlayer(t, by), turnEnd: now ? now + TURN_MS : 0 };
}

export function act(s: PistiState, by: PlayerId, a: PistiAction, now = 0): PistiState | null {
  if (!a || !active(s).includes(by)) return null;
  if (a.t === 'next') {
    if (s.phase !== 'handEnd' || s.ready.includes(by)) return null;
    const ready = [...s.ready, by];
    return active(s).every((p) => ready.includes(p)) ? dealHands({ ...s, ready: [] }, s.deal + 1, now) : { ...s, ready };
  }
  if (a.t === 'play') {
    if (s.phase !== 'play' || s.turn !== by || !isCard(a.card) || !s.hands[by]?.includes(a.card)) return null;
    return play(s, by, a.card, now);
  }
  return null;
}

/** Card played for a player whose time ran out: one that takes, otherwise the least valuable. */
export function autoCard(s: PistiState, id: PlayerId): Card {
  const hand = s.hands[id];
  const take = hand.find((c) => takes(s.table, c) && rankOf(c) !== 11) ?? hand.find((c) => takes(s.table, c) && s.table.length > 1);
  if (take !== undefined) return take;
  return hand.filter((c) => rankOf(c) !== 11).sort((a, b) => cardValue(a) - cardValue(b) || rankOf(a) - rankOf(b))[0] ?? hand[0];
}

export function tick(s: PistiState, now: number): PistiState {
  if (s.phase === 'over') return s;
  if (s.phase === 'handEnd') {
    if (!s.phaseEnd) return { ...s, phaseEnd: now + HAND_END_MS };
    return now >= s.phaseEnd ? dealHands({ ...s, ready: [] }, s.deal + 1, now) : s;
  }
  if (!s.turn) return s;
  if (!s.turnEnd) return { ...s, turnEnd: now + TURN_MS };
  if (now < s.turnEnd || !s.hands[s.turn]?.length) return s;
  return play(s, s.turn, autoCard(s, s.turn), now);
}

export function drop(s: PistiState, id: PlayerId, now: number): PistiState {
  if (s.gone.includes(id) || !s.order.includes(id)) return s;
  const t: PistiState = { ...s, gone: [...s.gone, id], ready: s.ready.filter((p) => p !== id) };
  if (t.phase === 'over') return t;
  if (active(t).length < 2) return { ...t, phase: 'over', phaseEnd: 0, turn: null };
  if (t.phase === 'play') {
    // Their cards go back under the deck; the deal goes on without them.
    const hands = { ...t.hands };
    const back = hands[id] ?? [];
    delete hands[id];
    const next: PistiState = { ...t, hands, deck: [...t.deck, ...back], deckCount: t.deck.length + back.length, counts: { ...t.counts, [id]: 0 } };
    if (s.turn === id) {
      if (active(next).every((p) => (next.hands[p]?.length ?? 0) === 0)) return endDeal(next, now);
      return { ...next, turn: nextPlayer(next, id), turnEnd: now + TURN_MS };
    }
    return next;
  }
  if (t.phase === 'handEnd' && active(t).every((p) => t.ready.includes(p))) return dealHands({ ...t, ready: [] }, t.deal + 1, now);
  return t;
}

export function result(s: PistiState): GameResult | null {
  if (s.phase !== 'over') return null;
  return rankByScore(active(s), s.scores, s.gone);
}

export function publicView(s: PistiState): PistiState {
  return { ...s, hands: {}, deck: [], table: [], seed: 0 };
}

export function privateView(s: PistiState, id: PlayerId): { hand: Card[] } | null {
  if (s.phase !== 'play' || !s.hands[id]) return null;
  return { hand: sortHand(s.hands[id]) };
}

/** A new host does not know the cards: the current deal is dealt again (scores stay). */
export function restore(pub: PistiState, seed = secretSeed()): PistiState {
  const s: PistiState = { ...pub, seed, epoch: pub.epoch + 1 };
  if (s.phase !== 'play') return s;
  return { ...dealHands(s, s.deal, 0), note: 'Bağlantı değişti, bu el yeniden dağıtıldı.' };
}
