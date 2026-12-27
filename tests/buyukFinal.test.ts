import { describe, expect, it } from 'vitest';
import {
  createRoomState,
  finishRound,
  nextTournamentGame,
  rerollTournamentGame,
  startTournament,
  syncPlayers,
  tournamentTick,
  type RoomState,
} from '../src/core/roomState';
import { TOURNAMENT_BREAK_MS } from '../src/core/tournament';
import { findGame } from '../src/games/registry';

const peers = ['a', 'b'].map((id, i) => ({ id, name: id, joinedAt: i + 1 }));
const room = () => syncPlayers(createRoomState('X', peers[0], 'hedef'), peers, 1);
const finish = (s: RoomState) => finishRound(s, { ranking: [['a'], ['b']], scores: { a: 10, b: 5 } });
const opts = { picked: true };

describe('büyük final', () => {
  it('announces the last game in the break and pays it 1.5 times', () => {
    let s = startTournament(room(), ['hedef', 'hizhesap', 'refleks'], findGame, 1, 0, [], opts);
    s = finish(nextTournamentGame(s, findGame, 1, 0));
    expect(s.round!.points).toEqual({ a: 10, b: 4 });
    s = tournamentTick(s, findGame, () => 1, 10);
    expect(s.tournament!.finale).toBe(false);
    s = finish(tournamentTick(s, findGame, () => 1, 10 + TOURNAMENT_BREAK_MS));
    expect(s.round!.weight).toBe(1);
    s = tournamentTick(s, findGame, () => 1, 20);
    expect(s.tournament!.finale).toBe(true);
    s = tournamentTick(s, findGame, () => 1, 20 + TOURNAMENT_BREAK_MS);
    expect(s.round).toMatchObject({ finale: true, weight: 1.5, gameId: 'refleks' });
    s = finish(s);
    expect(s.tournament!.points).toEqual({ a: 35, b: 14 });
  });

  it('two games have no finale', () => {
    let s = startTournament(room(), ['hedef', 'hizhesap'], findGame, 1, 0, [], opts);
    s = finish(nextTournamentGame(s, findGame, 1, 0));
    s = nextTournamentGame(s, findGame, 1, 0);
    expect(s.round!.finale).toBeUndefined();
    expect(s.round!.weight).toBe(1);
  });

  it('follows the host skipping games: the one left becomes the finale', () => {
    let s = startTournament(room(), ['hedef', 'hizhesap', 'refleks', 'kule'], findGame, 1, 0, [], opts);
    s = finish(nextTournamentGame(s, findGame, 1, 0));
    s = finish(nextTournamentGame(s, findGame, 1, 0));
    s = tournamentTick(s, findGame, () => 1, 10);
    expect(s.tournament).toMatchObject({ nextGameId: 'refleks', finale: false });
    s = rerollTournamentGame(s, findGame, 1, 20);
    expect(s.tournament).toMatchObject({ nextGameId: 'kule', finale: true });
  });
});
