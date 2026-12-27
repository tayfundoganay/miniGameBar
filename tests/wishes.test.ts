import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RoomController } from '../src/core/room';
import { MAX_WISHES, wishList, wishersOf } from '../src/core/wishes';
import { GAMES } from '../src/games/registry';
import { MemoryTransport } from '../src/net/memoryTransport';

let transport: MemoryTransport;
let clock = 1_000_000;

async function join(id: string) {
  clock += 10;
  const me = { id, name: id.toUpperCase(), joinedAt: clock };
  return new RoomController(await transport.connect('ABCD', me), me, 'ABCD', { games: GAMES, seed: () => 42, settleMs: 50, stateGapMs: 0 });
}
const settle = (ms = 100) => vi.advanceTimersByTimeAsync(ms);
const who = (r: RoomController, game: string) => wishersOf(r.getState()!, game).map((p) => p.id);

beforeEach(() => {
  vi.useFakeTimers();
  transport = new MemoryTransport();
});
afterEach(() => vi.useRealTimers());

describe('wishes', () => {
  it('shows everyone what the players ask for, the most wanted first', async () => {
    const a = await join('a');
    await settle();
    const b = await join('b');
    const c = await join('c');
    await settle();
    b.wish('kutu', true);
    b.wish('hizhesap', true);
    c.wish('hizhesap', true);
    await settle();
    for (const r of [a, b, c]) expect(wishList(r.getState()!).map((w) => [w.gameId, w.by.length])).toEqual([['hizhesap', 2], ['kutu', 1]]);
    b.wish('hizhesap', false);
    await settle();
    expect(who(a, 'hizhesap')).toEqual(['c']);
  });

  it('forgets a wish once the game starts, and hides those of players who left', async () => {
    const a = await join('a');
    await settle();
    const b = await join('b');
    await settle();
    b.wish('dortle', true);
    b.wish('kutu', true);
    await settle();
    a.selectGame('dortle');
    a.start();
    await settle();
    expect(who(a, 'dortle')).toEqual([]);
    expect(who(a, 'kutu')).toEqual(['b']);
    await b.leave();
    await settle();
    expect(wishList(a.getState()!)).toEqual([]);
  });

  it('ignores unknown games and keeps only the latest few per player', async () => {
    const a = await join('a');
    await settle();
    const b = await join('b');
    await settle();
    b.wish('yok-boyle-oyun', true);
    for (const g of GAMES.slice(0, MAX_WISHES + 1)) b.wish(g.id, true);
    await settle();
    expect(a.getState()!.wishes!.b).toEqual(GAMES.slice(1, MAX_WISHES + 1).map((g) => g.id));
  });
});
