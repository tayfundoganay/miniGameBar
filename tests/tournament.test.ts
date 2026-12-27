import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RoomController } from '../src/core/room';
import { createRng } from '../src/core/rng';
import {
  TOURNAMENT_BREAK_MS,
  drawLineup,
  drawLineupForTime,
  estimateGameSec,
  estimateTournamentSec,
  fitsEveryone,
  formatDuration,
  introDurationMs,
  standings,
  type Tournament,
} from '../src/core/tournament';
import { GAMES, findGame } from '../src/games/registry';
import { gamePoints } from '../src/core/scoring';
import { MemoryTransport } from '../src/net/memoryTransport';

describe('tournament points', () => {
  it('gives the winner 10, second 7 and last place 1, whatever the player count', () => {
    expect(gamePoints([['a'], ['b']])).toEqual({ a: 10, b: 1 });
    expect(gamePoints([['a'], ['b'], ['c']])).toEqual({ a: 10, b: 7, c: 1 });
    expect(gamePoints([['a'], ['b'], ['c'], ['d']])).toEqual({ a: 10, b: 7, c: 4, d: 1 });
    expect(gamePoints([['solo']])).toEqual({ solo: 10 });
  });

  it('lets tied players share the places they cover', () => {
    // A shared win is worth less than a clean one: (10 + 7) / 2.
    expect(gamePoints([['a', 'b'], ['c']])).toEqual({ a: 9, b: 9, c: 1 });
    // Tied for 2nd and 3rd of four: (7 + 4) / 2.
    expect(gamePoints([['a'], ['b', 'c'], ['d']])).toEqual({ a: 10, b: 6, c: 6, d: 1 });
    // A 2-player draw is half a win, not a win for both.
    expect(gamePoints([['a', 'b']])).toEqual({ a: 6, b: 6 });
  });

  it('sorts standings with ties grouped', () => {
    const t: Tournament = { gameIds: [], order: [], reserve: [], index: 0, points: { a: 12, b: 20, c: 12 }, history: [], startedAt: 0 };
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

  it('fills a time budget', () => {
    const lvl = () => 1;
    const cost = (ids: string[]) => estimateTournamentSec(ids.map((id) => findGame(id)!), lvl);
    const ten = drawLineupForTime(drawLineup(GAMES, GAMES.length, createRng(3)), 600, lvl);
    expect(ten.length).toBeGreaterThanOrEqual(2);
    expect(cost(ten.map((g) => g.id))).toBeLessThanOrEqual(600);
    const hour = drawLineupForTime(drawLineup(GAMES, GAMES.length, createRng(3)), 3600, lvl);
    expect(hour.length).toBeGreaterThan(ten.length);
    // Even a tiny budget makes a 2-game tournament, from the shortest games.
    const tiny = drawLineupForTime([findGame('karala')!, findGame('hedef')!, findGame('kervan')!], 60, lvl);
    expect(tiny.map((g) => g.id).sort()).toEqual(['hedef', 'karala']);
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
  return new RoomController(link, me, 'ABCD', { games: GAMES, now: () => Date.now(), seed: () => 42, settleMs: 50, stateGapMs: 0 });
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

  it('plays every game once in a random order and ends on the final table', async () => {
    const a = await join('a');
    await settle();
    const b = await join('b');
    const c = await join('c');
    await settle();

    const lineup = ['hizhesap', 'kostebek', 'refleks'];
    a.startTournament(lineup);
    await settle();
    // Opening screen first: everyone sees the games, no round yet.
    let s = b.getState()!;
    expect(s.phase).toBe('intro');
    expect(s.round).toBeNull();
    expect(s.tournament!.gameIds.slice().sort()).toEqual(lineup.slice().sort());
    await settle(introDurationMs(lineup.length) - 500);
    expect(b.getState()!.phase).toBe('intro');
    await settle(1000);
    s = b.getState()!;
    expect(s.phase).toBe('playing');
    expect(s.tournament!.order).toHaveLength(1);
    expect(lineup).toContain(s.round!.gameId);

    const played: string[] = [];
    const expected: Record<string, number> = { a: 0, b: 0, c: 0 };
    for (let n = 0; n < 3; n++) {
      s = a.getState()!;
      const gameId = s.round!.gameId;
      played.push(gameId);
      if (gameId === 'kostebek') {
        // The host skips it: no points.
        a.skipTournamentGame();
        await settle();
      } else {
        await race([a, b, c], [3, 9, 1]);
        // Score share: 1 + 6 × score / best. The third and last game is the finale (×1,5).
        const finale = n === 2;
        expected.b += finale ? 15 : 10;
        expected.a += finale ? 5 : 3;
        expected.c += finale ? 3 : 2;
      }
      expect(c.getState()!.phase).toBe('results');
      // During the break the next game is drawn and announced.
      await settle(500);
      const t = c.getState()!.tournament!;
      if (n < 2) expect(lineup.filter((id) => !played.includes(id))).toContain(t.nextGameId);
      else expect(t.nextGameId).toBeUndefined();
      // Guests cannot move the tournament on; the host's break does.
      b.nextTournamentGame();
      await settle(TOURNAMENT_BREAK_MS - 1500);
      expect(a.getState()!.phase).toBe('results');
      await settle(1500);
      if (n < 2) expect(b.getState()!.round!.gameId).toBe(t.nextGameId);
    }
    s = c.getState()!;
    expect(played.slice().sort()).toEqual(lineup.slice().sort());
    expect(s.phase).toBe('final');
    expect(s.tournament!.points).toEqual(expected);
    expect(s.tournament!.history).toHaveLength(2);

    a.backToLobby();
    await settle();
    expect(b.getState()!.phase).toBe('lobby');
    expect(b.getState()!.tournament).toBeNull();
  });

  it('multi-game mode plays the host-picked games in the given order', async () => {
    const a = await join('a');
    await settle();
    const b = await join('b');
    await settle();
    const lineup = ['yilan', 'kostebek', 'hedef', 'refleks'];
    a.startTournament(lineup, ['kule'], { picked: true, level: 2 });
    await settle();
    let t = b.getState()!.tournament!;
    expect(b.getState()!.phase).toBe('intro');
    expect(t.picked).toBe(true);
    expect(t.gameIds).toEqual(lineup);
    expect(t.reserve).toEqual([]);
    expect(t.level).toBe(2);
    await settle(introDurationMs(lineup.length) + 500);
    expect(b.getState()!.round!.gameId).toBe('yilan');
    // One level for every game, whatever the lobby setting.
    expect(b.getState()!.round!.level).toBe(2);
    await race([a, b], [1, 2]);
    await settle(500);
    // Köstebek needs 3 players, so the next one in the list comes up.
    expect(a.getState()!.tournament!.nextGameId).toBe('hedef');
    // Skipping the announced game moves on to the one after it.
    a.rerollTournamentGame();
    await settle();
    t = b.getState()!.tournament!;
    expect(t.nextGameId).toBe('refleks');
    expect(t.gameIds).toEqual(['yilan', 'kostebek', 'refleks']);
    a.nextTournamentGame();
    await settle();
    expect(b.getState()!.round!.gameId).toBe('refleks');
    expect(b.getState()!.round!.level).toBe(2);
    await race([a, b], [3, 1]);
    await settle(TOURNAMENT_BREAK_MS + 500);
    t = b.getState()!.tournament!;
    expect(b.getState()!.phase).toBe('final');
    expect(t.order).toEqual(['yilan', 'refleks']);
    expect(t.history.map((h) => h.gameId)).toEqual(['yilan', 'refleks']);
    // Back in the lobby, games use their own level again (default Usta).
    a.backToLobby();
    await settle();
    a.start();
    await settle();
    expect(b.getState()!.round!.level).toBe(1);
  });

  it('swaps an unwanted next game for a spare one', async () => {
    const a = await join('a');
    await settle();
    const b = await join('b');
    await settle();
    a.startTournament(['hedef', 'refleks', 'yilan'], ['kule']);
    await settle();
    // The host can cut the opening screen short.
    a.nextTournamentGame();
    await settle();
    expect(b.getState()!.phase).toBe('playing');
    await race([a, b], [1, 2]);
    await settle(500);
    const before = a.getState()!.tournament!;
    const vetoed = before.nextGameId!;
    expect(vetoed).toBeDefined();
    a.rerollTournamentGame();
    await settle();
    const t = b.getState()!.tournament!;
    expect(t.nextGameId).toBe('kule');
    expect(t.gameIds).not.toContain(vetoed);
    expect(t.gameIds).toHaveLength(3);
    expect(t.reserve).toEqual([]);
    // No spares left: the next veto picks another game of the lineup and the tournament gets shorter.
    a.rerollTournamentGame();
    await settle();
    const t2 = b.getState()!.tournament!;
    expect(t2.gameIds).toHaveLength(2);
    expect(t2.nextGameId).toBeDefined();
    expect(t2.nextGameId).not.toBe('kule');
    a.nextTournamentGame();
    await settle();
    expect(b.getState()!.round!.gameId).toBe(t2.nextGameId);
    // Only one game was left in the lineup: no veto possible during this break.
    await race([a, b], [1, 2]);
    await settle(500);
    expect(a.getState()!.tournament!.nextGameId).toBeUndefined();
  });

  it('skips games that cannot be played with the players online', async () => {
    const a = await join('a');
    await settle();
    const b = await join('b');
    await settle();
    // Köstebek needs 3 players: it never comes up.
    a.startTournament(['kostebek', 'hedef']);
    await settle(introDurationMs(2) + 500);
    expect(b.getState()!.round!.gameId).toBe('hedef');
    expect(b.getState()!.round!.tournamentGame).toBe(0);
    // Single-game start is ignored while a tournament runs.
    await race([a, b], [1, 2]);
    a.start();
    await settle();
    expect(a.getState()!.phase).toBe('results');
    await settle(TOURNAMENT_BREAK_MS + 500);
    expect(b.getState()!.phase).toBe('final');
    expect(b.getState()!.tournament!.points).toEqual({ b: 10, a: 4 });
  });

  it('can be ended early', async () => {
    const a = await join('a');
    await settle();
    const b = await join('b');
    await settle();
    a.startTournament(['hedef', 'refleks', 'yilan']);
    await settle(introDurationMs(3) + 500);
    a.endTournament();
    await settle();
    expect(b.getState()!.phase).toBe('final');
    expect(b.getState()!.tournament!.history).toEqual([]);
  });

  it('needs at least two games', async () => {
    const a = await join('a');
    await settle();
    a.startTournament(['hizhesap']);
    await settle();
    expect(a.getState()!.phase).toBe('lobby');
  });

  it('does not start when no game of the lineup can be played', async () => {
    const a = await join('a');
    await settle();
    const b = await join('b');
    await settle();
    const needThree = GAMES.filter((g) => g.minPlayers > 2).map((g) => g.id);
    expect(needThree.length).toBeGreaterThanOrEqual(2);
    a.startTournament(needThree.slice(0, 2));
    await settle();
    expect(b.getState()!.phase).toBe('lobby');
  });
});

describe('scoring weights', () => {
  it('weights games by type, difficulty and level', async () => {
    const { weightOf, categoryOf, gamePoints, formatWeight } = await import('../src/core/scoring');
    expect(categoryOf(findGame('hizhesap')!)).toBe('yaris');
    expect(categoryOf(findGame('dortle')!)).toBe('duello');
    // More than two seats and under 10 minutes: a party game, same factor as a duel.
    expect(categoryOf(findGame('pisyedili')!)).toBe('parti');
    expect(weightOf(findGame('pisyedili')!, 1).type).toBe(1.25);
    // Races of 3 minutes or more count for more than a 40-second one.
    expect(GAMES.filter((g) => categoryOf(g) === 'uzunyaris').map((g) => g.id).sort()).toEqual(['depo', 'taclar', 'zindan']);
    expect(weightOf(findGame('taclar')!, 1).total).toBe(1.75);
    expect(categoryOf(findGame('superxox')!)).toBe('duello');
    expect(categoryOf(findGame('kervan')!)).toBe('uzun');
    expect(categoryOf(findGame('karala')!)).toBe('uzun');
    expect(weightOf(findGame('hedef')!, 1).total).toBe(1);
    expect(weightOf(findGame('dortle')!).total).toBe(1.5);
    expect(weightOf(findGame('kervan')!, 2).total).toBe(2.52);
    expect(weightOf(findGame('kervan')!, 0).total).toBe(1.68);
    // Games without levels ignore the level.
    expect(weightOf(findGame('dortle')!, 2).total).toBe(1.5);
    expect(gamePoints([['a'], ['b'], ['c']], 1.5)).toEqual({ a: 15, b: 11, c: 2 });
    expect(formatWeight(1.25)).toBe('×1,25');
    // Every game: harder or longer never weighs less than an easy race.
    for (const g of GAMES) expect(weightOf(g, 1).total, g.id).toBeGreaterThanOrEqual(1);
  });

  it('uses the weight on the room leaderboard and in tournaments', async () => {
    vi.useFakeTimers();
    transport = new MemoryTransport();
    const a = await join('a');
    await settle();
    const b = await join('b');
    await settle();
    // Mayın Avı: rekor yarışı ×1 × orta ×1,2 × Usta ×1.
    a.startTournament(['mayin', 'hedef']);
    await settle(introDurationMs(2) + 500);
    const s0 = a.getState()!;
    const first = s0.round!.gameId;
    expect(s0.round!.weight).toBe(first === 'mayin' ? 1.2 : 1);
    const id = s0.round!.id;
    a.sendAction({ t: 'score', roundId: id, score: 1, done: true });
    b.sendAction({ t: 'score', roundId: id, score: 5, done: true });
    await settle(20);
    const s = b.getState()!;
    // a scored 1 of 5: 1 + 6 × 0,2 = 2,2 base points, times the weight.
    const [win, lose] = first === 'mayin' ? [12, 3] : [10, 2];
    expect(s.scores).toMatchObject({ b: win, a: lose });
    expect(s.tournament!.points).toEqual({ b: win, a: lose });
    vi.useRealTimers();
  });
});
