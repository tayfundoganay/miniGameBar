import { expect, vi } from 'vitest';
import { RoomController } from '../../src/core/room';
import { GAMES } from '../../src/games/registry';
import { MemoryTransport } from '../../src/net/memoryTransport';

/**
 * Plays a game in a real room where nobody touches anything: the host leaves
 * after a few seconds, the next host takes over, and the round still has to
 * end with everybody ranked. `secret` checks a guest's copy of the game: it
 * must return true while host-only fields are blank. Needs fake timers.
 */
export async function idleRound(gameId: string, opts: { players?: number; level?: number; secret?: (game: any) => boolean; steps?: number } = {}) {
  const { players = 4, level = 0, secret = () => true, steps = 400 } = opts;
  const transport = new MemoryTransport();
  const ids = 'abcdefghijkl'.slice(0, players).split('');
  const rooms: Record<string, RoomController> = {};
  const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);
  let joined = 1_000_000;
  for (const id of ids) {
    joined += 10;
    const me = { id, name: id.toUpperCase(), joinedAt: joined };
    const link = await transport.connect('ABCD', me);
    rooms[id] = new RoomController(link, me, 'ABCD', { games: GAMES, now: () => Date.now(), seed: () => 42, settleMs: 50, stateGapMs: 0 });
    await wait(100);
  }
  rooms.a.selectGame(gameId);
  rooms.a.selectLevel(gameId, level);
  rooms.a.start();
  await wait(1000);
  expect(rooms.b.getState()!.phase).toBe('playing');
  expect(secret(rooms.b.getState()!.round!.game)).toBe(true);
  await wait(5_000);
  await rooms.a.leave();
  for (let i = 0; i < steps && rooms.b.getState()!.phase === 'playing'; i++) {
    await wait(5_000);
    if (rooms.b.getState()!.phase === 'playing') expect(secret(rooms.c.getState()!.round!.game)).toBe(true);
  }
  const s = rooms.c.getState()!;
  expect(rooms.b.isHost).toBe(true);
  expect(s.phase).toBe('results');
  expect(s.round!.result!.ranking.flat().sort()).toEqual(ids);
  expect(s.round!.result!.ranking.at(-1)).toContain('a');
  return s;
}
