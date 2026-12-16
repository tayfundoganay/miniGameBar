import type { GameDefinition } from '../core/types';
import { dortle } from './dortle';
import { gizliTeklif } from './gizliteklif';
import { hizHesap } from './hizhesap';

/** Every playable game. Add a new game by appending its definition here. */
export const GAMES: GameDefinition[] = [dortle, hizHesap, gizliTeklif];

export function findGame(id: string | undefined): GameDefinition | undefined {
  return GAMES.find((g) => g.id === id);
}
