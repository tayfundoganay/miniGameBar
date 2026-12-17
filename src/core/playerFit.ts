import type { GameDefinition } from './types';

/**
 * How a game fits the number of people online in the room:
 * - `uygun`: min <= count <= max, everyone plays.
 * - `fazla`: count > max, the game can start but some people watch.
 * - `eksik`: count < min, the game cannot start yet.
 */
export type PlayerFit = 'uygun' | 'fazla' | 'eksik';

export function playerFit(game: Pick<GameDefinition, 'minPlayers' | 'maxPlayers'>, count: number): PlayerFit {
  if (count < game.minPlayers) return 'eksik';
  if (count > game.maxPlayers) return 'fazla';
  return 'uygun';
}

const RANK: Record<PlayerFit, number> = { uygun: 0, fazla: 1, eksik: 2 };

/**
 * Games playable with `count` people first, then those that need more people
 * (fewest missing first). Otherwise keeps the given order, so the list only
 * moves when the head count changes.
 */
export function sortByPlayerFit<G extends Pick<GameDefinition, 'minPlayers' | 'maxPlayers'>>(games: readonly G[], count: number): G[] {
  return games
    .map((g, i) => ({ g, i, fit: playerFit(g, count) }))
    .sort((a, b) => {
      const r = RANK[a.fit] - RANK[b.fit];
      if (r) return r;
      if (a.fit === 'eksik') {
        const m = a.g.minPlayers - b.g.minPlayers;
        if (m) return m;
      }
      return a.i - b.i;
    })
    .map((x) => x.g);
}
