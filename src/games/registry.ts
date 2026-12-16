import type { GameDefinition } from '../core/types';
import { dortle } from './dortle';
import { gizliTeklif } from './gizliteklif';
import { hafizaZinciri } from './hafizazinciri';
import { hizHesap } from './hizhesap';
import { kutu } from './kutu';
import { refleks } from './refleks';
import { renkTuzagi } from './renktuzagi';

/** Every playable game. Add a new game by appending its definition here. */
export const GAMES: GameDefinition[] = [dortle, kutu, gizliTeklif, hizHesap, refleks, renkTuzagi, hafizaZinciri];

export function findGame(id: string | undefined): GameDefinition | undefined {
  return GAMES.find((g) => g.id === id);
}
