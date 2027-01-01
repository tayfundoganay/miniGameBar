import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MAX_BOTS, askBot, botsIn, botsNeeded, isBot, playsWithBots, seatsFor } from '../src/core/bots';
import { submissionFor } from '../src/core/records';
import { createRng, type Rng } from '../src/core/rng';
import { RoomController } from '../src/core/room';
import { addBots, canStart, createRoomState, removeBot, startRound, startTournament, syncPlayers, type RoomState } from '../src/core/roomState';
import type { GameResult, VersusGame } from '../src/core/types';
import { GAMES, findGame } from '../src/games/registry';
import { MemoryTransport } from '../src/net/memoryTransport';

const BOT_GAMES = GAMES.filter(playsWithBots) as VersusGame<any, any>[];

/** Plays a whole game between bots, one move at a time. Every move they make must be allowed. */
function playOut(game: VersusGame<any, any>, players: number, level: number, seed: number, mover?: (id: string, state: any, rng: Rng) => unknown): GameResult {
  const ids = Array.from({ length: players }, (_, i) => `bot:${i}`);
  const rng = createRng(seed);
  let now = 1_000_000;
  let s = game.init(ids, createRng(seed), level, now);
  for (let step = 0; step < 6_000; step++) {
    const done = game.result(s);
    if (done) return done;
    let moved = false;
    for (const id of ids) {
      const a = mover?.(id, s, rng) ?? askBot(game, s, id, level, rng);
      if (a === null) continue;
      const next = game.act(s, id, a, now);
      expect(next, `${game.id}: ${id} ${JSON.stringify(a)}`).not.toBeNull();
      s = next;
      moved = true;
      if (game.result(s)) break;
    }
    now += 400;
    const ticked = game.tick?.(s, now) ?? s;
    // Nobody to move and no clock running: the bots left the game hanging.
    expect(moved || ticked !== s || !!game.tick, `${game.id} stuck`).toBe(true);
    s = ticked;
  }
  throw new Error(`${game.id} did not finish`);
}

describe('computer players', () => {
  it('know how to play a good share of the games', () => {
    expect(BOT_GAMES.length).toBeGreaterThanOrEqual(23);
    expect(BOT_GAMES.some((g) => g.teams)).toBe(false);
  });

  it.each(BOT_GAMES.map((g) => [g.id, g] as const))('%s: finish the game with legal moves at every level', (_, game) => {
    for (const level of [0, 1, 2])
      for (const players of new Set([game.minPlayers, Math.min(game.maxPlayers, MAX_BOTS + 1)])) {
        const r = playOut(game, players, level, 7 + level);
        expect(r.ranking.flat()).toHaveLength(players);
      }
  });

  it.each(['dortle', 'besle', 'tersyuz', 'mangala', 'superxox', 'kopru', 'renkseli', 'kutu'])('%s: beat someone who moves at random', (id) => {
    const game = findGame(id) as VersusGame<any, any>;
    let wins = 0;
    for (let seed = 1; seed <= 6; seed++) {
      const random = (who: string, s: any, rng: Rng) => (who === 'bot:1' && game.waitingOn!(s).includes(who) ? randomMove(game, s, who, rng) : undefined);
      wins += playOut(game, 2, 1, seed, random).ranking[0].includes('bot:0') ? 1 : 0;
    }
    expect(wins).toBeGreaterThanOrEqual(5);
  });

  it('decide without the secrets of the others', () => {
    // Everything the host alone knows is scrambled; the bot must not notice.
    const game = findGame('pisyedili') as VersusGame<any, any>;
    const s = game.init(['x', 'y', 'z'], createRng(1), 1, 1000);
    const me = s.turn;
    const other = { ...s, pile: [], hands: { ...Object.fromEntries(s.order.map((p: string) => [p, [1]])), [me]: s.hands[me] } };
    expect(askBot(game, other, me, 1, createRng(5))).toEqual(askBot(game, s, me, 1, createRng(5)));
  });
});

/** Any allowed move of the simple board games. */
function randomMove(game: VersusGame<any, any>, s: any, id: string, rng: Rng): unknown {
  for (let k = 0; k < 20_000; k++) {
    const n = Math.floor(rng() * 300);
    const a = { col: n % 7, cell: game.id === 'superxox' ? n % 9 : n, pit: n % 6, board: Math.floor(rng() * 9), color: n % 6, kind: n % 2 ? 'h' : 'v', r: Math.floor(rng() * 7), c: Math.floor(rng() * 7) };
    if (game.act(s, id, a, 0)) return a;
  }
  throw new Error('no move');
}

describe('bots in the room', () => {
  const peer = (id: string, at: number) => ({ id, name: id, joinedAt: at });
  const room = (...ids: string[]): RoomState => syncPlayers(createRoomState('ABCD', peer(ids[0], 1), 'dortle'), ids.map(peer), 10);
  const game = (id: string) => findGame(id)!;

  it('fill the empty seats, but never take one from a person', () => {
    let s = room('a');
    expect(botsNeeded(s, game('pisyedili'))).toBe(2);
    s = addBots(s, 2, 20);
    expect(canStart(s, game('pisyedili')).ok).toBe(true);
    const two = syncPlayers(s, [peer('a', 1), peer('b', 30)], 40);
    expect(startRound(two, game('dortle'), 3, 50).round!.participants.sort()).toEqual(['a', 'b']);
  });

  it('sit out the games they cannot play, and tournaments', () => {
    const s = addBots(room('a'), 3, 20);
    expect(seatsFor(s, game('hizhesap')).map((p) => p.id)).toEqual(['a']);
    expect(startRound(s, game('hizhesap'), 3, 50).round!.participants).toEqual(['a']);
    expect(canStart(s, game('vampir')).ok).toBe(false);
    expect(canStart(s, game('eslibatak')).ok).toBe(false);
    expect(botsNeeded(s, game('vampir'))).toBe(0);
    // Two games only bots would make playable: no tournament starts.
    expect(startTournament(s, ['dortle', 'besle'], (id) => findGame(id), 1, 60).phase).toBe('lobby');
  });

  it('stay when presence changes, and leave when the host says so', () => {
    let s = addBots(room('a', 'b'), 99, 20);
    expect(botsIn(s)).toHaveLength(MAX_BOTS);
    s = syncPlayers(s, [peer('a', 1)], 50);
    expect(botsIn(s).every((p) => p.connected)).toBe(true);
    s = removeBot(s, botsIn(s)[0].id);
    expect(botsIn(s)).toHaveLength(MAX_BOTS - 1);
    expect(removeBot(s, 'a')).toBe(s);
  });

  it('do not count for records when there is nobody else', () => {
    const base = { id: 1, gameId: 'dortle', seed: 1, level: 1, startedAt: 0 };
    const won = (ids: string[]) => ({ ...base, participants: ids, result: { ranking: [[ids[0]], ids.slice(1)] }, points: { [ids[0]]: 10 } });
    expect(submissionFor(game('dortle'), won(['a', 'bot:0']), 'a', 'Ayşe')).toBeNull();
    expect(submissionFor(game('dortle'), won(['a', 'b']), 'a', 'Ayşe')).not.toBeNull();
    expect(submissionFor(game('pisyedili'), won(['a', 'b', 'bot:0']), 'a', 'Ayşe')).not.toBeNull();
  });
});

describe('bots in a live room', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());
  const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);

  it('play on when the host leaves, and keep their cards from the guests', async () => {
    const transport = new MemoryTransport();
    const join = async (id: string, joinedAt: number) => {
      const me = { id, name: id, joinedAt };
      const r = new RoomController(await transport.connect('ABCD', me), me, 'ABCD', { games: GAMES, now: () => Date.now(), seed: () => 42, settleMs: 50, stateGapMs: 0 });
      await wait(100);
      return r;
    };
    const a = await join('a', 1);
    const b = await join('b', 2);
    a.selectGame('pisyedili');
    a.selectLevel('pisyedili', 0);
    a.start(true);
    await wait(500);
    const g = () => b.getState()!.round!.game as any;
    expect(b.getState()!.round!.participants.filter(isBot)).toHaveLength(1);
    expect(Object.keys(g().hands)).toHaveLength(0);
    await wait(40_000);
    expect(b.getState()!.round!.participants.some((p) => isBot(p) && g().last !== null)).toBe(true);
    await a.leave();
    for (let i = 0; i < 400 && b.getState()!.phase === 'playing'; i++) await wait(5_000);
    expect(b.isHost).toBe(true);
    expect(b.getState()!.phase).toBe('results');
  });

  it('answer a move after a moment of thought', async () => {
    const transport = new MemoryTransport();
    const me = { id: 'a', name: 'a', joinedAt: 1 };
    const a = new RoomController(await transport.connect('ABCD', me), me, 'ABCD', { games: GAMES, now: () => Date.now(), seed: () => 42, settleMs: 50, stateGapMs: 0 });
    await wait(200);
    a.selectGame('dortle');
    a.start(true);
    const g = () => a.getState()!.round!.game as any;
    const round = a.getState()!.round!.id;
    await wait(3_000);
    if (g().seats[g().turn] !== 'a') throw new Error('the bot did not open');
    const before = g().moves;
    a.sendAction({ t: 'game', roundId: round, action: { col: 3 } });
    await wait(500);
    expect(g().moves).toBe(before + 1);
    await wait(3_000);
    expect(g().moves).toBe(before + 2);
  });
});
