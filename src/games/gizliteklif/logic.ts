import { createRng, shuffle, type Rng } from '../../core/rng';
import type { GameResult, PlayerId } from '../../core/types';

/** Every player holds the bid cards 1..HAND_SIZE; there are as many prizes as cards. */
export const HAND_SIZE = 10;
export const PRIZES = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

export interface Reveal {
  turn: number;
  /** Prize card of this turn. */
  prize: number;
  /** Total value that was up for grabs (prize + carried pot). */
  value: number;
  bids: Record<PlayerId, number>;
  /** Highest unique bidder, or null when every bid was tied. */
  winner: PlayerId | null;
}

export interface GizliTeklifState {
  players: PlayerId[];
  /** Remaining bid cards per player (public: everyone sees which cards are spent). */
  hands: Record<PlayerId, number[]>;
  /** Prize card on the table, or null once the game is over. */
  prize: number | null;
  /** Upcoming prizes. Only the host knows the order; the public copy is sorted. */
  deck: number[];
  /** Value carried over from turns where every bid tied. */
  pot: number;
  /** Sealed bids of this turn. Null in the public copy. */
  bids: Record<PlayerId, number> | null;
  /** Who has already placed a sealed bid this turn (public). */
  ready: PlayerId[];
  scores: Record<PlayerId, number>;
  /** 1-based turn number. */
  turn: number;
  history: Reveal[];
  /** Bumped when sealed bids were lost (host hand-over) and must be placed again. */
  epoch: number;
  done: boolean;
}

export interface GizliTeklifAction {
  card: number;
}

export function init(players: PlayerId[], rng: Rng): GizliTeklifState {
  const [prize, ...deck] = shuffle(rng, PRIZES);
  const hand = Array.from({ length: HAND_SIZE }, (_, i) => i + 1);
  return {
    players: players.slice(),
    hands: Object.fromEntries(players.map((p) => [p, hand.slice()])),
    prize,
    deck,
    pot: 0,
    bids: {},
    ready: [],
    scores: Object.fromEntries(players.map((p) => [p, 0])),
    turn: 1,
    history: [],
    epoch: 0,
    done: false,
  };
}

/** Highest bid that nobody else played, with its bidder. */
export function highestUnique(bids: Record<PlayerId, number>): PlayerId | null {
  const count = new Map<number, number>();
  for (const v of Object.values(bids)) count.set(v, (count.get(v) ?? 0) + 1);
  let best: PlayerId | null = null;
  for (const [id, v] of Object.entries(bids)) {
    if (count.get(v) === 1 && (best === null || v > bids[best])) best = id;
  }
  return best;
}

function resolve(state: GizliTeklifState, bids: Record<PlayerId, number>): GizliTeklifState {
  const prize = state.prize!;
  const value = prize + state.pot;
  const winner = highestUnique(bids);
  const scores = { ...state.scores };
  if (winner) scores[winner] += value;
  const hands = Object.fromEntries(
    state.players.map((p) => [p, state.hands[p].filter((c) => c !== bids[p])]),
  );
  const history = [...state.history, { turn: state.turn, prize, value, bids, winner }];
  const [next = null, ...deck] = state.deck;
  const done = next === null;
  let s: GizliTeklifState = {
    ...state,
    hands,
    scores,
    history,
    prize: next,
    deck,
    pot: winner || done ? 0 : value,
    bids: {},
    ready: [],
    turn: done ? state.turn : state.turn + 1,
    done,
  };
  // Last card in every hand: nothing left to decide, play it automatically.
  if (!done && state.players.every((p) => hands[p].length === 1)) {
    s = resolve(s, Object.fromEntries(state.players.map((p) => [p, hands[p][0]])));
  }
  return s;
}

export function act(state: GizliTeklifState, playerId: PlayerId, action: GizliTeklifAction): GizliTeklifState | null {
  if (state.done || state.bids === null || !state.players.includes(playerId)) return null;
  const card = action?.card;
  if (!Number.isInteger(card) || !state.hands[playerId].includes(card)) return null;
  if (state.bids[playerId] === card) return null;
  const bids = { ...state.bids, [playerId]: card };
  const ready = state.ready.includes(playerId) ? state.ready : [...state.ready, playerId];
  if (state.players.every((p) => bids[p] !== undefined)) return resolve(state, bids);
  return { ...state, bids, ready };
}

export function publicView(state: GizliTeklifState): GizliTeklifState {
  return { ...state, bids: null, deck: state.deck.slice().sort((a, b) => a - b) };
}

/** Sealed bids are gone with the old host: everyone bids again this turn. */
export function restore(state: GizliTeklifState): GizliTeklifState {
  if (state.bids !== null) return state;
  // Order is no longer secret either way; any fixed order keeps the game going.
  const rng = createRng(state.turn * 7919 + state.pot * 131 + state.epoch);
  return { ...state, bids: {}, ready: [], deck: shuffle(rng, state.deck), epoch: state.epoch + 1 };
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
