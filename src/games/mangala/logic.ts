import type { GameResult, PlayerId } from '../../core/types';

/**
 * Board layout (counter-clockwise sowing):
 *   0..5   seat 0 pits (left to right from seat 0's view), 6 = seat 0 store
 *   7..12  seat 1 pits, 13 = seat 1 store
 * Pit i of seat 0 faces pit 12 - i of seat 1.
 */
export const PITS = 6;
export const STONES = 4;
export const STORE = [6, 13] as const;

export interface MangalaState {
  seats: PlayerId[];
  board: number[];
  turn: number;
  over: boolean;
  /** Last move: the pit played and the pit where the last stone landed. */
  last: { from: number; to: number } | null;
  /** Short note about the last move, e.g. a capture. */
  note: string | null;
}

export interface MangalaAction {
  /** Pit index 0-5 on the player's own side. */
  pit: number;
}

export function init(seats: PlayerId[]): MangalaState {
  const board = Array(14).fill(STONES);
  board[STORE[0]] = 0;
  board[STORE[1]] = 0;
  return { seats: seats.slice(0, 2), board, turn: 0, over: false, last: null, note: null };
}

export const pitIndex = (seat: number, pit: number) => seat * 7 + pit;
export const ownsPit = (seat: number, idx: number) => idx >= seat * 7 && idx < seat * 7 + PITS;
export const opposite = (idx: number) => 12 - idx;
const sideTotal = (board: number[], seat: number) => board.slice(seat * 7, seat * 7 + PITS).reduce((a, b) => a + b, 0);

export function act(state: MangalaState, playerId: PlayerId, action: MangalaAction): MangalaState | null {
  if (state.over) return null;
  const seat = state.seats.indexOf(playerId);
  if (seat !== state.turn) return null;
  const pit = action?.pit;
  if (!Number.isInteger(pit) || pit < 0 || pit >= PITS) return null;
  const from = pitIndex(seat, pit);
  const board = state.board.slice();
  let stones = board[from];
  if (stones === 0) return null;

  board[from] = 0;
  let pos = from;
  if (stones === 1) {
    // A single stone moves to the next pit.
    pos = (pos + 1) % 14;
    board[pos]++;
  } else {
    // First stone goes back into the pit it was taken from.
    board[from]++;
    stones--;
    while (stones > 0) {
      pos = (pos + 1) % 14;
      if (pos === STORE[1 - seat]) continue;
      board[pos]++;
      stones--;
    }
  }

  let note: string | null = null;
  let again = false;
  const other = 1 - seat;
  if (pos === STORE[seat]) {
    again = true;
    note = 'Son taş hazineye: bir hamle daha!';
  } else if (ownsPit(other, pos) && board[pos] % 2 === 0) {
    note = `${board[pos]} taş çift oldu, hepsi alındı!`;
    board[STORE[seat]] += board[pos];
    board[pos] = 0;
  } else if (ownsPit(seat, pos) && board[pos] === 1 && board[opposite(pos)] > 0) {
    const taken = board[opposite(pos)] + 1;
    note = `Boş kuyu: karşıdaki taşlarla ${taken} taş alındı!`;
    board[STORE[seat]] += taken;
    board[pos] = 0;
    board[opposite(pos)] = 0;
  }

  let over = false;
  for (const s of [seat, other]) {
    if (sideTotal(board, s) === 0) {
      // Whoever runs out first takes the stones left on the other side.
      const rest = 1 - s;
      const left = sideTotal(board, rest);
      for (let i = 0; i < PITS; i++) board[pitIndex(rest, i)] = 0;
      board[STORE[s]] += left;
      if (left) note = `Taraf boşaldı: kalan ${left} taş da alındı.`;
      over = true;
      break;
    }
  }

  return { ...state, board, over, turn: over || again ? seat : other, last: { from, to: pos }, note };
}

export function result(state: MangalaState): GameResult | null {
  if (!state.over) return null;
  const [a, b] = [state.board[STORE[0]], state.board[STORE[1]]];
  const summary = `Hazineler: ${Math.max(a, b)} - ${Math.min(a, b)}`;
  const scores = { [state.seats[0]]: a, [state.seats[1]]: b };
  if (a === b) return { ranking: [state.seats.slice()], scores, summary };
  const winner = a > b ? 0 : 1;
  return { ranking: [[state.seats[winner]], [state.seats[1 - winner]]], scores, summary };
}
