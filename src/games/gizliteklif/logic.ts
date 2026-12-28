import { createRng, shuffle, type Rng } from '../../core/rng';
import type { GameResult, PlayerId } from '../../core/types';

/** Every player holds the bid cards 1..HAND_SIZE; there are as many prizes as cards. */
export const HAND_SIZE = 10;
export const PRIZES = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
/** Usta and Efsane swap the small prizes for curses: the lowest unique bid has to take those. */
export const PRIZES_BY_LEVEL = [PRIZES, [-5, -3, 3, 4, 5, 6, 7, 8, 9, 10], [-6, -4, -2, 4, 5, 6, 7, 8, 9, 10]];

/** One-use powers, sealed together with a bid. `cifte` doubles the prize you win, `kalkan` protects your bid. */
export type Power = 'cifte' | 'kalkan';
export const POWERS_BY_LEVEL: Power[][] = [[], ['cifte'], ['cifte', 'kalkan']];

/** The reveal opens one card at a time, then the outcome stays up for a moment. */
export const FLIP_MS = 420;
export const VERDICT_MS = 2_400;
export function revealMs(players: number): number {
  return players * FLIP_MS + VERDICT_MS;
}
/** On the last turn everyone holds one card: it plays itself this long after the previous reveal. */
export const LAST_BID_MS = 8_000;
/** The last reveal stays on screen this much longer before the results. */
export const LAST_REVEAL_MS = 1_500;

export interface Reveal {
  turn: number;
  /** Prize card of this turn. */
  prize: number;
  /** Total value that was up for grabs (prize + carried pot). */
  value: number;
  bids: Record<PlayerId, number>;
  /** Who took it: the highest unique bidder (lowest for a curse), or null when nobody could. */
  winner: PlayerId | null;
  /** Powers played with the bids of this turn. */
  powers: Record<PlayerId, Power>;
  /** What the taker's score changed by (doubled by `cifte`); 0 when nobody took it. */
  gain: number;
}

export interface GizliTeklifState {
  players: PlayerId[];
  /** Remaining bid cards per player (public: everyone sees which cards are spent). */
  hands: Record<PlayerId, number[]>;
  /** Prize card on the table, or null once every prize has been revealed. */
  prize: number | null;
  /** Upcoming prizes. Only the host knows the order; the public copy is sorted. */
  deck: number[];
  /** Value carried over from turns where every bid tied. */
  pot: number;
  /** Sealed bids of this turn. Null in the public copy. */
  bids: Record<PlayerId, number> | null;
  /** Powers sealed with those bids. Null in the public copy. */
  armed: Record<PlayerId, Power> | null;
  /** Unused powers per player (public). */
  powers: Record<PlayerId, Power[]>;
  /** Who has already placed a sealed bid this turn (public). */
  ready: PlayerId[];
  scores: Record<PlayerId, number>;
  /** 1-based turn number. */
  turn: number;
  history: Reveal[];
  /** Bumped when sealed bids were lost (host hand-over) and must be placed again. */
  epoch: number;
  /** Host clock (ms) when the last turn plays itself, then when the last reveal ends. Null on the other turns. */
  until: number | null;
  done: boolean;
}

export interface GizliTeklifAction {
  card: number;
  /** Power played with this bid, if any. */
  power?: Power;
}

export function init(players: PlayerId[], rng: Rng, level = 0): GizliTeklifState {
  const [prize, ...deck] = shuffle(rng, PRIZES_BY_LEVEL[level] ?? PRIZES);
  const hand = Array.from({ length: HAND_SIZE }, (_, i) => i + 1);
  return {
    players: players.slice(),
    hands: Object.fromEntries(players.map((p) => [p, hand.slice()])),
    prize,
    deck,
    pot: 0,
    bids: {},
    armed: {},
    powers: Object.fromEntries(players.map((p) => [p, (POWERS_BY_LEVEL[level] ?? []).slice()])),
    ready: [],
    scores: Object.fromEntries(players.map((p) => [p, 0])),
    turn: 1,
    history: [],
    epoch: 0,
    until: null,
    done: false,
  };
}

/** A bid is cancelled when someone else played the same card. A shield keeps it alive, unless both have one. */
export function isClash(id: PlayerId, bids: Record<PlayerId, number>, powers: Record<PlayerId, Power> = {}): boolean {
  const shielded = powers[id] === 'kalkan';
  return Object.keys(bids).some((o) => o !== id && bids[o] === bids[id] && (!shielded || powers[o] === 'kalkan'));
}

/**
 * Who takes the prize: the highest bid that was not cancelled. A curse (negative
 * value) goes to the lowest such bid instead, and a shield turns it away.
 */
export function takerOf(bids: Record<PlayerId, number>, powers: Record<PlayerId, Power>, value: number): PlayerId | null {
  const curse = value < 0;
  let best: PlayerId | null = null;
  for (const [id, v] of Object.entries(bids)) {
    if (isClash(id, bids, powers) || (curse && powers[id] === 'kalkan')) continue;
    if (best === null || (curse ? v < bids[best] : v > bids[best])) best = id;
  }
  return best;
}

function resolve(state: GizliTeklifState, bids: Record<PlayerId, number>, now: number): GizliTeklifState {
  const armed = state.armed ?? {};
  const prize = state.prize!;
  const value = prize + state.pot;
  const winner = takerOf(bids, armed, value);
  const gain = winner ? value * (armed[winner] === 'cifte' ? 2 : 1) : 0;
  const scores = { ...state.scores };
  if (winner) scores[winner] += gain;
  const hands = Object.fromEntries(
    state.players.map((p) => [p, state.hands[p].filter((c) => c !== bids[p])]),
  );
  const powers = Object.fromEntries(
    state.players.map((p) => [p, state.powers[p].filter((x) => x !== armed[p])]),
  );
  const history = [...state.history, { turn: state.turn, prize, value, bids, winner, powers: armed, gain }];
  const [next = null, ...deck] = state.deck;
  const over = next === null;
  const reveal = revealMs(state.players.length);
  return {
    ...state,
    hands,
    powers,
    scores,
    history,
    prize: next,
    deck,
    pot: winner || over ? 0 : value,
    bids: {},
    armed: {},
    ready: [],
    turn: over ? state.turn : state.turn + 1,
    until: over ? now + reveal + LAST_REVEAL_MS : deck.length === 0 ? now + reveal + LAST_BID_MS : null,
  };
}

/** Times the ending: the last cards play themselves, then the last reveal stays up for a moment. */
export function tick(state: GizliTeklifState, now: number): GizliTeklifState {
  if (state.done || state.until === null) return state;
  // A new host's clock may run behind the old one's: never wait longer than a full turn.
  const longest = now + revealMs(state.players.length) + LAST_BID_MS;
  if (state.until > longest) return { ...state, until: longest };
  if (now < state.until) return state;
  if (state.prize === null) return { ...state, until: null, done: true };
  return resolve(state, Object.fromEntries(state.players.map((p) => [p, state.hands[p][0]])), now);
}

export function act(state: GizliTeklifState, playerId: PlayerId, action: GizliTeklifAction, now: number): GizliTeklifState | null {
  if (state.prize === null || state.bids === null || state.armed === null || !state.players.includes(playerId)) return null;
  const card = action?.card;
  if (!Number.isInteger(card) || !state.hands[playerId].includes(card)) return null;
  const power = action.power;
  if (power !== undefined) {
    if (!state.powers[playerId].includes(power)) return null;
    // Doubling a curse (or nothing) would only be a trap.
    if (power === 'cifte' && state.prize + state.pot <= 0) return null;
  }
  if (state.bids[playerId] === card && state.armed[playerId] === power) return null;
  const bids = { ...state.bids, [playerId]: card };
  const { [playerId]: _old, ...others } = state.armed;
  const armed = power ? { ...others, [playerId]: power } : others;
  const ready = state.ready.includes(playerId) ? state.ready : [...state.ready, playerId];
  if (state.players.every((p) => bids[p] !== undefined)) return resolve({ ...state, armed }, bids, now);
  return { ...state, bids, armed, ready };
}

export function publicView(state: GizliTeklifState): GizliTeklifState {
  return { ...state, bids: null, armed: null, deck: state.deck.slice().sort((a, b) => a - b) };
}

/** Sealed bids are gone with the old host: everyone bids again this turn. */
export function restore(state: GizliTeklifState): GizliTeklifState {
  if (state.bids !== null) return state;
  // Order is no longer secret either way; any fixed order keeps the game going.
  const rng = createRng(state.turn * 7919 + state.pot * 131 + state.epoch);
  return { ...state, bids: {}, armed: {}, ready: [], deck: shuffle(rng, state.deck), epoch: state.epoch + 1 };
}

export function standings(state: GizliTeklifState): PlayerId[][] {
  const sorted = state.players.slice().sort((a, b) => state.scores[b] - state.scores[a]);
  const groups: PlayerId[][] = [];
  for (const id of sorted) {
    const last = groups[groups.length - 1];
    if (last && state.scores[last[0]] === state.scores[id]) last.push(id);
    else groups.push([id]);
  }
  return groups;
}

export function result(state: GizliTeklifState): GameResult | null {
  if (!state.done) return null;
  const ranking = standings(state);
  const top = state.scores[ranking[0][0]];
  const summary =
    ranking[0].length > 1 ? `${top} puanla berabere bitti.` : `Kazanan ${top} puan topladı.`;
  return { ranking, scores: { ...state.scores }, summary };
}

export interface Highlight {
  icon: string;
  title: string;
  players: PlayerId[];
  text: string;
}

/** Moments worth talking about after the game, for the end screen. */
export function highlights(state: GizliTeklifState): Highlight[] {
  const out: Highlight[] = [];
  const wins = state.history.filter((h) => h.winner && h.gain > 0);
  const card = (h: Reveal) => h.bids[h.winner!];
  const top = wins.reduce<Reveal | null>((a, h) => (!a || h.gain > a.gain ? h : a), null);
  if (top) out.push({ icon: '💰', title: 'En büyük vurgun', players: [top.winner!], text: `${card(top)} kartıyla +${top.gain}` });
  const cheap = wins.reduce<Reveal | null>((a, h) => (!a || h.gain - card(h) > a.gain - card(a) ? h : a), null);
  if (cheap && cheap !== top && cheap.gain > card(cheap))
    out.push({ icon: '🎯', title: 'En ucuz kapış', players: [cheap.winner!], text: `${cheap.gain} puanı ${card(cheap)} kartıyla aldı` });
  const most = (icon: string, title: string, min: number, count: (p: PlayerId) => number, text: (n: number) => string) => {
    const n = Math.max(...state.players.map(count));
    if (n >= min) out.push({ icon, title, players: state.players.filter((p) => count(p) === n), text: text(n) });
  };
  most('💥', 'Çakışma kralı', 2, (p) => state.history.filter((h) => isClash(p, h.bids, h.powers)).length, (n) => `${n} teklifi iptal oldu`);
  most('💀', 'Lanet mıknatısı', 1, (p) => -state.history.reduce((sum, h) => sum + (h.winner === p ? Math.min(0, h.gain) : 0), 0), (n) => `lanetlerden −${n} puan`);
  return out;
}
