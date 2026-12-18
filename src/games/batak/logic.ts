import { createRng, secretSeed, type Rng } from '../../core/rng';
import { interleave, splitAlternate, teamLabel, teamResult } from '../../core/teams';
import type { GameResult, PlayerId } from '../../core/types';
import { cardOf, isCard, rankOf, shuffledDeck, sortHand, suitOf, type Card, type Suit } from '../kartlar/cards';

/**
 * İhaleli Batak for 3-4 players, everyone for themselves.
 *
 * Each deal: 13 cards each (17 with three players, the 2♣ is left out).
 * Players bid in turn how many tricks they will take; the highest bidder
 * names trumps and leads. Classic play rules: follow suit and beat the
 * highest card of the suit if you can; with no card of the suit you must
 * trump (and over-trump); trumps cannot be led before they are broken.
 *
 * Scoring per deal: the bidder gets the tricks taken if they made the bid,
 * otherwise loses the bid ("batar"). Everyone else scores the tricks taken
 * (at Efsane, taking none costs the bid). Highest total after the deals wins.
 *
 * Hands are host-only: the public copy has only card counts and each player
 * gets their own hand through `privateView`. The deal seed is secret too.
 */

export const BID_MS = 30_000;
export const PLAY_MS = 30_000;
/** How long a finished trick stays on the table. */
export const TRICK_MS = 1_400;
/** How long the deal summary is shown before the next deal. */
export const HAND_END_MS = 9_000;
/** A player who left is played for automatically after this pause. */
export const BOT_MS = 900;

/** Number of deals per level. */
export const DEALS = [2, 3, 4] as const;

export type Phase = 'bid' | 'trump' | 'play' | 'handEnd' | 'over';

export interface Play {
  by: PlayerId;
  card: Card;
}

export interface DealResult {
  bidder: PlayerId;
  bid: number;
  trump: Suit;
  tricks: Record<PlayerId, number>;
  gains: Record<PlayerId, number>;
  made: boolean;
}

export type BatakAction =
  | { t: 'bid'; n: number }
  | { t: 'pass' }
  | { t: 'trump'; suit: Suit }
  | { t: 'play'; card: Card }
  | { t: 'next' };

export interface BatakState {
  level: number;
  order: PlayerId[];
  gone: PlayerId[];
  deals: number;
  /** 0-based deal number. */
  deal: number;
  phase: Phase;
  /** Whose move it is (null while a trick is collected or between deals). */
  turn: PlayerId | null;
  /** When the current turn started / runs out (host clock). */
  turnAt: number;
  turnEnd: number;
  /** Host only. Empty in the public copy. */
  hands: Record<PlayerId, Card[]>;
  /** Cards left per player (public). */
  counts: Record<PlayerId, number>;
  /** Bids of this deal: a number, or 'pas'. */
  bids: Record<PlayerId, number | 'pas'>;
  bid: number;
  bidder: PlayerId | null;
  trump: Suit | null;
  trumpBroken: boolean;
  trick: Play[];
  /** A full trick stays visible until this time; 0 otherwise. */
  pauseEnd: number;
  lastTrick: { plays: Play[]; winner: PlayerId } | null;
  tricks: Record<PlayerId, number>;
  scores: Record<PlayerId, number>;
  history: DealResult[];
  /** End of the deal summary (handEnd phase). */
  phaseEnd: number;
  /** Players who pressed "next" during the deal summary. */
  ready: PlayerId[];
  /** Host only: drives the secret deals. 0 in the public copy. */
  seed: number;
  epoch: number;
  note: string | null;
  /**
   * Eşli Batak: two partner teams sitting across (seats 0+2 and 1+3). Tricks
   * and scores are counted per team; undefined in the everyone-for-themselves game.
   */
  teams?: PlayerId[][];
}

export const tricksPerDeal = (players: number) => (players === 3 ? 17 : 13);
export const minBid = (players: number) => (players === 3 ? 6 : 5);
/** Partners bid for their team, so the lowest bid is higher. */
export const PARTNER_MIN_BID = 7;
export const minBidOf = (s: Pick<BatakState, 'order' | 'teams'>) => (s.teams ? PARTNER_MIN_BID : minBid(s.order.length));
/** The players on `id`'s side: their team in Eşli Batak, else just them. */
export const sideOf = (s: Pick<BatakState, 'teams'>, id: PlayerId): PlayerId[] => s.teams?.find((t) => t.includes(id)) ?? [id];
/** Tricks of a side this deal. */
export const sideTricks = (s: Pick<BatakState, 'teams' | 'tricks'>, id: PlayerId) => sideOf(s, id).reduce((n, p) => n + (s.tricks[p] ?? 0), 0);
const strict = (s: BatakState) => s.level > 0;
export const active = (s: BatakState) => s.order.filter((p) => !s.gone.includes(p));

function zeros(players: PlayerId[]): Record<PlayerId, number> {
  return Object.fromEntries(players.map((p) => [p, 0]));
}

function next(s: BatakState, id: PlayerId, skip: (p: PlayerId) => boolean = () => false): PlayerId {
  const n = s.order.length;
  let i = s.order.indexOf(id);
  for (let k = 0; k < n; k++) {
    i = (i + 1) % n;
    if (!skip(s.order[i])) return s.order[i];
  }
  return id;
}

function startTurn(s: BatakState, turn: PlayerId | null, now: number, ms: number): BatakState {
  return { ...s, turn, turnAt: now, turnEnd: turn ? now + ms : 0 };
}

export function dealRng(seed: number, deal: number): Rng {
  return createRng((seed ^ Math.imul(deal + 1, 0x9e3779b1)) >>> 0);
}

/** Shuffles and deals deal number `d`; scores stay. */
export function dealHands(s: BatakState, d: number, now: number): BatakState {
  const n = s.order.length;
  const deck = shuffledDeck(dealRng(s.seed, d), 1, n === 3 ? [cardOf(3, 2)] : []);
  const k = tricksPerDeal(n);
  const hands = Object.fromEntries(s.order.map((p, i) => [p, sortHand(deck.slice(i * k, (i + 1) * k))]));
  const dealer = s.order[d % n];
  const t: BatakState = {
    ...s,
    deal: d,
    phase: 'bid',
    hands,
    counts: Object.fromEntries(s.order.map((p) => [p, k])),
    bids: {},
    bid: 0,
    bidder: null,
    trump: null,
    trumpBroken: false,
    trick: [],
    pauseEnd: 0,
    lastTrick: null,
    tricks: zeros(s.order),
    phaseEnd: 0,
    ready: [],
  };
  return startTurn(t, next(t, dealer), now, BID_MS);
}

export function init(players: PlayerId[], _rng: Rng, level = 1, now = 0, seed = secretSeed()): BatakState {
  const lvl = Math.max(0, Math.min(2, Math.round(level) || 0));
  const s: BatakState = {
    level: lvl,
    order: players.slice(),
    gone: [],
    deals: DEALS[lvl],
    deal: 0,
    phase: 'bid',
    turn: null,
    turnAt: 0,
    turnEnd: 0,
    hands: {},
    counts: {},
    bids: {},
    bid: 0,
    bidder: null,
    trump: null,
    trumpBroken: false,
    trick: [],
    pauseEnd: 0,
    lastTrick: null,
    tricks: zeros(players),
    scores: zeros(players),
    history: [],
    phaseEnd: 0,
    ready: [],
    seed,
    epoch: 0,
    note: null,
  };
  return dealHands(s, 0, now);
}

/** Eşli Batak: partners sit across the table (A1, B1, A2, B2). */
export function initTeams(teams: PlayerId[][], rng: Rng, level = 1, now = 0, seed = secretSeed()): BatakState {
  const seats = interleave(teams);
  const s = init(seats, rng, level, now, seed);
  return { ...s, teams: teams.map((t) => t.slice()) };
}

export const initPairs = (players: PlayerId[], rng: Rng, level = 1, now = 0) => initTeams(splitAlternate(players), rng, level, now);

// ---------- Rules ----------

/** Cards `hand` may play on `trick` (see the rules above). `strict`: must beat the suit / over-trump. */
export function legalCards(hand: Card[], trick: Play[], trump: Suit | null, broken: boolean, isStrict = true): Card[] {
  if (trick.length === 0) {
    if (!broken && trump !== null) {
      const other = hand.filter((c) => suitOf(c) !== trump);
      if (other.length) return other;
    }
    return hand;
  }
  const led = suitOf(trick[0].card);
  const same = hand.filter((c) => suitOf(c) === led);
  const trumped = led !== trump && trick.some((p) => suitOf(p.card) === trump);
  const beat = (cards: Card[], suit: Suit) => {
    const top = Math.max(...trick.filter((p) => suitOf(p.card) === suit).map((p) => rankOf(p.card)));
    const higher = cards.filter((c) => rankOf(c) > top);
    return higher.length ? higher : cards;
  };
  if (same.length) return isStrict && !trumped ? beat(same, led) : same;
  const trumps = trump === null ? [] : hand.filter((c) => suitOf(c) === trump);
  if (trumps.length) return isStrict && trumped ? beat(trumps, trump!) : trumps;
  return hand;
}

export function trickWinner(trick: Play[], trump: Suit | null): PlayerId {
  let best = trick[0];
  for (const p of trick.slice(1)) {
    const bs = suitOf(best.card);
    const ps = suitOf(p.card);
    if (ps === bs ? rankOf(p.card) > rankOf(best.card) : ps === trump) best = p;
  }
  return best.by;
}

export function canPass(s: BatakState, id: PlayerId): boolean {
  if (s.bidder) return true;
  return s.order.some((p) => p !== id && s.bids[p] !== 'pas');
}

// ---------- Flow ----------

function afterBid(s: BatakState, by: PlayerId, now: number): BatakState {
  const left = s.order.filter((p) => s.bids[p] !== 'pas');
  if (s.bidder && (left.length <= 1 || s.bid >= tricksPerDeal(s.order.length))) {
    return startTurn({ ...s, phase: 'trump' }, s.bidder, now, BID_MS);
  }
  return startTurn(s, next(s, by, (p) => s.bids[p] === 'pas'), now, BID_MS);
}

function collect(s: BatakState, now: number): BatakState {
  const winner = trickWinner(s.trick, s.trump);
  const tricks = { ...s.tricks, [winner]: s.tricks[winner] + 1 };
  const t: BatakState = { ...s, tricks, lastTrick: { plays: s.trick, winner }, trick: [], pauseEnd: 0 };
  if (s.order.every((p) => t.hands[p].length === 0)) return endDeal(t, now);
  return startTurn(t, winner, now, PLAY_MS);
}

function endDeal(s: BatakState, now: number): BatakState {
  const bidder = s.bidder!;
  const made = sideTricks(s, bidder) >= s.bid;
  const gains: Record<PlayerId, number> = {};
  const bidSide = sideOf(s, bidder);
  for (const p of s.order) {
    const taken = sideTricks(s, p);
    // In Eşli Batak partners share the team's result, even one who left (the bot played for them).
    if (s.gone.includes(p) && !s.teams) gains[p] = 0;
    else if (bidSide.includes(p)) gains[p] = made ? taken : -s.bid;
    else gains[p] = s.level === 2 && taken === 0 ? -s.bid : taken;
  }
  const scores = Object.fromEntries(s.order.map((p) => [p, s.scores[p] + gains[p]]));
  const history = [...s.history, { bidder, bid: s.bid, trump: s.trump!, tricks: s.tricks, gains, made }];
  return { ...s, scores, history, phase: 'handEnd', turn: null, turnEnd: 0, phaseEnd: now + HAND_END_MS, ready: [] };
}

function nextDeal(s: BatakState, now: number): BatakState {
  if (s.deal + 1 >= s.deals) return { ...s, phase: 'over', phaseEnd: 0, ready: [] };
  return { ...dealHands(s, s.deal + 1, now), note: null };
}

export function act(s: BatakState, id: PlayerId, a: BatakAction, now = 0): BatakState | null {
  if (!a || typeof a !== 'object' || !s.order.includes(id) || s.phase === 'over') return null;
  if (a.t === 'next') {
    if (s.phase !== 'handEnd' || s.ready.includes(id) || s.gone.includes(id)) return null;
    const ready = [...s.ready, id];
    const t = { ...s, ready };
    return active(s).every((p) => ready.includes(p)) ? nextDeal(t, now) : t;
  }
  if (s.turn !== id) return null;

  if (s.phase === 'bid') {
    if (a.t === 'pass') {
      if (!canPass(s, id)) return null;
      return afterBid({ ...s, bids: { ...s.bids, [id]: 'pas' } }, id, now);
    }
    if (a.t !== 'bid') return null;
    const n = a.n;
    if (!Number.isInteger(n) || n < Math.max(minBidOf(s), s.bid + 1) || n > tricksPerDeal(s.order.length)) return null;
    return afterBid({ ...s, bids: { ...s.bids, [id]: n }, bid: n, bidder: id }, id, now);
  }

  if (s.phase === 'trump') {
    if (a.t !== 'trump' || ![0, 1, 2, 3].includes(a.suit)) return null;
    return startTurn({ ...s, trump: a.suit, phase: 'play' }, id, now, PLAY_MS);
  }

  if (s.phase === 'play') {
    if (a.t !== 'play' || !isCard(a.card) || s.pauseEnd) return null;
    const hand = s.hands[id] ?? [];
    if (!hand.includes(a.card)) return null;
    if (!legalCards(hand, s.trick, s.trump, s.trumpBroken, strict(s)).includes(a.card)) return null;
    const trick = [...s.trick, { by: id, card: a.card }];
    const t: BatakState = {
      ...s,
      hands: { ...s.hands, [id]: hand.filter((c) => c !== a.card) },
      counts: { ...s.counts, [id]: hand.length - 1 },
      trick,
      trumpBroken: s.trumpBroken || suitOf(a.card) === s.trump,
      note: null,
    };
    if (trick.length === s.order.length) return { ...t, turn: null, turnEnd: 0, pauseEnd: now + TRICK_MS };
    return startTurn(t, next(t, id), now, PLAY_MS);
  }
  return null;
}

/** What a player who left or ran out of time does: the safest simple move. */
export function autoAction(s: BatakState, id: PlayerId): BatakAction | null {
  if (s.phase === 'bid') return canPass(s, id) ? { t: 'pass' } : { t: 'bid', n: Math.max(minBidOf(s), s.bid + 1) };
  if (s.phase === 'trump') {
    const hand = s.hands[id] ?? [];
    const count = [0, 1, 2, 3].map((suit) => hand.filter((c) => suitOf(c) === suit).length);
    return { t: 'trump', suit: count.indexOf(Math.max(...count)) as Suit };
  }
  if (s.phase === 'play') {
    const legal = legalCards(s.hands[id] ?? [], s.trick, s.trump, s.trumpBroken, strict(s));
    if (!legal.length) return null;
    const low = legal.slice().sort((x, y) => (suitOf(x) === s.trump ? 1 : 0) - (suitOf(y) === s.trump ? 1 : 0) || rankOf(x) - rankOf(y));
    return { t: 'play', card: low[0] };
  }
  return null;
}

export function tick(s: BatakState, now: number): BatakState {
  if (s.phase === 'over') return s;
  if (s.phase === 'handEnd') return now >= s.phaseEnd ? nextDeal(s, now) : s;
  if (s.pauseEnd) return now >= s.pauseEnd ? collect(s, now) : s;
  const id = s.turn;
  if (!id) return s;
  // Restored by a new host without a clock: the turn starts now.
  if (!s.turnEnd) return startTurn(s, id, now, s.phase === 'play' ? PLAY_MS : BID_MS);
  const away = s.gone.includes(id);
  if ((away && now >= s.turnAt + BOT_MS) || now >= s.turnEnd) {
    const a = autoAction(s, id);
    const t = a && act(s, id, a, now);
    if (t) return t;
  }
  return s;
}

export function drop(s: BatakState, id: PlayerId, now: number): BatakState {
  if (s.gone.includes(id) || !s.order.includes(id)) return s;
  const t: BatakState = { ...s, gone: [...s.gone, id], ready: s.ready.filter((p) => p !== id) };
  if (active(t).length < 2) return { ...t, phase: 'over', turn: null, pauseEnd: 0 };
  // Eşli Batak: a whole team gone ends the game (the bot covers a single missing partner).
  if (t.teams && t.teams.some((team) => team.every((p) => t.gone.includes(p)))) return { ...t, phase: 'over', turn: null, pauseEnd: 0 };
  if (t.phase === 'handEnd' && active(t).every((p) => t.ready.includes(p))) return nextDeal(t, now);
  return t;
}

export function standings(s: BatakState): PlayerId[][] {
  const stayed = active(s).sort((a, b) => s.scores[b] - s.scores[a]);
  const groups: PlayerId[][] = [];
  for (const id of stayed) {
    const last = groups[groups.length - 1];
    if (last && s.scores[last[0]] === s.scores[id]) last.push(id);
    else groups.push([id]);
  }
  return groups;
}

export function result(s: BatakState): GameResult | null {
  if (s.phase !== 'over') return null;
  if (s.teams) {
    const score = s.teams.map((t) => s.scores[t[0]] ?? 0) as [number, number];
    // A team that walked out entirely loses.
    s.teams.forEach((t, i) => {
      if (t.every((p) => s.gone.includes(p)) && score[i] >= score[1 - i]) score[i] = score[1 - i] - 1;
    });
    // Negative totals are possible in Batak: shift so the points still follow the margin.
    const low = Math.min(0, ...score);
    const r = teamResult(s.teams, [score[0] - low, score[1] - low], s.gone);
    r.summary = `${r.ranking[0]?.length === active(s).length ? 'Berabere' : `${teamLabel(score[0] > score[1] ? 0 : 1)} takım kazandı`}: ${score[0]} – ${score[1]} puan`;
    return r;
  }
  const ranking = standings(s);
  if (s.gone.length) ranking.push(s.gone.slice());
  const top = ranking[0]?.[0];
  const scores = Object.fromEntries(active(s).map((p) => [p, s.scores[p]]));
  const summary = top === undefined ? undefined : ranking[0].length > 1 ? `${s.scores[top]} puanla berabere bitti.` : `Kazanan ${s.scores[top]} puan topladı.`;
  return { ranking, scores, summary };
}

// ---------- Hidden info ----------

export function publicView(s: BatakState): BatakState {
  return {
    ...s,
    hands: {},
    counts: Object.fromEntries(s.order.map((p) => [p, s.hands[p]?.length ?? s.counts[p] ?? 0])),
    seed: 0,
  };
}

export interface BatakSecret {
  hand: Card[];
}

export function privateView(s: BatakState, id: PlayerId): BatakSecret | null {
  if (s.phase === 'over' || !s.order.includes(id) || s.gone.includes(id)) return null;
  return { hand: sortHand(s.hands[id] ?? []) };
}

/** A new host does not know the hands: the current deal is dealt again (scores stay). */
export function restore(pub: BatakState, seed = secretSeed()): BatakState {
  const s: BatakState = { ...pub, seed, epoch: pub.epoch + 1 };
  if (s.phase === 'over' || s.phase === 'handEnd') return s;
  return { ...dealHands(s, s.deal, 0), turnAt: 0, turnEnd: 0, note: 'Bağlantı değişti, bu el yeniden dağıtıldı.' };
}
