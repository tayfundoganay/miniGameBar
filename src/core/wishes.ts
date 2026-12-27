import type { RoomState } from './roomState';
import type { Player, PlayerId } from './types';

/** Games one player can ask for at a time; asking for more drops their oldest. */
export const MAX_WISHES = 5;

/** A player asks for a game ("bunu oynayalım"), or takes it back. */
export function setWish(state: RoomState, id: PlayerId, gameId: string, on: boolean): RoomState {
  if (!state.players.some((p) => p.id === id)) return state;
  const mine = state.wishes?.[id] ?? [];
  if (mine.includes(gameId) === on) return state;
  const next = on ? [...mine, gameId].slice(-MAX_WISHES) : mine.filter((g) => g !== gameId);
  return { ...state, wishes: { ...state.wishes, [id]: next }, v: state.v + 1 };
}

/** The game is being played now: nobody has to ask for it any more. */
export function withoutGame(wishes: RoomState['wishes'], gameId: string): RoomState['wishes'] {
  return wishes && Object.fromEntries(Object.entries(wishes).map(([id, games]) => [id, games.filter((g) => g !== gameId)]));
}

/** Who in the room wants this game now. */
export function wishersOf(state: RoomState, gameId: string): Player[] {
  return state.players.filter((p) => p.connected && state.wishes?.[p.id]?.includes(gameId));
}

export interface Wish {
  gameId: string;
  by: Player[];
}

/** Every game someone in the room asked for, the most wanted first. */
export function wishList(state: RoomState): Wish[] {
  const ids = new Set(state.players.flatMap((p) => state.wishes?.[p.id] ?? []));
  return [...ids]
    .map((gameId) => ({ gameId, by: wishersOf(state, gameId) }))
    .filter((w) => w.by.length > 0)
    .sort((a, b) => b.by.length - a.by.length);
}
