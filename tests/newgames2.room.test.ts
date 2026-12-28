import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RoomController } from '../src/core/room';
import { GAMES } from '../src/games/registry';
import { MemoryTransport } from '../src/net/memoryTransport';

/**
 * Room-level checks for the second wave of games: nobody touches anything,
 * the host leaves mid-game, the next host takes over and the round still ends
 * with a full ranking. Host-only fields never reach guests.
 */

let transport: MemoryTransport;
let clock = 1_000_000;

async function join(id: string) {
  clock += 10;
  const me = { id, name: id.toUpperCase(), joinedAt: clock };
  const link = await transport.connect('ABCD', me);
  return new RoomController(link, me, 'ABCD', { games: GAMES, now: () => Date.now(), seed: () => 42, settleMs: 50, stateGapMs: 0 });
}
const settle = (ms = 100) => vi.advanceTimersByTimeAsync(ms);

beforeEach(() => {
  vi.useFakeTimers();
  transport = new MemoryTransport();
});
afterEach(() => {
  vi.useRealTimers();
});

/** Fields that must stay on the host, per game. */
export const SECRET: Record<string, (g: any) => boolean> = {
  ortakgol: (g) => g.picks === null,
  secim: (g) => g.plans === null,
  termometre: (g) => g.numbers === null && g.seed === 0,
  emojifilm: (g) => g.secret === null,
  mahkeme: (g) => g.votes === null,
  kulaktan: (g) => g.chains === null,
  labirent: (g) => g.mazes === null,
  korkaptan: (g) => g.map === null && g.seed === 0,
  kaptansavasi: (g) => (g.phase !== 'sail' || g.map === null) && g.seed === 0,
  pisti: (g) => Object.keys(g.hands).length === 0 && g.deck.length === 0 && g.table.length === 0 && g.seed === 0,
  okey: (g) => Object.keys(g.hands).length === 0 && g.deck.length === 0 && g.seed === 0,
  ada: (g) => Object.keys(g.choices).length === 0 && g.seed === 0,
  kazik: (g) => g.moves === null,
  buztokusu: (g) => g.phase !== 'aim' || g.shots === null,
  kelime: (g) => g.secret === null,
  aramizda: (g) => g.votes === null && g.questions.slice(g.round + 1).every((q: string) => q === ''),
  cakmak: (g) => g.votes === null && g.questions.slice(g.round + 1).every((q: string) => q === ''),
};

export async function idleRoundSurvivesHostLeaving(gameId: string, level = 0, players = 4) {
  const ids = ['a', 'b', 'c', 'd'].slice(0, players);
  const rooms: Record<string, RoomController> = {};
  for (const id of ids) {
    rooms[id] = await join(id);
    await settle();
  }
  const secret = SECRET[gameId] ?? (() => true);
  rooms.a.selectGame(gameId);
  rooms.a.selectLevel(gameId, level);
  rooms.a.start();
  await settle(1000);
  expect(rooms.b.getState()!.phase).toBe('playing');
  expect(secret(rooms.b.getState()!.round!.game)).toBe(true);

  await settle(5_000);
  await rooms.a.leave();
  for (let i = 0; i < 240 && rooms.b.getState()!.phase === 'playing'; i++) {
    await settle(10_000);
    if (rooms.b.getState()!.phase === 'playing') expect(secret(rooms.c.getState()!.round!.game)).toBe(true);
  }
  expect(rooms.b.isHost).toBe(true);
  const s = rooms.c.getState()!;
  expect(s.phase).toBe('results');
  expect(s.round!.result!.ranking.flat().sort()).toEqual(ids);
  expect(s.round!.result!.ranking.at(-1)).toContain('a');
}

describe.each(['ortakgol', 'secim', 'terazi', 'bahce', 'termometre', 'emojifilm', 'mahkeme', 'kulaktan', 'korkaptan', 'kaptansavasi', 'miknatis', 'gecmis', 'karanlik', 'pisti', 'okey', 'ada', 'kazik', 'buztokusu', 'minigolf', 'golfdeluxe', 'aramizda', 'topdeluxe', 'kelime', 'cakmak'])('%s in a room', (gameId) => {
  it('finishes with only timers, survives the host leaving and keeps secrets', () => idleRoundSurvivesHostLeaving(gameId), 60_000);
});

describe.each(['labirent', 'topsavasi', 'topdeluxe'])('%s (two seats) in a room', (gameId) => {
  it('finishes when the host leaves mid-game', async () => {
    const ids = ['a', 'b'];
    const rooms: Record<string, RoomController> = {};
    for (const id of ids) {
      rooms[id] = await join(id);
      await settle();
    }
    rooms.a.selectGame(gameId);
    rooms.a.start();
    await settle(1000);
    expect(rooms.b.getState()!.phase).toBe('playing');
    expect((SECRET[gameId] ?? (() => true))(rooms.b.getState()!.round!.game)).toBe(true);
    await settle(5_000);
    await rooms.a.leave();
    for (let i = 0; i < 120 && rooms.b.getState()!.phase === 'playing'; i++) await settle(10_000);
    expect(rooms.b.getState()!.phase).toBe('results');
  }, 60_000);
});
