import { createRng, secretSeed, type Rng } from '../../core/rng';
import type { GameResult, PlayerId } from '../../core/types';
import { rankOf, shuffledDeck, type Card } from '../kartlar/cards';

/**
 * Yirmi Bir (blackjack): every player plays their own hand against the
 * dealer, all at the same time, with chips.
 *
 * A round: everyone bets, gets two open cards, the dealer gets one open and
 * one closed card. Players draw (kart çek), stop (dur) or double (iki kat)
 * at their own pace. Then the dealer opens and draws to 17. Closer to 21
 * than the dealer without going over wins the bet; a natural 21 (blackjack)
 * pays 3:2. Most chips after the last round wins.
 *
 * The shoe and the dealer's closed card are host-only. Player hands are
 * open cards, as at a real table.
 */

export const START_CHIPS = 100;
export const MIN_BET = 10;
export const BET_CHOICES = [10, 20, 50, 100] as const;
export const BET_MS = 20_000;
export const PLAY_MS = 25_000;
export const REVEAL_MS = 7_000;
/** Shuffle a new shoe when fewer cards than this are left. */
export const RESHUFFLE_AT = 20;

/** Per level: decks in the shoe, rounds, dealer hits soft 17, hints shown. */
export const LEVELS = [
  { decks: 1, rounds: 6, hitSoft17: false, hints: true },
  { decks: 2, rounds: 8, hitSoft17: false, hints: false },
  { decks: 4, rounds: 10, hitSoft17: true, hints: false },
] as const;

export type Phase = 'bet' | 'play' | 'reveal' | 'over';
/** play: still deciding; stand: stopped; bust: over 21; bj: natural 21. */
export type HandStatus = 'play' | 'stand' | 'bust' | 'bj';

/** Most hands one player can hold after splitting. */
export const MAX_HANDS = 4;

export type YirmiBirAction =
  | { t: 'bet'; amount: number }
  | { t: 'hit' }
  | { t: 'stand' }
  | { t: 'double' }
  | { t: 'split' }
  | { t: 'next' };

export interface Outcome {
  /** Chips won (+) or lost (-) by this hand. */
  delta: number;
  kind: 'bj' | 'win' | 'push' | 'lose' | 'bust';
}

export interface Hand {
  cards: Card[];
  bet: number;
  status: HandStatus;
  doubled: boolean;
  /** Came from a split: 21 with two cards is not a blackjack. */
  split: boolean;
}

export interface YirmiBirState {
  level: number;
  order: PlayerId[];
  gone: PlayerId[];
  rounds: number;
  /** 0-based round number. */
  round: number;
  phase: Phase;
  phaseEnd: number;
  chips: Record<PlayerId, number>;
  /** Bets placed in the betting phase (one per player). */
  bets: Record<PlayerId, number>;
  /** Hands of each player this round (more than one after a split). Missing: sat out. */
  seats: Record<PlayerId, Hand[]>;
  /** Dealer cards. In the public copy only the open card while `holeHidden`. */
  dealer: Card[];
  holeHidden: boolean;
  /** Host only. Empty in the public copy. */
  shoe: Card[];
  shoeCount: number;
  shuffles: number;
  /** Per player, one outcome per hand. */
  outcomes: Record<PlayerId, Outcome[]> | null;
  ready: PlayerId[];
  /** Host only: drives the secret shuffles. 0 in the public copy. */
  seed: number;
  epoch: number;
  note: string | null;
}

export const cardValue = (c: Card): number => {
  const r = rankOf(c);
  return r === 14 ? 11 : Math.min(10, r);
};

/** Best total of a hand and whether an ace still counts 11 (soft). */
export function handValue(cards: Card[]): { total: number; soft: boolean } {
  let total = 0;
  let aces = 0;
  for (const c of cards) {
    total += cardValue(c);
    if (rankOf(c) === 14) aces++;
  }
  while (total > 21 && aces > 0) {
    total -= 10;
    aces--;
  }
  return { total, soft: aces > 0 };
}

export const isBlackjack = (cards: Card[]) => cards.length === 2 && handValue(cards).total === 21;

export const active = (s: YirmiBirState) => s.order.filter((p) => !s.gone.includes(p));
/** Players who can still bet (seated, not gone, not broke). */
export const bettors = (s: YirmiBirState) => active(s).filter((p) => s.chips[p] >= 1);

function shoeRng(seed: number, n: number): Rng {
  return createRng((seed ^ Math.imul(n + 1, 0x85ebca6b)) >>> 0);
}

/** Next card of the shoe; an empty shoe is refilled without the cards on the table. */
function draw(s: YirmiBirState): { card: Card; s: YirmiBirState } {
  let t = s;
  if (t.shoe.length === 0) {
    const onTable = [...t.dealer, ...Object.values(t.seats).flat().flatMap((h) => h.cards)];
    const shoe = shuffledDeck(shoeRng(t.seed, t.shuffles), LEVELS[t.level].decks, onTable);
    t = { ...t, shoe, shuffles: t.shuffles + 1 };
  }
  const [card, ...rest] = t.shoe;
  return { card, s: { ...t, shoe: rest, shoeCount: rest.length } };
}

export function init(players: PlayerId[], _rng: Rng, level = 1, now = 0, seed = secretSeed()): YirmiBirState {
  const lvl = Math.max(0, Math.min(2, Math.round(level) || 0));
  const zero = (v: number) => Object.fromEntries(players.map((p) => [p, v]));
  const s: YirmiBirState = {
    level: lvl,
    order: players.slice(),
    gone: [],
    rounds: LEVELS[lvl].rounds,
    round: 0,
    phase: 'bet',
    phaseEnd: now + BET_MS,
    chips: zero(START_CHIPS),
    bets: {},
    seats: {},
    dealer: [],
    holeHidden: false,
    shoe: [],
    shoeCount: 0,
    shuffles: 0,
    outcomes: null,
    ready: [],
    seed,
    epoch: 0,
    note: null,
  };
  const shoe = shuffledDeck(shoeRng(seed, 0), LEVELS[lvl].decks);
  return { ...s, shoe, shoeCount: shoe.length, shuffles: 1 };
}

export const maxBet = (s: YirmiBirState, id: PlayerId) => s.chips[id] ?? 0;
export const minBetFor = (s: YirmiBirState, id: PlayerId) => Math.min(MIN_BET, s.chips[id] ?? 0);

/** Index of the hand a player is playing now, or -1 when they are done. */
export const currentHand = (s: YirmiBirState, id: PlayerId) => (s.seats[id] ?? []).findIndex((h) => h.status === 'play');

/** Chips already on the table for a player this round. */
export const committed = (s: YirmiBirState, id: PlayerId) => (s.seats[id] ?? []).reduce((sum, h) => sum + h.bet, 0);

export function canDouble(s: YirmiBirState, id: PlayerId): boolean {
  const h = s.seats[id]?.[currentHand(s, id)];
  return !!h && h.cards.length === 2 && s.chips[id] >= committed(s, id) + h.bet;
}

export function canSplit(s: YirmiBirState, id: PlayerId): boolean {
  const hands = s.seats[id] ?? [];
  const h = hands[currentHand(s, id)];
  return (
    !!h &&
    h.cards.length === 2 &&
    cardValue(h.cards[0]) === cardValue(h.cards[1]) &&
    hands.length < MAX_HANDS &&
    s.chips[id] >= committed(s, id) + h.bet
  );
}

/** Everyone who can bet has: deal the cards. */
function deal(s: YirmiBirState, now: number): YirmiBirState {
  let t: YirmiBirState = { ...s, phase: 'play', phaseEnd: now + PLAY_MS, seats: {}, dealer: [], holeHidden: true, outcomes: null, ready: [] };
  // Fresh shoe between rounds when it runs low.
  if (t.shoe.length < RESHUFFLE_AT) {
    const shoe = shuffledDeck(shoeRng(t.seed, t.shuffles), LEVELS[t.level].decks);
    t = { ...t, shoe, shoeCount: shoe.length, shuffles: t.shuffles + 1 };
  }
  const playing = t.order.filter((p) => t.bets[p] > 0);
  const cards: Record<PlayerId, Card[]> = Object.fromEntries(playing.map((p) => [p, []]));
  const dealer: Card[] = [];
  for (let k = 0; k < 2; k++) {
    for (const p of playing) {
      const d = draw(t);
      t = d.s;
      cards[p].push(d.card);
    }
    const d = draw(t);
    t = d.s;
    dealer.push(d.card);
  }
  const seats: Record<PlayerId, Hand[]> = {};
  for (const p of playing) {
    seats[p] = [{ cards: cards[p], bet: t.bets[p], status: isBlackjack(cards[p]) ? 'bj' : 'play', doubled: false, split: false }];
  }
  t = { ...t, seats, dealer };
  // Dealer peeks: with a natural 21 the round ends at once.
  if (isBlackjack(dealer)) return settle(t, now);
  return maybeDealer(t, now);
}

function maybeDealer(s: YirmiBirState, now: number): YirmiBirState {
  if (s.order.some((p) => !s.gone.includes(p) && currentHand(s, p) >= 0)) return s;
  return settle(s, now);
}

/** Every hand still being played stops. */
function standAll(s: YirmiBirState): YirmiBirState {
  const seats = Object.fromEntries(
    Object.entries(s.seats).map(([p, hs]) => [p, hs.map((h) => (h.status === 'play' ? { ...h, status: 'stand' as HandStatus } : h))]),
  );
  return { ...s, seats };
}

function handOutcome(h: Hand, dealer: Card[]): Outcome {
  const dealerBj = isBlackjack(dealer);
  const dv = handValue(dealer).total;
  if (h.status === 'bust') return { delta: -h.bet, kind: 'bust' };
  if (h.status === 'bj') return dealerBj ? { delta: 0, kind: 'push' } : { delta: Math.floor(h.bet * 1.5), kind: 'bj' };
  if (dealerBj) return { delta: -h.bet, kind: 'lose' };
  const pv = handValue(h.cards).total;
  if (dv > 21 || pv > dv) return { delta: h.bet, kind: 'win' };
  return pv === dv ? { delta: 0, kind: 'push' } : { delta: -h.bet, kind: 'lose' };
}

/** Dealer plays out, bets are paid. */
function settle(s: YirmiBirState, now: number): YirmiBirState {
  // Players who left mid-hand simply stand.
  let t: YirmiBirState = { ...standAll(s), holeHidden: false };
  const hands = Object.values(t.seats).flat();
  // The dealer only draws when some hand still competes with a total.
  if (!isBlackjack(t.dealer) && hands.some((h) => h.status === 'stand')) {
    const hitSoft = LEVELS[t.level].hitSoft17;
    for (;;) {
      const v = handValue(t.dealer);
      if (v.total > 17 || (v.total === 17 && !(hitSoft && v.soft))) break;
      const d = draw(t);
      t = { ...d.s, dealer: [...d.s.dealer, d.card] };
    }
  }
  const outcomes: Record<PlayerId, Outcome[]> = {};
  const chips = { ...t.chips };
  for (const [p, hs] of Object.entries(t.seats)) {
    outcomes[p] = hs.map((h) => handOutcome(h, t.dealer));
    chips[p] = Math.max(0, chips[p] + outcomes[p].reduce((sum, o) => sum + o.delta, 0));
  }
  return { ...t, chips, outcomes, phase: 'reveal', phaseEnd: now + REVEAL_MS, ready: [] };
}

function nextRound(s: YirmiBirState, now: number): YirmiBirState {
  const t: YirmiBirState = { ...s, round: s.round + 1, bets: {}, ready: [], note: null };
  if (t.round >= t.rounds || bettors(t).length === 0) return { ...t, round: s.round, phase: 'over', phaseEnd: 0 };
  return { ...t, phase: 'bet', phaseEnd: now + BET_MS, seats: {}, dealer: [], holeHidden: false, outcomes: null };
}

/** After a card lands on a hand: bust, 21 or (doubled / split aces) the hand stops. */
function settleHand(h: Hand, stop: boolean): Hand {
  const v = handValue(h.cards).total;
  return { ...h, status: v > 21 ? 'bust' : v === 21 || stop ? 'stand' : 'play' };
}

export function act(s: YirmiBirState, id: PlayerId, a: YirmiBirAction, now = 0): YirmiBirState | null {
  if (!a || typeof a !== 'object' || !s.order.includes(id) || s.gone.includes(id)) return null;
  if (s.phase === 'bet') {
    if (a.t !== 'bet') return null;
    const amount = a.amount;
    if (!Number.isInteger(amount) || amount < minBetFor(s, id) || amount > maxBet(s, id) || amount < 1) return null;
    if (s.bets[id] === amount) return null;
    const t = { ...s, bets: { ...s.bets, [id]: amount } };
    return bettors(t).every((p) => t.bets[p] > 0) ? deal(t, now) : t;
  }
  if (s.phase === 'play') {
    const i = currentHand(s, id);
    if (i < 0) return null;
    const hands = s.seats[id].slice();
    const h = hands[i];
    const put = (t: YirmiBirState, hs: Hand[]) => maybeDealer({ ...t, seats: { ...t.seats, [id]: hs } }, now);
    if (a.t === 'stand') {
      hands[i] = { ...h, status: 'stand' };
      return put(s, hands);
    }
    if (a.t === 'hit' || a.t === 'double') {
      if (a.t === 'double' && !canDouble(s, id)) return null;
      const d = draw(s);
      const doubled = a.t === 'double';
      hands[i] = settleHand({ ...h, cards: [...h.cards, d.card], bet: doubled ? h.bet * 2 : h.bet, doubled: h.doubled || doubled }, doubled);
      return put(d.s, hands);
    }
    if (a.t === 'split') {
      if (!canSplit(s, id)) return null;
      // Each card starts a new hand with the same bet and gets a second card.
      const aces = rankOf(h.cards[0]) === 14;
      let t = s;
      const made: Hand[] = [];
      for (const c of h.cards) {
        const d = draw(t);
        t = d.s;
        // Split aces get one card each and stop.
        made.push(settleHand({ cards: [c, d.card], bet: h.bet, status: 'play', doubled: false, split: true }, aces));
      }
      hands.splice(i, 1, ...made);
      return put(t, hands);
    }
    return null;
  }
  if (s.phase === 'reveal') {
    if (a.t !== 'next' || s.ready.includes(id)) return null;
    const ready = [...s.ready, id];
    const t = { ...s, ready };
    return active(s).every((p) => ready.includes(p)) ? nextRound(t, now) : t;
  }
  return null;
}

export function tick(s: YirmiBirState, now: number): YirmiBirState {
  if (s.phase === 'over' || now < s.phaseEnd) return s;
  if (s.phase === 'bet') {
    // Time is up: whoever did not bet plays the smallest bet.
    const bets = { ...s.bets };
    for (const p of bettors(s)) if (!(bets[p] > 0)) bets[p] = minBetFor(s, p);
    return deal({ ...s, bets }, now);
  }
  if (s.phase === 'play') return settle(s, now);
  return nextRound(s, now);
}

export function drop(s: YirmiBirState, id: PlayerId, now: number): YirmiBirState {
  if (s.gone.includes(id) || !s.order.includes(id)) return s;
  const t: YirmiBirState = { ...s, gone: [...s.gone, id], ready: s.ready.filter((p) => p !== id) };
  if (active(t).length === 0) return { ...t, phase: 'over' };
  if (t.phase === 'bet') {
    const bets = { ...t.bets };
    delete bets[id];
    const u = { ...t, bets };
    return bettors(u).length > 0 && bettors(u).every((p) => u.bets[p] > 0) ? deal(u, now) : u;
  }
  if (t.phase === 'play') {
    const hs = (t.seats[id] ?? []).map((h) => (h.status === 'play' ? { ...h, status: 'stand' as HandStatus } : h));
    return maybeDealer({ ...t, seats: t.seats[id] ? { ...t.seats, [id]: hs } : t.seats }, now);
  }
  if (t.phase === 'reveal' && active(t).every((p) => t.ready.includes(p))) return nextRound(t, now);
  return t;
}

export function result(s: YirmiBirState): GameResult | null {
  if (s.phase !== 'over') return null;
  const stayed = active(s).sort((a, b) => s.chips[b] - s.chips[a]);
  const ranking: PlayerId[][] = [];
  for (const id of stayed) {
    const last = ranking[ranking.length - 1];
    if (last && s.chips[last[0]] === s.chips[id]) last.push(id);
    else ranking.push([id]);
  }
  if (s.gone.length) ranking.push(s.gone.slice());
  const scores = Object.fromEntries(stayed.map((p) => [p, s.chips[p]]));
  const top = stayed[0];
  const summary = top === undefined ? undefined : ranking[0].length > 1 ? `${s.chips[top]} fişle berabere bitti.` : `Kazanan ${s.chips[top]} fişle bitirdi.`;
  return { ranking, scores, summary };
}

/** Simple basic-strategy hint for Çaylak. */
export function advice(hand: Card[], up: Card | undefined, canDouble: boolean, canSplit = false): 'hit' | 'stand' | 'double' | 'split' {
  const { total, soft } = handValue(hand);
  const u = up === undefined ? 10 : cardValue(up);
  if (canSplit && hand.length === 2) {
    const v = cardValue(hand[0]);
    // Always split aces and eights; 2, 3, 6, 7 and 9 against a weak dealer card.
    if (v === 11 || v === 8 || ([2, 3, 6, 7, 9].includes(v) && u >= 2 && u <= 6)) return 'split';
  }
  if (!soft && (total === 11 || (total === 10 && u <= 9)) && canDouble && hand.length === 2) return 'double';
  if (soft) return total >= 19 || (total === 18 && u <= 8) ? 'stand' : 'hit';
  if (total >= 17) return 'stand';
  if (total >= 13) return u <= 6 ? 'stand' : 'hit';
  if (total === 12) return u >= 4 && u <= 6 ? 'stand' : 'hit';
  return 'hit';
}

// ---------- Hidden info ----------

export function publicView(s: YirmiBirState): YirmiBirState {
  return { ...s, shoe: [], shoeCount: s.shoe.length, seed: 0, dealer: s.holeHidden ? s.dealer.slice(0, 1) : s.dealer };
}

/** A new host lost the shoe and the closed card: shuffle a new shoe and draw a new closed card. */
export function restore(pub: YirmiBirState, seed = secretSeed()): YirmiBirState {
  const seen = [...pub.dealer, ...Object.values(pub.seats).flat().flatMap((h) => h.cards)];
  const shoe = shuffledDeck(shoeRng(seed, 0), LEVELS[pub.level].decks, seen);
  let s: YirmiBirState = { ...pub, seed, shoe, shoeCount: shoe.length, shuffles: 1, epoch: pub.epoch + 1 };
  if (s.phase === 'play' && s.holeHidden && s.dealer.length === 1) {
    const [hole, ...rest] = s.shoe;
    s = { ...s, dealer: [s.dealer[0], hole], shoe: rest, shoeCount: rest.length, note: 'Bağlantı değişti, krupiyenin kapalı kartı yeniden çekildi.' };
  }
  return s;
}
