import { describe, expect, it } from 'vitest';
import { createRng } from '../src/core/rng';
import { playersToMove } from '../src/core/turn';
import type { VersusGame } from '../src/core/types';
import { GAMES } from '../src/games/registry';

const NOW = 1_000_000;
const ids = ['a', 'b', 'c', 'd'];

/** The game's public state right after it starts. */
function opening(g: VersusGame) {
  const seats = ids.slice(0, Math.max(g.minPlayers, 2));
  const s = g.initTeams && g.teams ? g.initTeams([[seats[0], seats[2]], [seats[1], seats[3]]], createRng(7), 1, NOW) : g.init(seats, createRng(7), 1, NOW);
  return g.hidden ? g.hidden.publicView(s) : s;
}

describe('playersToMove', () => {
  const versus = GAMES.filter((g) => g.kind === 'versus');

  it('names only seated players, in every game', () => {
    for (const g of versus) for (const id of playersToMove(g, opening(g))) expect(ids, g.id).toContain(id);
  });

  it('names one player in the games played in turns', () => {
    const inTurns = versus.filter((g) => playersToMove(g, opening(g)).length === 1).map((g) => g.id);
    expect(inTurns).toEqual(expect.arrayContaining(['dortle', 'mangala', 'batak', 'okey', 'pisyedili', 'bahce', 'terazi']));
  });

  it('names nobody in races', () => {
    for (const g of GAMES.filter((x) => x.kind === 'race')) expect(playersToMove(g, undefined)).toEqual([]);
  });
});
