import type { GameDefinition, PlayerId } from './types';

/**
 * Whose move a running game waits for, as far as its public state tells:
 * `waitingOn`, or the `turn` field that the turn-based games share (a player,
 * or a place in `seats`). [] when nobody in particular is to move.
 */
export function playersToMove(game: GameDefinition, state: unknown): PlayerId[] {
  if (game.kind !== 'versus' || !state || typeof state !== 'object') return [];
  if (game.waitingOn) return game.waitingOn(state);
  const s = state as { turn?: unknown; seats?: unknown; over?: unknown; phase?: unknown };
  if (typeof s.turn === 'string') return [s.turn];
  if (typeof s.turn !== 'number' || !Array.isArray(s.seats) || s.over === true || (s.phase !== undefined && s.phase !== 'play')) return [];
  const id: unknown = s.seats[s.turn];
  return typeof id === 'string' ? [id] : [];
}
