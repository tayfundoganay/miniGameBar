import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AWAY_GRACE_MS, RoomController, STATE_GAP_MS } from '../src/core/room';
import { MOVE_MS, hostTick } from '../src/core/roomState';
import { Sealer } from '../src/core/seal';
import { GAMES, findGame } from '../src/games/registry';
import { MemoryTransport } from '../src/net/memoryTransport';
import type { Envelope, PeerMeta } from '../src/net/transport';
import { createRng } from '../src/core/rng';
import type { VersusGame } from '../src/core/types';

let transport: MemoryTransport;
let clock = 1_000_000;
let wire: Envelope[];

async function join(id: string, opts: { gap?: number; sealer?: Sealer } = {}) {
  clock += 10;
  const me: PeerMeta = { id, name: id.toUpperCase(), joinedAt: clock, ...(opts.sealer ? { key: opts.sealer.publicKey } : {}) };
  const link = await transport.connect('ABCD', me);
  const send = link.send.bind(link);
  link.send = (type, data) => {
    wire.push({ from: id, type, data: JSON.parse(JSON.stringify(data ?? null)) });
    send(type, data);
  };
  return new RoomController(link, me, 'ABCD', {
    games: GAMES,
    now: () => Date.now(),
    seed: () => 42,
    settleMs: 50,
    ...(opts.gap !== undefined ? { stateGapMs: opts.gap } : {}),
    ...(opts.sealer ? { sealer: opts.sealer } : {}),
  });
}

const settle = (ms = 100) => vi.advanceTimersByTimeAsync(ms);
const strip = (s: unknown) => JSON.parse(JSON.stringify({ ...(s as object), sentAt: 0 }));

beforeEach(() => {
  transport = new MemoryTransport();
  wire = [];
});

describe('network traffic', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('merges quick changes into few broadcasts and keeps guests in sync with deltas', async () => {
    const a = await join('a');
    await settle();
    const b = await join('b');
    const c = await join('c');
    await settle(500);
    a.selectGame('hizhesap');
    a.start();
    await settle(500);
    const roundId = a.getState()!.round!.id;
    wire = [];
    // 3 players report a score every 50 ms for 2 seconds: 120 changes.
    for (let i = 0; i < 40; i++) {
      for (const [k, r] of [a, b, c].entries()) r.sendAction({ t: 'score', roundId, score: i * 3 + k, done: false });
      await settle(50);
    }
    await settle(STATE_GAP_MS * 2);
    const fromHost = wire.filter((m) => m.from === 'a' && (m.type === 'state' || m.type === 'delta'));
    expect(fromHost.length).toBeLessThanOrEqual(2000 / STATE_GAP_MS + 2);
    expect(fromHost.filter((m) => m.type === 'delta').length).toBeGreaterThan(5);
    for (const r of [b, c]) expect(strip(r.getState())).toEqual(strip(a.getPublicState()));
  });

  it('a guest that missed a delta asks for a full copy and catches up', async () => {
    const a = await join('a', { gap: 0 });
    await settle();
    const b = await join('b', { gap: 0 });
    await settle(500);
    // b misses everything for a moment.
    const real = (b as unknown as { onMessage: (m: Envelope) => void }).onMessage.bind(b);
    (b as unknown as { onMessage: (m: Envelope) => void }).onMessage = () => {};
    a.selectGame('kule');
    await settle();
    (b as unknown as { onMessage: (m: Envelope) => void }).onMessage = real;
    a.selectGame('yilan');
    await settle(1500);
    expect(wire.some((m) => m.from === 'b' && m.type === 'hello')).toBe(true);
    expect(strip(b.getState())).toEqual(strip(a.getPublicState()));
    expect(b.getState()!.selectedGameId).toBe('yilan');
  });
});

describe('move clock', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('a seated player who does not move loses after MOVE_MS', async () => {
    const a = await join('a', { gap: 0 });
    await settle();
    const b = await join('b', { gap: 0 });
    await settle(500);
    a.selectGame('dortle');
    a.start();
    await settle();
    const round = a.getState()!.round!;
    const seats = (round.game as { seats: string[] }).seats;
    const byId: Record<string, RoomController> = { a, b };
    // Seat 0 moves, then seat 1 falls asleep.
    byId[seats[0]].sendAction({ t: 'game', roundId: round.id, action: { col: 3 } });
    await settle(MOVE_MS - 1000);
    expect(a.getState()!.phase).toBe('playing');
    await settle(2000);
    const s = b.getState()!;
    expect(s.phase).toBe('results');
    expect(s.round!.result!.ranking).toEqual([[seats[0]], [seats[1]]]);
    expect(s.round!.result!.summary).toContain('hamle yapmadı');
  });

  it('every game with a move clock waits on seated players at the start', () => {
    const withClock = GAMES.filter((g): g is VersusGame => g.kind === 'versus' && !!g.waitingOn);
    expect(withClock.map((g) => g.id).sort()).toEqual(
      ['besle', 'denizsavasi', 'dortle', 'gizliteklif', 'kopru', 'kutu', 'mangala', 'renkseli', 'superxox', 'tersyuz'].sort(),
    );
    for (const g of withClock) {
      const ps = Array.from({ length: g.minPlayers }, (_, i) => `p${i}`);
      const s = g.init(ps, createRng(1), 1, 1000);
      const waiting = g.waitingOn!(s);
      expect(waiting.length, g.id).toBeGreaterThan(0);
      for (const id of waiting) expect(ps, g.id).toContain(id);
      // Games with their own timers do not also get the room's move clock.
      // Gizli Teklif times only its last turn, and `waitingOn` is empty there.
      if (g.id !== 'gizliteklif') expect(g.tick, g.id).toBeUndefined();
    }
  });

  it('hostTick leaves rounds alone before the clock runs out', () => {
    const g = findGame('dortle')!;
    const state = {
      v: 1, code: 'X', hostId: 'a', scores: {}, phase: 'playing' as const, selectedGameId: 'dortle', levels: {}, roundCounter: 1,
      players: [{ id: 'a', name: 'A', color: 0, joinedAt: 1, connected: true, roundsPlayed: 1 }, { id: 'b', name: 'B', color: 1, joinedAt: 2, connected: true, roundsPlayed: 1 }],
      round: { id: 1, gameId: 'dortle', seed: 1, level: 1, participants: ['a', 'b'], startedAt: 0, game: (g as VersusGame).init(['a', 'b'], createRng(1), 1, 0), moveBy: 5000 },
    };
    expect(hostTick(state, g, 4999)).toBe(state);
    expect(hostTick(state, g, 5000).phase).toBe('results');
  });
});

describe('away host', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('hands hosting over when the host stays in the background, and does not take it back', async () => {
    const a = await join('a', { gap: 0 });
    await settle();
    const b = await join('b', { gap: 0 });
    const c = await join('c', { gap: 0 });
    await settle(500);
    expect(a.isHost).toBe(true);
    // A short trip to another app keeps the room where it is.
    a.setAway(true);
    await settle(AWAY_GRACE_MS / 2);
    a.setAway(false);
    await settle(AWAY_GRACE_MS);
    expect(a.isHost).toBe(true);
    expect(b.isHost).toBe(false);
    // A long one moves hosting to the next player.
    a.setAway(true);
    await settle(AWAY_GRACE_MS + 500);
    expect(b.isHost).toBe(true);
    expect(a.isHost).toBe(false);
    expect(c.getState()!.hostId).toBe('b');
    // Coming back, a joins the end of the hosting line: no bounce back.
    a.setAway(false);
    await settle(1000);
    expect(b.isHost).toBe(true);
    expect(a.isHost).toBe(false);
    expect(a.getState()!.hostId).toBe('b');
    expect(a.getState()!.players.find((p) => p.id === 'a')!.connected).toBe(true);
  });
});

describe('sealed private info', () => {
  it('only the owner can read their cards; nothing readable goes over the wire', async () => {
    const ids = ['a', 'b', 'c', 'd'];
    const sealers = Object.fromEntries(await Promise.all(ids.map(async (id) => [id, await Sealer.create()] as const)));
    const rooms: Record<string, RoomController> = {};
    for (const id of ids) {
      rooms[id] = await join(id, { gap: 0, sealer: sealers[id] });
      await new Promise((r) => setTimeout(r, 80));
    }
    await new Promise((r) => setTimeout(r, 300));
    rooms.a.selectGame('batak');
    rooms.a.start();
    const hand = (id: string) => (rooms[id].snapshot().secret as { hand: number[] } | null)?.hand ?? [];
    for (let i = 0; i < 50 && !ids.every((id) => hand(id).length === 13); i++) await new Promise((r) => setTimeout(r, 20));
    for (const id of ids) expect(hand(id), id).toHaveLength(13);
    expect(new Set(ids.flatMap(hand)).size).toBe(52);

    const secrets = wire.filter((m) => m.type === 'secret');
    expect(secrets.length).toBeGreaterThanOrEqual(3);
    for (const m of secrets) {
      const d = m.data as { box?: unknown; data?: unknown };
      expect(d.box).toBeDefined();
      expect(d.data).toBeUndefined();
      expect(JSON.stringify(d)).not.toContain('hand');
    }
    // Another player's sealer cannot open someone else's box.
    const forB = secrets.find((m) => (m.data as { to: string }).to === 'b')!.data as { roundId: number; n: number; box: { iv: string; ct: string } };
    await expect(sealers.c.open(sealers.a.publicKey, forB.box, `mgb-secret|c|${forB.roundId}|${forB.n}`)).rejects.toThrow();
    await expect(sealers.c.open(sealers.a.publicKey, forB.box, `mgb-secret|b|${forB.roundId}|${forB.n}`)).rejects.toThrow();
    for (const r of Object.values(rooms)) await r.leave();
  });
});
