import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RoomController, type RoomCopy } from '../src/core/room';
import { FORFEIT_MS, REJOIN_MS, awaited } from '../src/core/roomState';
import { GAMES } from '../src/games/registry';
import { MemoryTransport } from '../src/net/memoryTransport';
import { Emitter, sortPeers, type LinkStatus, type PeerMeta, type RoomLink } from '../src/net/transport';

let transport: MemoryTransport;

/** A link whose network can be cut: others see the player leave, the player's own page keeps its last view. */
async function cuttable(me: PeerMeta) {
  const messages = new Emitter<any>();
  const peers = new Emitter<PeerMeta[]>();
  const status = new Emitter<LinkStatus>();
  let meta = me;
  let last: PeerMeta[] = [me];
  let raw: RoomLink | null = null;
  const plug = async () => {
    raw = await transport.connect('ABCD', meta);
    raw.onMessage((m) => messages.emit(m));
    raw.onPeers((p) => peers.emit((last = sortPeers(p))));
  };
  await plug();
  const link: RoomLink = {
    selfId: me.id,
    send: (t, d) => raw?.send(t, d),
    onMessage: (cb) => messages.on(cb),
    onPeers: (cb) => {
      queueMicrotask(() => cb(last));
      return peers.on(cb);
    },
    onStatus: (cb) => status.on(cb),
    updateMeta: (patch) => {
      meta = { ...meta, ...patch };
      raw?.updateMeta?.(patch);
    },
    close: async () => raw?.close(),
  };
  return {
    link,
    cut: async () => {
      status.emit('lost');
      const r = raw;
      raw = null;
      await r?.close();
    },
    back: async () => {
      await plug();
      status.emit('ok');
    },
  };
}

async function join(id: string, resume?: RoomCopy) {
  await vi.advanceTimersByTimeAsync(10);
  const me = { id, name: id.toUpperCase(), joinedAt: Date.now() };
  const net = await cuttable(me);
  const room = new RoomController(net.link, me, 'ABCD', { games: GAMES, seed: () => 42, settleMs: 50, stateGapMs: 0, resume });
  return Object.assign(room, { net });
}

const settle = (ms = 100) => vi.advanceTimersByTimeAsync(ms);
const board = (r: RoomController) => r.getState()!.round!.game as { seats: string[]; turn: number };
type R = Awaited<ReturnType<typeof join>>;

/** Whoever's turn it is plays a column. */
async function move(rooms: Record<string, RoomController>, view: RoomController, col: number) {
  const g = board(view);
  rooms[g.seats[g.turn]].sendAction({ t: 'game', roundId: view.getState()!.round!.id, action: { col } });
  await settle();
}

async function duel(): Promise<{ a: R; b: R }> {
  const a = await join('a');
  await settle();
  const b = await join('b');
  await settle();
  a.selectGame('dortle');
  a.start();
  await settle();
  return { a, b };
}

beforeEach(() => {
  vi.useFakeTimers();
  transport = new MemoryTransport();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('coming back to a running game', () => {
  it('keeps the seat of a player whose page closed and lets them play on', async () => {
    const { a, b } = await duel();
    await move({ a, b }, a, 0);
    await b.leave(false);
    await settle(FORFEIT_MS + 30_000);
    expect(a.getState()!.phase).toBe('playing');
    expect(awaited(a.getState()!, Date.now()).map((p) => p.id)).toEqual(['b']);

    const b2 = await join('b');
    await settle(500);
    expect(a.isHost).toBe(true);
    expect(awaited(a.getState()!, Date.now())).toEqual([]);
    expect(board(b2)).toEqual(board(a));
    const turn = board(a).turn;
    await move({ a, b: b2 }, a, 1);
    await move({ a, b: b2 }, a, 2);
    expect(board(b2).turn).toBe(turn);
    expect(b2.getState()!.phase).toBe('playing');
  });

  it('ends the round when they do not come back in time', async () => {
    const { a, b } = await duel();
    await b.leave(false);
    await settle(REJOIN_MS - 1000);
    expect(a.getState()!.phase).toBe('playing');
    await settle(2000);
    expect(a.getState()!.round!.result!.ranking).toEqual([['a'], ['b']]);
  });

  it('the host can stop waiting', async () => {
    const { a, b } = await duel();
    await b.leave(false);
    await settle(1000);
    a.stopWaiting();
    await settle(500);
    expect(a.getState()!.phase).toBe('results');
  });

  it('gives a returning player a full move clock', async () => {
    const { a, b } = await duel();
    // b drops shortly before the move clock runs out and is back after it did.
    if (board(a).seats[0] !== 'b') await move({ a, b }, a, 0);
    await settle(100_000);
    await b.leave(false);
    await settle(40_000);
    expect(a.getState()!.phase).toBe('playing');
    await join('b');
    await settle(60_000);
    expect(a.getState()!.phase).toBe('playing');
  });

  it('a host whose connection dropped does not turn the game back', async () => {
    const a = await join('a');
    await settle();
    const b = await join('b');
    const c = await join('c');
    await settle();
    a.selectGame('hizhesap');
    a.start();
    await settle();
    const id = a.getState()!.round!.id;
    await a.net.cut();
    await settle(5000);
    expect(b.isHost).toBe(true);
    b.sendAction({ t: 'score', roundId: id, score: 6, done: false });
    c.sendAction({ t: 'score', roundId: id, score: 4, done: false });
    await settle();
    // What a does meanwhile stays on a's page.
    a.sendAction({ t: 'score', roundId: id, score: 9, done: false });
    await a.net.back();
    await settle(3000);
    const all = [a, b, c];
    expect(all.filter((r) => r.isHost)).toEqual([b]);
    for (const r of all) expect(r.getState()!.round!.race).toMatchObject({ b: { score: 6 }, c: { score: 4 } });
    // a is a normal player again.
    a.sendAction({ t: 'score', roundId: id, score: 9, done: false });
    await settle();
    for (const r of all) expect(r.getState()!.round!.race!.a.score).toBe(9);
    expect(c.getState()!.players.every((p) => p.connected)).toBe(true);
  });

  it('the same when the player who took over is gone too', async () => {
    const a = await join('a');
    await settle();
    const b = await join('b');
    const c = await join('c');
    await settle();
    a.selectGame('hizhesap');
    a.start();
    await settle();
    const id = a.getState()!.round!.id;
    await a.net.cut();
    await settle(1000);
    c.sendAction({ t: 'score', roundId: id, score: 4, done: false });
    await settle(500);
    await b.leave();
    await a.net.back();
    await settle(3000);
    expect([a, c].filter((r) => r.isHost)).toHaveLength(1);
    for (const r of [a, c]) expect(r.getState()!.round!.race!.c.score).toBe(4);
    expect(a.getState()!.v).toBe(c.getState()!.v);
  });

  it('a short blip nobody noticed changes nothing', async () => {
    const { a, b } = await duel();
    await move({ a, b }, a, 0);
    const before = board(a);
    await a.net.cut();
    await a.net.back();
    await settle(2000);
    expect([a, b].filter((r) => r.isHost)).toHaveLength(1);
    expect(board(a)).toEqual(before);
    expect(board(b)).toEqual(before);
    await move({ a, b }, a, 1);
    expect(board(b)).not.toEqual(before);
    expect(board(b)).toEqual(board(a));
  });

  it('reopens the room from the copy on the device when everyone dropped out', async () => {
    const { a, b } = await duel();
    await move({ a, b }, a, 3);
    const game = structuredClone(board(a));
    const copies = structuredClone({ a: a.copy()!, b: b.copy()! });
    expect([copies.a.full, copies.b.full]).toEqual([true, false]);
    await a.leave(false);
    await b.leave(false);
    await settle(60_000);
    const b2 = await join('b', copies.b);
    await settle(500);
    const a2 = await join('a', copies.a);
    await settle(500);
    expect(b2.isHost).toBe(true);
    for (const r of [a2, b2]) expect(board(r)).toEqual(game);
    await move({ a: a2, b: b2 }, b2, 3);
    expect(board(a2)).toEqual(board(b2));
    expect(board(a2)).not.toEqual(game);
  });

  it('an old copy never replaces a room that is still going on', async () => {
    const { a, b } = await duel();
    const old = structuredClone(b.copy()!);
    await b.leave(false);
    await settle(1000);
    a.backToLobby();
    await settle();
    const b2 = await join('b', old);
    await settle(2000);
    expect(a.isHost).toBe(true);
    for (const r of [a, b2]) expect(r.getState()!.phase).toBe('lobby');
  });

  it('a race waits for a dropped player while its clock runs, not for one who left', async () => {
    for (const forGood of [false, true]) {
      transport = new MemoryTransport();
      const a = await join('a');
      await settle();
      const b = await join('b');
      await settle();
      a.selectGame('hizhesap');
      a.start();
      await settle();
      const id = a.getState()!.round!.id;
      b.sendAction({ t: 'score', roundId: id, score: 3, done: false });
      await settle();
      await b.leave(forGood);
      await settle();
      a.sendAction({ t: 'score', roundId: id, score: 2, done: true });
      await settle(1000);
      expect(a.getState()!.phase).toBe(forGood ? 'results' : 'playing');
      if (forGood) continue;
      const b2 = await join('b');
      await settle();
      b2.sendAction({ t: 'score', roundId: id, score: 8, done: true });
      await settle();
      expect(a.getState()!.round!.result!.ranking).toEqual([['b'], ['a']]);
    }
  });

  it('a tournament holds the next game for a dropped player', async () => {
    const a = await join('a');
    await settle();
    const b = await join('b');
    await settle();
    a.startTournament(['dortle', 'mangala'], [], { picked: true });
    await settle(30_000);
    expect(a.getState()!.phase).toBe('playing');
    a.skipTournamentGame();
    await settle();
    await b.leave(false);
    await settle(40_000);
    expect(a.getState()!.phase).toBe('results');
    await join('b');
    await settle(1000);
    expect(a.getState()!.phase).toBe('playing');
    expect(a.getState()!.round!.gameId).toBe('mangala');
  });
});
