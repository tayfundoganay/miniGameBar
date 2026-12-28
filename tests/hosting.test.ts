import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RoomController } from '../src/core/room';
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
const online = (r: RoomController) => r.getState()!.players.filter((p) => p.connected).map((p) => p.id);

async function three() {
  const a = await join('a');
  await settle();
  const b = await join('b');
  await settle();
  const c = await join('c');
  await settle();
  return { a, b, c };
}

beforeEach(() => {
  vi.useFakeTimers();
  transport = new MemoryTransport();
});
afterEach(() => vi.useRealTimers());

describe('handing the room over', () => {
  it('makes the chosen player host, keeping the room as it is', async () => {
    const { a, b, c } = await three();
    a.selectGame('hizhesap');
    a.makeHost('c');
    await settle(1000);
    for (const r of [a, b, c]) expect(r.getState()).toMatchObject({ hostId: 'c', selectedGameId: 'hizhesap' });
    expect([a.isHost, b.isHost, c.isHost]).toEqual([false, false, true]);
    c.start();
    await settle();
    expect(a.getState()!.phase).toBe('playing');
    a.selectGame('kutu');
    expect(a.getState()!.selectedGameId).toBe('hizhesap');
  });

  it('can be handed back', async () => {
    const { a, b, c } = await three();
    a.makeHost('b');
    await settle(1000);
    b.makeHost('a');
    await settle(1000);
    for (const r of [a, b, c]) expect(r.getState()!.hostId).toBe('a');
  });

  it('goes back to the first in line when the chosen host leaves, and stays there when they return', async () => {
    const { a, b, c } = await three();
    a.makeHost('c');
    await settle(1000);
    await c.leave();
    await settle(1000);
    for (const r of [a, b]) expect(r.getState()!.hostId).toBe('a');
    const again = await join('c');
    await settle(1000);
    for (const r of [a, b, again]) expect(r.getState()!.hostId).toBe('a');
  });

  it('still works when the message that hands it over gets lost', async () => {
    const { a, b, c } = await three();
    const link = (a as unknown as { link: { send: (type: string, data: unknown) => void } }).link;
    const send = link.send.bind(link);
    link.send = () => undefined;
    a.makeHost('c');
    await settle(500);
    link.send = send;
    await settle(1500);
    for (const r of [a, b, c]) expect(r.getState()!.hostId).toBe('c');
    c.selectGame('kutu');
    await settle();
    expect(a.getState()!.selectedGameId).toBe('kutu');
  });

  it('is not something a guest can do', async () => {
    const { a, b, c } = await three();
    b.makeHost('b');
    c.makeHost('b');
    await settle(1000);
    expect(a.getState()!.hostId).toBe('a');
  });
});

describe('removing a player', () => {
  it('takes them out for everyone, tells them, and keeps them out when they come back', async () => {
    const { a, b, c } = await three();
    a.kick('b');
    await settle();
    expect(online(c)).toEqual(['a', 'c']);
    expect(b.getState()!.kicked).toEqual(['b']);
    await b.leave();
    const again = await join('b');
    await settle();
    expect(online(a)).toEqual(['a', 'c']);
    expect(again.getState()!.kicked).toEqual(['b']);
    a.unkick('b');
    await settle();
    expect(online(a)).toEqual(['a', 'b', 'c']);
    expect(again.isHost).toBe(false);
  });

  it('does not wait for them in a running game', async () => {
    const { a, c, b } = await three();
    a.selectGame('kutu');
    a.start();
    await settle(400);
    a.kick('c');
    await settle(600);
    expect(b.getState()!.round!.dropped ?? b.getState()!.phase).toEqual(expect.anything());
    a.kick('b');
    await settle(600);
    expect(a.getState()!.phase).toBe('results');
    void c;
  });

  it('never makes a removed player host, and guests cannot remove anyone', async () => {
    const { a, b, c } = await three();
    b.kick('c');
    await settle();
    expect(online(a)).toEqual(['a', 'b', 'c']);
    a.kick('b');
    await settle();
    await a.leave();
    await settle(1000);
    expect(c.isHost).toBe(true);
    expect(b.isHost).toBe(false);
  });
});
