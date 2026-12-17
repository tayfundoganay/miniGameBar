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
/** play: still deciding; stand: stopped; bust: over 21; bj: natural 21; out: not in this round. */
export type HandStatus = 'play' | 'stand' | 'bust' | 'bj' | 'out';

export type YirmiBirAction =
  | { t: 'bet'; amount: number }
  | { t: 'hit' }
  | { t: 'stand' }
  | { t: 'double' }
  | { t: 'next' };

export interface Outcome {
  /** Chips won (+) or lost (-) this round. */
  delta: number;
  kind: 'bj' | 'win' | 'push' | 'lose' | 'bust';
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
  bets: Record<PlayerId, number>;
  hands: Record<PlayerId, Card[]>;
  status: Record<PlayerId, HandStatus>;
  doubled: PlayerId[];
  /** Dealer cards. In the public copy only the open card while `holeHidden`. */
  dealer: Card[];
  holeHidden: boolean;
  /** Host only. Empty in the public copy. */
  shoe: Card[];
  shoeCount: number;
  shuffles: number;
  outcomes: Record<PlayerId, Outcome> | null;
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
    const onTable = [...t.dealer, ...Object.values(t.hands).flat()];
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
    hands: {},
    status: {},
    doubled: [],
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

/** Everyone who can bet has: deal the cards. */
function deal(s: YirmiBirState, now: number): YirmiBirState {
  let t: YirmiBirState = { ...s, phase: 'play', phaseEnd: now + PLAY_MS, hands: {}, status: {}, doubled: [], dealer: [], holeHidden: true, outcomes: null, ready: [] };
  // Fresh shoe between rounds when it runs low.
  if (t.shoe.length < RESHUFFLE_AT) {
    const shoe = shuffledDeck(shoeRng(t.seed, t.shuffles), LEVELS[t.level].decks);
    t = { ...t, shoe, shoeCount: shoe.length, shuffles: t.shuffles + 1 };
  }
  const seats = t.order.filter((p) => t.bets[p] > 0);
  const hands: Record<PlayerId, Card[]> = Object.fromEntries(seats.map((p) => [p, []]));
  const dealer: Card[] = [];
  for (let k = 0; k < 2; k++) {
    for (const p of seats) {
      const d = draw(t);
      t = d.s;
      hands[p].push(d.card);
    }
    const d = draw(t);
    t = d.s;
    dealer.push(d.card);
  }
  const status: Record<PlayerId, HandStatus> = {};
  for (const p of t.order) status[p] = seats.includes(p) ? (isBlackjack(hands[p]) ? 'bj' : 'play') : 'out';
  t = { ...t, hands, dealer, status };
  // Dealer peeks: with a natural 21 the round ends at once.
  if (isBlackjack(dealer)) return settle(t, now);
  return maybeDealer(t, now);
}

function maybeDealer(s: YirmiBirState, now: number): YirmiBirState {
  if (s.order.some((p) => s.status[p] === 'play' && !s.gone.includes(p))) return s;
  return settle(s, now);
}

/** Dealer plays out, bets are paid. */
function settle(s: YirmiBirState, now: number): YirmiBirState {
  let t: YirmiBirState = { ...s, holeHidden: false };
  // Players who left mid-hand simply stand.
  const status = { ...t.status };
  for (const p of t.order) if (status[p] === 'play') status[p] = 'stand';
  t = { ...t, status };
  const live = t.order.some((p) => status[p] === 'stand' || status[p] === 'bj');
  const dealerBj = isBlackjack(t.dealer);
  const allBj = t.order.every((p) => status[p] !== 'stand');
  if (live && !dealerBj && !allBj) {
    const hitSoft = LEVELS[t.level].hitSoft17;
    for (;;) {
      const v = handValue(t.dealer);
      if (v.total > 17 || (v.total === 17 && !(hitSoft && v.soft))) break;
      const d = draw(t);
      t = { ...d.s, dealer: [...d.s.dealer, d.card] };
    }
  }
  const dv = handValue(t.dealer).total;
  const outcomes: Record<PlayerId, Outcome> = {};
  const chips = { ...t.chips };
  for (const p of t.order) {
    const st = status[p];
    const bet = t.bets[p] ?? 0;
    if (st === 'out' || !bet) continue;
    let o: Outcome;
    if (st === 'bust') o = { delta: -bet, kind: 'bust' };
    else if (st === 'bj') o = dealerBj ? { delta: 0, kind: 'push' } : { delta: Math.floor(bet * 1.5), kind: 'bj' };
    else if (dealerBj) o = { delta: -bet, kind: 'lose' };
    else {
      const pv = handValue(t.hands[p]).total;
      o = dv > 21 || pv > dv ? { delta: bet, kind: 'win' } : pv === dv ? { delta: 0, kind: 'push' } : { delta: -bet, kind: 'lose' };
    }
    outcomes[p] = o;
    chips[p] = Math.max(0, chips[p] + o.delta);
  }
  return { ...t, chips, outcomes, phase: 'reveal', phaseEnd: now + REVEAL_MS, ready: [] };
}

function nextRound(s: YirmiBirState, now: number): YirmiBirState {
  const t: YirmiBirState = { ...s, round: s.round + 1, bets: {}, ready: [], note: null };
  if (t.round >= t.rounds || bettors(t).length === 0) return { ...t, round: s.round, phase: 'over', phaseEnd: 0 };
  return { ...t, phase: 'bet', phaseEnd: now + BET_MS, hands: {}, status: {}, doubled: [], dealer: [], holeHidden: false, outcomes: null };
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
    if (s.status[id] !== 'play') return null;
    if (a.t === 'stand') return maybeDealer({ ...s, status: { ...s.status, [id]: 'stand' } }, now);
    if (a.t === 'hit' || a.t === 'double') {
      const hand = s.hands[id];
      let t = s;
      if (a.t === 'double') {
        if (hand.length !== 2 || s.chips[id] < s.bets[id] * 2) return null;
        t = { ...t, bets: { ...t.bets, [id]: t.bets[id] * 2 }, doubled: [...t.doubled, id] };
      }
      const d = draw(t);
      const cards = [...hand, d.card];
      const v = handValue(cards).total;
      const st: HandStatus = v > 21 ? 'bust' : v === 21 || a.t === 'double' ? 'stand' : 'play';
      t = { ...d.s, hands: { ...d.s.hands, [id]: cards }, status: { ...d.s.status, [id]: st } };
      return maybeDealer(t, now);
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
  if (s.phase === 'play') {
    const status = { ...s.status };
    for (const p of s.order) if (status[p] === 'play') status[p] = 'stand';
    return settle({ ...s, status }, now);
  }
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
    const u = t.status[id] === 'play' ? { ...t, status: { ...t.status, [id]: 'stand' as HandStatus } } : t;
    return maybeDealer(u, now);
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
export function advice(hand: Card[], up: Card | undefined, canDouble: boolean): 'hit' | 'stand' | 'double' {
  const { total, soft } = handValue(hand);
  const u = up === undefined ? 10 : cardValue(up);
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
  const seen = [...pub.dealer, ...Object.values(pub.hands).flat()];
  const shoe = shuffledDeck(shoeRng(seed, 0), LEVELS[pub.level].decks, seen);
  let s: YirmiBirState = { ...pub, seed, shoe, shoeCount: shoe.length, shuffles: 1, epoch: pub.epoch + 1 };
  if (s.phase === 'play' && s.holeHidden && s.dealer.length === 1) {
    const [hole, ...rest] = s.shoe;
    s = { ...s, dealer: [s.dealer[0], hole], shoe: rest, shoeCount: rest.length, note: 'Bağlantı değişti, krupiyenin kapalı kartı yeniden çekildi.' };
  }
  return s;
}
