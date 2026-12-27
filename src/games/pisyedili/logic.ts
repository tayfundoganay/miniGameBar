import { createRng, secretSeed, shuffle, type Rng } from '../../core/rng';
import type { GameResult, PlayerId } from '../../core/types';
import { isCard, rankOf, shuffledDeck, sortHand, suitOf, type Card, type Suit } from '../kartlar/cards';

/**
 * Pis Yedili for 3-5 players: get rid of your cards first.
 *
 * Play a card of the same suit or rank as the top card. Specials:
 * - 7: the next player draws 3, unless they answer with a 7 (it stacks).
 * - 8: the next player is skipped.
 * - 10: the direction turns.
 * - J (Vale): wild, play it on anything and name the suit.
 * No playable card: draw one; then play it (or any playable card) or pass.
 *
 * When someone empties their hand the deal ends and everyone else scores
 * penalty points for the cards left (J 20, A 11, K/Q 10, the rest face value).
 * Fewest penalty points after the deals wins.
 *
 * Hands and the draw pile are host-only; each player gets their own hand
 * through `privateView`. The shuffling seed is secret too.
 */

export const TURN_MS = 30_000;
export const HAND_END_MS = 9_000;
export const HAND_SIZE = 7;
/** Deals per level. */
export const DEALS = [1, 2, 3] as const;
export const SEVEN_DRAW = 3;

export type Phase = 'play' | 'handEnd' | 'over';

export type PisAction = { t: 'play'; card: Card; suit?: Suit } | { t: 'draw' } | { t: 'pass' } | { t: 'next' };

export interface DealResult {
  winner: PlayerId | null;
  /** Penalty points of this deal. */
  points: Record<PlayerId, number>;
  /** Cards each player was left with (shown at the end of the deal). */
  left: Record<PlayerId, Card[]>;
}

export interface LastPlay {
  by: PlayerId;
  card: Card | null;
  /** What happened, e.g. "3 kart çekti". */
  text: string;
}

export interface PisState {
  level: number;
  order: PlayerId[];
  gone: PlayerId[];
  deals: number;
  deal: number;
  phase: Phase;
  turn: PlayerId | null;
  turnAt: number;
  turnEnd: number;
  /** 1 clockwise, -1 after a 10. */
  dir: 1 | -1;
  /** Host only. */
  hands: Record<PlayerId, Card[]>;
  counts: Record<PlayerId, number>;
  /** Host only. */
  pile: Card[];
  pileCount: number;
  /** Played cards, top last. Host only except the top card (`top`). */
  discard: Card[];
  top: Card;
  /** Suit to follow (a J names it). */
  suit: Suit;
  /** Cards the current player must draw because of stacked 7s. */
  pending: number;
  /** The current player already drew a card this turn. */
  drew: boolean;
  last: LastPlay | null;
  penalty: Record<PlayerId, number>;
  history: DealResult[];
  phaseEnd: number;
  ready: PlayerId[];
  seed: number;
  epoch: number;
  note: string | null;
}

export const active = (s: PisState) => s.order.filter((p) => !s.gone.includes(p));

export function cardPoints(c: Card): number {
  const r = rankOf(c);
  if (r === 11) return 20;
  if (r === 14) return 11;
  if (r >= 12) return 10;
  return r;
}

const isSpecial = (c: Card) => [7, 8, 10, 11].includes(rankOf(c));

function dealRng(s: PisState, salt: number): Rng {
  return createRng((s.seed ^ Math.imul(s.deal + 1, 0x9e3779b1) ^ Math.imul(s.epoch + 1, 0x85ebca6b) ^ salt) >>> 0);
}

/** Next seated player in the current direction, `steps` times. */
function nextPlayer(s: PisState, from: PlayerId, steps = 1, dir = s.dir): PlayerId {
  const live = new Set(active(s));
  const n = s.order.length;
  let i = s.order.indexOf(from);
  let id = from;
  for (let k = 0; k < steps; k++) {
    for (let j = 0; j < n; j++) {
      i = (i + dir + n) % n;
      if (live.has(s.order[i])) break;
    }
    id = s.order[i];
  }
  return id;
}

function startTurn(s: PisState, turn: PlayerId, now: number): PisState {
  return { ...s, turn, turnAt: now, turnEnd: now ? now + TURN_MS : 0, drew: false };
}

export function dealHands(s: PisState, d: number, now: number): PisState {
  const base = { ...s, deal: d };
  const deck = shuffledDeck(dealRng(base, 1));
  const players = active(s);
  const hands: Record<PlayerId, Card[]> = {};
  players.forEach((p, i) => (hands[p] = sortHand(deck.slice(i * HAND_SIZE, (i + 1) * HAND_SIZE))));
  let pile = deck.slice(players.length * HAND_SIZE);
  // The first card is a plain one.
  const at = pile.findIndex((c) => !isSpecial(c));
  const top = pile[at];
  pile = [...pile.slice(0, at), ...pile.slice(at + 1)];
  const dealer = s.order[d % s.order.length];
  const t: PisState = {
    ...base,
    phase: 'play',
    dir: 1,
    hands,
    counts: Object.fromEntries(s.order.map((p) => [p, hands[p]?.length ?? 0])),
    pile,
    pileCount: pile.length,
    discard: [top],
    top,
    suit: suitOf(top),
    pending: 0,
    drew: false,
    last: null,
    phaseEnd: 0,
    ready: [],
  };
  return startTurn(t, nextPlayer(t, dealer), now);
}

export function init(players: PlayerId[], _rng: Rng, level = 1, now = 0, seed = secretSeed()): PisState {
  const lvl = Math.max(0, Math.min(2, Math.round(level) || 0));
  const s: PisState = {
    level: lvl,
    order: players.slice(),
    gone: [],
    deals: DEALS[lvl],
    deal: 0,
    phase: 'play',
    turn: null,
    turnAt: 0,
    turnEnd: 0,
    dir: 1,
    hands: {},
    counts: {},
    pile: [],
    pileCount: 0,
    discard: [],
    top: 0,
    suit: 0,
    pending: 0,
    drew: false,
    last: null,
    penalty: Object.fromEntries(players.map((p) => [p, 0])),
    history: [],
    phaseEnd: 0,
    ready: [],
    seed,
    epoch: 0,
    note: null,
  };
  return dealHands(s, 0, now);
}

/** Cards from `hand` that may go on the table now. */
export function playable(hand: Card[], s: Pick<PisState, 'top' | 'suit' | 'pending'>): Card[] {
  if (s.pending > 0) return hand.filter((c) => rankOf(c) === 7);
  return hand.filter((c) => rankOf(c) === 11 || suitOf(c) === s.suit || rankOf(c) === rankOf(s.top));
}

/** Draws `n` cards for `id`, reshuffling the discard pile when the draw pile runs out. */
function draw(s: PisState, id: PlayerId, n: number): { s: PisState; got: Card[] } {
  let pile = s.pile.slice();
  let discard = s.discard.slice();
  const got: Card[] = [];
  for (let i = 0; i < n; i++) {
    if (!pile.length && discard.length > 1) {
      pile = shuffle(dealRng(s, 100 + discard.length + i), discard.slice(0, -1));
      discard = discard.slice(-1);
    }
    const c = pile.pop();
    if (c === undefined) break;
    got.push(c);
  }
  const hand = sortHand([...(s.hands[id] ?? []), ...got]);
  return {
    s: { ...s, pile, discard, pileCount: pile.length, hands: { ...s.hands, [id]: hand }, counts: { ...s.counts, [id]: hand.length } },
    got,
  };
}

function endDeal(s: PisState, winner: PlayerId | null, now: number): PisState {
  const points: Record<PlayerId, number> = {};
  const left: Record<PlayerId, Card[]> = {};
  for (const p of s.order) {
    left[p] = s.hands[p] ?? [];
    points[p] = s.gone.includes(p) ? 0 : left[p].reduce((n, c) => n + cardPoints(c), 0);
  }
  const penalty = Object.fromEntries(s.order.map((p) => [p, s.penalty[p] + points[p]]));
  return {
    ...s,
    penalty,
    history: [...s.history, { winner, points, left }],
    phase: 'handEnd',
    turn: null,
    turnEnd: 0,
    phaseEnd: now + HAND_END_MS,
    ready: [],
  };
}

function nextDeal(s: PisState, now: number): PisState {
  if (s.deal + 1 >= s.deals || active(s).length < 2) return { ...s, phase: 'over', phaseEnd: 0, ready: [] };
  return { ...dealHands(s, s.deal + 1, now), note: null };
}

const NAMES: Record<number, string> = { 7: 'Yedi', 8: 'Sekiz', 10: 'On', 11: 'Vale' };

export function act(s: PisState, id: PlayerId, a: PisAction, now = 0): PisState | null {
  if (!a || typeof a !== 'object' || !s.order.includes(id) || s.gone.includes(id) || s.phase === 'over') return null;
  if (a.t === 'next') {
    if (s.phase !== 'handEnd' || s.ready.includes(id)) return null;
    const ready = [...s.ready, id];
    const t = { ...s, ready };
    return active(s).every((p) => ready.includes(p)) ? nextDeal(t, now) : t;
  }
  if (s.phase !== 'play' || s.turn !== id) return null;
  const hand = s.hands[id] ?? [];

  if (a.t === 'draw') {
    if (s.drew) return null;
    if (s.pending > 0) {
      const { s: t, got } = draw(s, id, s.pending);
      return startTurn({ ...t, pending: 0, last: { by: id, card: null, text: `${got.length} kart çekti` } }, nextPlayer(t, id), now);
    }
    const { s: t, got } = draw(s, id, 1);
    // Nothing left to draw anywhere: the turn passes.
    if (!got.length) return startTurn({ ...t, last: { by: id, card: null, text: 'çekecek kart kalmadı, pas' } }, nextPlayer(t, id), now);
    return { ...t, drew: true, last: { by: id, card: null, text: '1 kart çekti' } };
  }

  if (a.t === 'pass') {
    if (!s.drew) return null;
    return startTurn({ ...s, last: { by: id, card: null, text: 'pas geçti' } }, nextPlayer(s, id), now);
  }

  if (a.t === 'play') {
    if (!isCard(a.card) || !hand.includes(a.card) || !playable(hand, s).includes(a.card)) return null;
    const rank = rankOf(a.card);
    let suit = suitOf(a.card);
    if (rank === 11) {
      if (a.suit === undefined || ![0, 1, 2, 3].includes(a.suit)) return null;
      suit = a.suit;
    }
    const rest = hand.filter((c) => c !== a.card);
    let t: PisState = {
      ...s,
      hands: { ...s.hands, [id]: rest },
      counts: { ...s.counts, [id]: rest.length },
      discard: [...s.discard, a.card],
      top: a.card,
      suit,
      note: null,
    };
    let text = NAMES[rank] ? `${NAMES[rank]} attı` : 'attı';
    if (rest.length === 0) return endDeal({ ...t, last: { by: id, card: a.card, text: 'son kartını attı!' } }, id, now);
    let steps = 1;
    if (rank === 7) {
      t = { ...t, pending: s.pending + SEVEN_DRAW };
      text = `Yedi attı: sıradaki ${t.pending} kart çeker`;
    } else if (rank === 8) {
      steps = 2;
      text = 'Sekiz attı: sıradaki atlandı';
    } else if (rank === 10 && active(s).length > 2) {
      t = { ...t, dir: s.dir === 1 ? -1 : 1 };
      text = 'On attı: yön değişti';
    } else if (rank === 11) text = `Vale attı ve rengi seçti`;
    return startTurn({ ...t, last: { by: id, card: a.card, text } }, nextPlayer(t, id, steps), now);
  }
  return null;
}

/** Simple move for a player who ran out of time or left. */
export function autoAction(s: PisState, id: PlayerId): PisAction {
  const hand = s.hands[id] ?? [];
  const ok = playable(hand, s);
  if (ok.length) {
    const plain = ok.filter((c) => rankOf(c) !== 11);
    const card = (plain.length ? plain : ok).slice().sort((a, b) => cardPoints(b) - cardPoints(a))[0];
    if (rankOf(card) !== 11) return { t: 'play', card };
    const count = [0, 1, 2, 3].map((x) => hand.filter((c) => c !== card && suitOf(c) === x).length);
    return { t: 'play', card, suit: count.indexOf(Math.max(...count)) as Suit };
  }
  return s.drew ? { t: 'pass' } : { t: 'draw' };
}

export function tick(s: PisState, now: number): PisState {
  if (s.phase === 'over') return s;
  if (s.phase === 'handEnd') return now >= s.phaseEnd ? nextDeal(s, now) : s;
  const id = s.turn;
  if (!id) return s;
  if (!s.turnEnd) return startTurn(s, id, now);
  if (now >= s.turnEnd) {
    // Out of time: one automatic move, and a second one after a draw.
    let t = act(s, id, autoAction(s, id), now) ?? s;
    if (t.turn === id && t.drew) t = act(t, id, autoAction(t, id), now) ?? t;
    return t;
  }
  return s;
}

/** A player who left: their cards go under the pile and they are skipped. */
export function drop(s: PisState, id: PlayerId, now: number): PisState {
  if (s.gone.includes(id) || !s.order.includes(id)) return s;
  const hand = s.hands[id] ?? [];
  let t: PisState = {
    ...s,
    gone: [...s.gone, id],
    ready: s.ready.filter((p) => p !== id),
    pile: [...hand, ...s.pile],
    pileCount: s.pile.length + hand.length,
    hands: { ...s.hands, [id]: [] },
    counts: { ...s.counts, [id]: 0 },
  };
  if (t.phase === 'over') return t;
  if (active(t).length < 2) return { ...t, phase: 'over', turn: null, turnEnd: 0 };
  if (t.phase === 'handEnd') return active(t).every((p) => t.ready.includes(p)) ? nextDeal(t, now) : t;
  if (t.turn === id) t = startTurn(t, nextPlayer(s, id), now);
  return t;
}

/**
 * Penalties turned into a score (higher is better) for the leaderboard: every
 * deal starts at 100 and the penalty comes off, so losing by a few points pays
 * more than losing by a full hand.
 */
export const DEAL_SCORE = 100;
export function cardScore(penalty: number, deals: number): number {
  return Math.max(0, DEAL_SCORE * deals - penalty);
}

export function standings(s: PisState): PlayerId[][] {
  const stayed = active(s).sort((a, b) => s.penalty[a] - s.penalty[b]);
  const groups: PlayerId[][] = [];
  for (const id of stayed) {
    const last = groups[groups.length - 1];
    if (last && s.penalty[last[0]] === s.penalty[id]) last.push(id);
    else groups.push([id]);
  }
  return groups;
}

export function result(s: PisState): GameResult | null {
  if (s.phase !== 'over') return null;
  const ranking = standings(s);
  if (s.gone.length) ranking.push(s.gone.slice());
  const top = ranking[0]?.[0];
  const summary = top === undefined ? undefined : `En az ceza: ${s.penalty[top]} puan.`;
  return { ranking, scores: Object.fromEntries(active(s).map((p) => [p, cardScore(s.penalty[p], s.deals)])), summary };
}

// ---------- Hidden info ----------

export function publicView(s: PisState): PisState {
  return {
    ...s,
    hands: {},
    counts: Object.fromEntries(s.order.map((p) => [p, s.hands[p]?.length ?? s.counts[p] ?? 0])),
    pile: [],
    discard: [],
    seed: 0,
  };
}

export interface PisSecret {
  hand: Card[];
}

export function privateView(s: PisState, id: PlayerId): PisSecret | null {
  if (s.phase !== 'play' || s.gone.includes(id) || !s.hands[id]) return null;
  return { hand: sortHand(s.hands[id]) };
}

/** A new host does not know the hands: the current deal is dealt again (penalties stay). */
export function restore(pub: PisState, seed = secretSeed()): PisState {
  const s: PisState = { ...pub, seed, epoch: pub.epoch + 1 };
  if (s.phase !== 'play') return s;
  return { ...dealHands(s, s.deal, 0), note: 'Bağlantı değişti, bu el yeniden dağıtıldı.' };
}
