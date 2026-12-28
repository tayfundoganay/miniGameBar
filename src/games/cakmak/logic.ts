import { shuffle, type Rng } from '../../core/rng';
import type { PlayerId } from '../../core/types';
import { restoreWith, start, type AramizdaState, type Deck } from '../aramizda/logic';
import { FIRE, HOT, WARM } from './questions';

/** Çakmak: Aramızda Kim's rules with bolder questions that get hotter as the game goes on. */

export const CAKMAK: Deck = {
  id: 'cakmak',
  draw: (rng, fresh) => [
    ...fresh(shuffle(rng, WARM)).slice(0, 3),
    ...fresh(shuffle(rng, HOT)).slice(0, 4),
    ...fresh(shuffle(rng, FIRE)).slice(0, 3),
  ],
};

export const init = (players: PlayerId[], rng: Rng, _level = 1, now = 0): AramizdaState => start(CAKMAK, players, rng, now);
export const restore = (pub: AramizdaState): AramizdaState => restoreWith(CAKMAK, pub);
