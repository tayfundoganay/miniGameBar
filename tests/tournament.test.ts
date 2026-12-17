import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RoomController } from '../src/core/room';
import { createRng } from '../src/core/rng';
import {
  TOURNAMENT_BREAK_MS,
  drawLineup,
  estimateGameSec,
  estimateTournamentSec,
  fitsEveryone,
  formatDuration,
  standings,
  tournamentPoints,
  type Tournament,
} from '../src/core/tournament';
import { GAMES, findGame } from '../src/games/registry';
import { MemoryTransport } from '../src/net/memoryTransport';

describe('tournament points', () => {
  it('gives the winner 10 and last place 1, whatever the player count', () => {
    expect(tournamentPoints([['a'], ['b']])).toEqual({ a: 10, b: 1 });
    expect(tournamentPoints([['a'], ['b'], ['c']])).toEqual({ a: 10, b: 6, c: 1 });
    expect(tournamentPoints([['a'], ['b'], ['c'], ['d']])).toEqual({ a: 10, b: 7, c: 4, d: 1 });
    expect(tournamentPoints([['solo']])).toEqual({ solo: 10 });
  });

  it('lets tied players share the better place', () => {
    expect(tournamentPoints([['a', 'b'], ['c']])).toEqual({ a: 10, b: 10, c: 1 });
    expect(tournamentPoints([['a'], ['b', 'c'], ['d']])).toEqual({ a: 10, b: 7, c: 7, d: 1 });
    expect(tournamentPoints([['a', 'b']])).toEqual({ a: 10, b: 10 });
  });

  it('sorts standings with ties grouped', () => {
    const t: Tournament = { gameIds: [], index: 0, points: { a: 12, b: 20, c: 12 }, history: [], startedAt: 0 };
    expect(standings(t, ['a', 'b', 'c', 'd'])).toEqual([['b'], ['a', 'c'], ['d']]);
  });
});

describe('tournament estimate', () => {
  it('has a length for every game', () => {
    for (const g of GAMES) {
      const sec = estimateGameSec(g, 1);
      expect(sec, g.id).toBeGreaterThan(20);
      if (g.kind === 'versus') expect(g.minutes, `${g.id} needs minutes`).toBeGreaterThan(0);
    }
  });

  it('adds game lengths and breaks', () => {
    const games = [findGame('hedef')!, findGame('dortle')!];
    const sec = estimateTournamentSec(games, () => 1);
    expect(sec).toBe(30 + 6 + 4 * 60 + (2 * TOURNAMENT_BREAK_MS) / 1000);
  });

  it('formats durations', () => {
    expect(formatDuration(40)).toBe('~40 sn');
    expect(formatDuration(12 * 60 + 10)).toBe('~12 dk');
    expect(formatDuration(65 * 60)).toBe('~1 sa 5 dk');
    expect(formatDuration(120 * 60)).toBe('~2 sa');
  });

  it('draws distinct games and checks who fits', () => {
    const lineup = drawLineup(GAMES, 5, createRng(7));
    expect(lineup).toHaveLength(5);
    expect(new Set(lineup.map((g) => g.id)).size).toBe(5);
    expect(drawLineup(GAMES.slice(0, 3), 10, createRng(1))).toHaveLength(3);
    expect(fitsEveryone(findGame('dortle')!, 2)).toBe(true);
    expect(fitsEveryone(findGame('dortle')!, 3)).toBe(false);
    expect(fitsEveryone(findGame('kostebek')!, 2)).toBe(false);
  });
});

let transport: MemoryTransport;
let clock = 1_000_000;

async function join(id: string) {
  clock += 10;
  const me = { id, name: id.toUpperCase(), joinedAt: clock };
  const link = await transport.connect('ABCD', me);
  return new RoomController(link, me, 'ABCD', { games: GAMES, now: () => Date.now(), seed: () => 42, settleMs: 50 });
}
const settle = (ms = 100) => vi.advanceTimersByTimeAsync(ms);

describe('tournament in a room', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    transport = new MemoryTransport();
  });
  afterEach(() => vi.useRealTimers());

  async function race(rooms: RoomController[], scores: number[]) {
    const id = rooms[0].getState()!.round!.id;
    rooms.forEach((r, i) => r.sendAction({ t: 'score', roundId: id, score: scores[i], done: true }));
    await settle(20);
  }

  it('plays the lineup back to back and ends on the final table', async () => {
    const a = await join('a');
    await settle();
    const b = await join('b');
    const c = await join('c');
    await settle();

    a.startTournament(['hizhesap', 'kostebek', 'refleks']);
    await settle();
    let s = b.getState()!;
    expect(s.phase).toBe('playing');
    expect(s.round!.gameId).toBe('hizhesap');
    expect(s.tournament!.index).toBe(0);

    await race([a, b, c], [3, 9, 9]);
    s = c.getState()!;
    expect(s.phase).toBe('results');
    expect(s.tournament!.points).toEqual({ b: 10, c: 10, a: 1 });

    // Guests cannot move the tournament on; the host's break does.
    b.nextTournamentGame();
    await settle(TOURNAMENT_BREAK_MS - 1000);
    expect(a.getState()!.phase).toBe('results');
    await settle(1500);
    s = b.getState()!;
    expect(s.phase).toBe('playing');
    expect(s.round!.gameId).toBe('kostebek');

    // The host skips Köstebek: no points, then straight on after the break.
    a.skipTournamentGame();
    await settle();
    expect(b.getState()!.phase).toBe('results');
    a.nextTournamentGame();
    await settle();
    s = b.getState()!;
    expect(s.round!.gameId).toBe('refleks');
    expect(s.tournament!.history).toHaveLength(1);

    await race([a, b, c], [5, 1, 2]);
    await settle(TOURNAMENT_BREAK_MS + 500);
    s = c.getState()!;
    expect(s.phase).toBe('final');
    expect(s.tournament!.points).toEqual({ a: 11, b: 11, c: 16 });
    expect(s.tournament!.history.map((h) => h.gameId)).toEqual(['hizhesap', 'refleks']);

    a.backToLobby();
    await settle();
    expect(b.getState()!.phase).toBe('lobby');
    expect(b.getState()!.tournament).toBeNull();
  });

  it('skips games that cannot be played with the players online', async () => {
    const a = await join('a');
    await settle();
    const b = await join('b');
    await settle();
    // Köstebek needs 3 players: the tournament starts with the next game.
    a.startTournament(['kostebek', 'hedef']);
    await settle();
    expect(b.getState()!.round!.gameId).toBe('hedef');
    expect(b.getState()!.round!.tournamentGame).toBe(1);
    // Single-game start is ignored while a tournament runs.
    await race([a, b], [1, 2]);
    a.start();
    await settle();
    expect(a.getState()!.phase).toBe('results');
    a.endTournament();
    await settle();
    expect(b.getState()!.phase).toBe('final');
    expect(b.getState()!.tournament!.points).toEqual({ b: 10, a: 1 });
  });

  it('needs at least two games', async () => {
    const a = await join('a');
    await settle();
    a.startTournament(['hizhesap']);
    await settle();
    expect(a.getState()!.phase).toBe('lobby');
  });
});
