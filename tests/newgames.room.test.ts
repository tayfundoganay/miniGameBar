import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RoomController } from '../src/core/room';
import { GAMES } from '../src/games/registry';
import { MemoryTransport } from '../src/net/memoryTransport';

/**
 * Room-level checks for the new games: everyone idle (timers and automatic
 * moves only), the host leaves mid-game, the next host takes over and the
 * round still finishes with a result. Host-only fields never reach guests.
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
const SECRET: Record<string, (g: any) => boolean> = {
  yalancizar: (g) => Object.keys(g.dice).length === 0 && g.seed === 0,
  pisyedili: (g) => Object.keys(g.hands).length === 0 && g.pile.length === 0 && g.seed === 0,
  isimsehir: (g) => g.phase !== 'write' || Object.keys(g.answers).length === 0,
  bomba: (g) => g.fuseAt === 0 && g.seed === 0,
  kaos: () => true,
  robot: (g) => g.programs === null,
  halat: () => true,
  aynikafa: (g) => g.answers === null,
  yasak: (g) => g.deck.length === 0 && g.seed === 0,
  bayrakyarisi: () => true,
  bayrak: () => true,
  topsavasi: () => true,
};

describe.each(['kaos', 'bomba', 'yalancizar', 'pisyedili', 'isimsehir', 'robot', 'halat', 'aynikafa', 'yasak', 'bayrakyarisi', 'bayrak', 'topsavasi'])('%s in a room', (gameId) => {
  it('finishes with only timers, survives the host leaving and keeps secrets', async () => {
    const ids = ['a', 'b', 'c', 'd'];
    const rooms: Record<string, RoomController> = {};
    for (const id of ids) {
      rooms[id] = await join(id);
      await settle();
    }
    rooms.a.selectGame(gameId);
    rooms.a.selectLevel(gameId, 0);
    rooms.a.start();
    await settle(1000);
    expect(rooms.b.getState()!.phase).toBe('playing');
    expect(SECRET[gameId](rooms.b.getState()!.round!.game)).toBe(true);

    await settle(5_000);
    await rooms.a.leave();
    // Up to 40 minutes of game time with nobody touching anything.
    for (let i = 0; i < 240 && rooms.b.getState()!.phase === 'playing'; i++) {
      // İsim Şehir's review has no clock of its own: a majority must press ready.
      const round = rooms.b.getState()!.round!;
      const g = round.game as { phase: string; ready: string[] };
      if (gameId === 'isimsehir' && g.phase === 'review')
        for (const id of ['b', 'c']) if (!g.ready.includes(id)) rooms[id].sendAction({ t: 'game', roundId: round.id, action: { t: 'ready' } });
      await settle(10_000);
      if (rooms.b.getState()!.phase === 'playing') expect(SECRET[gameId](rooms.c.getState()!.round!.game)).toBe(true);
    }
    expect(rooms.b.isHost).toBe(true);
    const s = rooms.c.getState()!;
    expect(s.phase).toBe('results');
    const ranking = s.round!.result!.ranking.flat();
    expect(ranking.sort()).toEqual(ids);
    expect(s.round!.result!.ranking.at(-1)).toContain('a');
  }, 60_000);
});
