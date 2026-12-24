import { describe, expect, it } from 'vitest';
import {
  applyClientAction,
  createRoomState,
  nextTournamentGame,
  rerollTournamentGame,
  skipTournamentGame,
  startSurvival,
  survivalProblem,
  syncPlayers,
  tournamentTick,
  type RoomState,
} from '../src/core/roomState';
import { survivalLevel, survivalPool, survivalStandings } from '../src/core/tournament';
import { levelFor, raceDuration, type RaceGame } from '../src/core/types';
import { GAMES, findGame } from '../src/games/registry';

const peers = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `P${i}`, joinedAt: i }));
const pool = GAMES.map((g) => g.id);
let seed = 1;
const room = (n: number) => syncPlayers(createRoomState('ABCD', peers(1)[0], 'dortle'), peers(n), 0);
const start = (n: number) => nextTournamentGame(startSurvival(room(n), pool, findGame, 7, 0), findGame, ++seed, 0);
/** Everyone in the round finishes with the given score. */
function play(s: RoomState, score: (id: string) => number): RoomState {
  const game = findGame(s.round!.gameId)!;
  for (const id of s.round!.participants) s = applyClientAction(s, game, id, { t: 'score', roundId: s.round!.id, score: score(id), done: true }) ?? s;
  expect(s.phase).toBe('results');
  return s;
}
const next = (s: RoomState) => {
  s = tournamentTick(s, findGame, () => ++seed, 1000);
  return nextTournamentGame(s, findGame, ++seed, 2000);
};
const byNumber = (id: string) => 1 + Number(id.slice(1));

describe('son kalan', () => {
  it('needs three players and only short races', () => {
    expect(survivalProblem(room(2))).toBeTruthy();
    const two = room(2);
    expect(startSurvival(two, pool, findGame, 1, 0)).toBe(two);
    expect(survivalPool(GAMES).length).toBeGreaterThan(10);
    for (const g of survivalPool(GAMES)) expect(raceDuration(g as RaceGame, 2)).toBeLessThanOrEqual(120);
  });

  it('gets harder: Usta, Efsane, then Kâbus for the last two', () => {
    expect([5, 4, 3, 2].map((a) => survivalLevel(5, a))).toEqual([1, 1, 2, 3]);
    expect([3, 2].map((a) => survivalLevel(3, a))).toEqual([1, 3]);
  });

  it('drops the last player every round until one is left', () => {
    let s = start(5);
    const seen: string[] = [];
    for (let left = 5; left > 1; left--) {
      expect(s.phase).toBe('playing');
      expect(s.round!.participants).toHaveLength(left);
      expect(s.round!.level).toBe(levelFor(findGame(s.round!.gameId)!, survivalLevel(5, left)));
      seen.push(s.round!.gameId);
      if (left === 2) expect(s.round!.level).toBe(3);
      s = play(s, byNumber);
      expect(s.tournament!.survival!.alive).toHaveLength(left - 1);
      s = next(s);
    }
    expect(new Set(seen).size).toBe(4);
    expect(s.phase).toBe('final');
    expect(survivalStandings(s.tournament!.survival!)).toEqual([['p4'], ['p3'], ['p2'], ['p1'], ['p0']]);
  });

  it('nobody goes out when all tie or the game is skipped; players tied for last go together', () => {
    let s = play(start(4), () => 5);
    expect(s.tournament!.survival!.alive).toHaveLength(4);
    s = skipTournamentGame(next(s));
    expect(s.tournament!.survival!.alive).toHaveLength(4);
    s = play(next(s), (id) => (byNumber(id) > 2 ? 9 : 1));
    expect(s.tournament!.survival!.alive.slice().sort()).toEqual(['p2', 'p3']);
  });

  it('ends as a shared win after three games without a loser', () => {
    let s = start(3);
    for (let i = 0; i < 3; i++) s = next(play(s, () => 0));
    expect(s.phase).toBe('final');
    expect(survivalStandings(s.tournament!.survival!)[0]).toHaveLength(3);
  });

  it('a player who left during the break is out; someone new only watches', () => {
    let s = play(start(4), byNumber); // p0 out
    s = tournamentTick(s, findGame, () => 3, 1000);
    s = syncPlayers(s, [...peers(4).slice(0, 3), { id: 'x', name: 'X', joinedAt: 9 }], 1500);
    s = nextTournamentGame(s, findGame, 4, 2000);
    expect(s.round!.participants.slice().sort()).toEqual(['p1', 'p2']);
    expect(s.round!.level).toBe(3);
    s = next(play(s, byNumber));
    expect(survivalStandings(s.tournament!.survival!)).toEqual([['p2'], ['p1'], ['p3'], ['p0']]);
  });

  it('the host can swap the announced race', () => {
    let s = tournamentTick(play(start(4), byNumber), findGame, () => 3, 1000);
    const was = s.tournament!.nextGameId;
    s = rerollTournamentGame(s, findGame, 5, 1100);
    expect(s.tournament!.nextGameId).toBeTruthy();
    expect(s.tournament!.nextGameId).not.toBe(was);
  });
});
