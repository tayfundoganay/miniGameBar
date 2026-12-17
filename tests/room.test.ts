import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RoomController } from '../src/core/room';
import { FORFEIT_MS, raceRanking } from '../src/core/roomState';
import { gamePoints } from '../src/core/scoring';
import { GAMES } from '../src/games/registry';
import { MemoryTransport } from '../src/net/memoryTransport';

let transport: MemoryTransport;
let clock = 1_000_000;

async function join(id: string, name = id.toUpperCase()) {
  clock += 10;
  const me = { id, name, joinedAt: clock };
  const link = await transport.connect('ABCD', me);
  return new RoomController(link, me, 'ABCD', { games: GAMES, now: () => Date.now(), seed: () => 42, settleMs: 50 });
}

const settle = (ms = 100) => vi.advanceTimersByTimeAsync(ms);

beforeEach(() => {
  vi.useFakeTimers();
  transport = new MemoryTransport();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('room', () => {
  it('makes the first player host and shares the state with everyone', async () => {
    const a = await join('a');
    await settle();
    const b = await join('b');
    const c = await join('c');
    await settle();
    expect(a.isHost).toBe(true);
    expect(b.isHost).toBe(false);
    for (const r of [a, b, c]) {
      expect(r.getState()?.hostId).toBe('a');
      expect(r.getState()?.players.map((p) => p.id)).toEqual(['a', 'b', 'c']);
    }
    // Distinct colors.
    expect(new Set(a.getState()!.players.map((p) => p.color)).size).toBe(3);
  });

  it('ignores host commands from guests', async () => {
    const a = await join('a');
    await settle();
    const b = await join('b');
    await settle();
    b.selectGame('hizhesap');
    b.start();
    await settle();
    expect(a.getState()?.phase).toBe('lobby');
    expect(a.getState()?.selectedGameId).toBe('dortle');
  });

  it('plays a full head-to-head round and awards points', async () => {
    const a = await join('a');
    await settle();
    const b = await join('b');
    await settle();
    a.selectGame('dortle');
    a.start();
    await settle();
    const round = b.getState()!.round!;
    expect(b.getState()!.phase).toBe('playing');
    expect(round.participants.sort()).toEqual(['a', 'b']);

    const seats = (a.getState()!.round!.game as { seats: string[] }).seats;
    const byId = { a, b } as Record<string, RoomController>;
    // Seat 0 stacks column 0, seat 1 column 1: seat 0 wins on its 4th move.
    for (const col of [0, 1, 0, 1, 0, 1, 0]) {
      const turn = (a.getState()!.round!.game as { turn: number }).turn;
      byId[seats[turn]].sendAction({ t: 'game', roundId: round.id, action: { col } });
      await settle(10);
    }
    const s = b.getState()!;
    expect(s.phase).toBe('results');
    expect(s.round!.result!.ranking).toEqual([[seats[0]], [seats[1]]]);
    // Dörtle: kafa kafaya ×1,25 × orta ×1,2 = ×1,5 → winner 15, loser round(1,5) = 2.
    expect(s.scores[seats[0]]).toBe(15);
    expect(s.scores[seats[1]]).toBe(2);
  });

  it('rejects moves out of turn or for an old round', async () => {
    const a = await join('a');
    await settle();
    const b = await join('b');
    await settle();
    a.start();
    await settle();
    const round = a.getState()!.round!;
    const seats = (round.game as { seats: string[] }).seats;
    const wrong = seats[1] === 'a' ? a : b;
    const v = a.getState()!.v;
    wrong.sendAction({ t: 'game', roundId: round.id, action: { col: 0 } });
    wrong.sendAction({ t: 'game', roundId: round.id + 1, action: { col: 0 } });
    await settle();
    expect(a.getState()!.v).toBe(v);
  });

  it('runs a score race and ranks ties together', async () => {
    const a = await join('a');
    await settle();
    const b = await join('b');
    const c = await join('c');
    await settle();
    a.selectGame('hizhesap');
    a.start();
    await settle();
    const id = a.getState()!.round!.id;
    a.sendAction({ t: 'score', roundId: id, score: 5, done: false });
    b.sendAction({ t: 'score', roundId: id, score: 7, done: false });
    await settle();
    expect(c.getState()!.round!.race).toMatchObject({ a: { score: 5 }, b: { score: 7 } });
    a.sendAction({ t: 'score', roundId: id, score: 7, done: true });
    b.sendAction({ t: 'score', roundId: id, score: 7, done: true });
    c.sendAction({ t: 'score', roundId: id, score: 3, done: true });
    await settle();
    const s = c.getState()!;
    expect(s.phase).toBe('results');
    expect(s.round!.result!.ranking.map((g) => g.slice().sort())).toEqual([['a', 'b'], ['c']]);
    expect(s.scores).toMatchObject({ a: 10, b: 10, c: 4 });
  });

  it('closes a race at the deadline even if someone never reports', async () => {
    const a = await join('a');
    await settle();
    const b = await join('b');
    await settle();
    a.selectGame('hizhesap');
    a.start();
    await settle();
    const id = a.getState()!.round!.id;
    a.sendAction({ t: 'score', roundId: id, score: 4, done: true });
    await settle(60_000);
    expect(b.getState()!.phase).toBe('results');
    expect(b.getState()!.round!.result!.ranking).toEqual([['a'], ['b']]);
  });

  it('hands the room to the next player when the host leaves, keeping scores', async () => {
    const a = await join('a');
    await settle();
    const b = await join('b');
    const c = await join('c');
    await settle();
    a.selectGame('hizhesap');
    a.start();
    await settle();
    const id = a.getState()!.round!.id;
    for (const [r, score] of [[a, 1], [b, 9], [c, 2]] as const) r.sendAction({ t: 'score', roundId: id, score, done: true });
    await settle();
    expect(c.getState()!.scores).toMatchObject({ b: 10, c: 2, a: 2 });

    await a.leave();
    await settle();
    expect(b.isHost).toBe(true);
    const s = c.getState()!;
    expect(s.hostId).toBe('b');
    expect(s.scores).toMatchObject({ b: 10, c: 2 });
    expect(s.players.find((p) => p.id === 'a')?.connected).toBe(false);

    b.backToLobby();
    await settle();
    expect(c.getState()!.phase).toBe('lobby');
  });

  it('a late joiner gets the current state and does not take over', async () => {
    const a = await join('a');
    await settle();
    const b = await join('b');
    await settle();
    a.selectGame('hizhesap');
    await settle();
    const late = await join('late');
    await settle(500);
    expect(late.isHost).toBe(false);
    expect(late.getState()?.selectedGameId).toBe('hizhesap');
    expect(a.getState()?.hostId).toBe('a');
    expect(b.getState()?.players.map((p) => p.id)).toContain('late');
  });

  it('a seated player who stays away forfeits a head-to-head round', async () => {
    const a = await join('a');
    await settle();
    const b = await join('b');
    await settle();
    a.start();
    await settle();
    await b.leave();
    await settle(FORFEIT_MS - 1000);
    expect(a.getState()!.phase).toBe('playing');
    await settle(2000);
    expect(a.getState()!.phase).toBe('results');
    expect(a.getState()!.round!.result!.ranking).toEqual([['a'], ['b']]);
  });

  it('seats players who sat out first in 2-player games', async () => {
    const a = await join('a');
    await settle();
    await join('b');
    await join('c');
    await settle();
    a.start();
    await settle();
    const first = a.getState()!.round!.participants;
    a.backToLobby();
    a.start();
    await settle();
    const second = a.getState()!.round!.participants;
    const satOut = ['a', 'b', 'c'].find((id) => !first.includes(id))!;
    expect(second).toContain(satOut);
  });
});

describe('split brain', () => {
  it('two players who both think they host do not flood the room and converge', async () => {
    const a = await join('a');
    await settle();
    a.selectGame('hizhesap');
    // b's presence is "slow": it only sees itself at first.
    const me = { id: 'b', name: 'B', joinedAt: (clock += 10) };
    const raw = await transport.connect('ABCD', me);
    let release: ((p: Parameters<Parameters<typeof raw.onPeers>[0]>[0]) => void) | undefined;
    let sent = 0;
    const link = {
      ...raw,
      selfId: raw.selfId,
      send: (type: string, data: unknown) => {
        sent++;
        raw.send(type, data);
      },
      onPeers: (cb: (p: { id: string; name: string; joinedAt: number }[]) => void) => {
        release = cb;
        queueMicrotask(() => cb([me]));
        return () => {};
      },
    };
    const b = new RoomController(link, me, 'ABCD', { games: GAMES, settleMs: 50 });
    await settle(2000);
    expect(sent).toBeLessThan(20);
    expect(a.isHost).toBe(true);

    // Presence catches up: b yields and follows a.
    raw.onPeers((peers) => release?.(peers));
    await settle();
    a.selectGame('dortle');
    await settle();
    expect(b.isHost).toBe(false);
    expect(b.getState()?.hostId).toBe('a');
    expect(b.getState()?.selectedGameId).toBe('dortle');
  });
});

describe('scoring', () => {
  it('gives one point per player beaten', () => {
    expect(gamePoints([['a'], ['b', 'c'], ['d']])).toEqual({ a: 10, b: 7, c: 7, d: 1 });
    expect(gamePoints([['a', 'b']])).toEqual({ a: 10, b: 10 });
  });

  it('pays by score share so a narrow loss is worth almost a win', () => {
    // Şifre Kırıcı 30 - 27: the loser gets 6 instead of 1.
    expect(gamePoints([['a'], ['b']], 1, { a: 30, b: 27 })).toEqual({ a: 10, b: 6 });
    // A blowout stays near the bottom.
    expect(gamePoints([['a'], ['b']], 1, { a: 30, b: 0 })).toEqual({ a: 10, b: 1 });
    // Only the winner gets 10, even when a tie-break decided it.
    expect(gamePoints([['a'], ['b']], 1, { a: 12, b: 12 })).toEqual({ a: 10, b: 7 });
    // A lower place never earns more than a higher one; players who left get 1.
    expect(gamePoints([['a'], ['b'], ['c'], ['d']], 1, { a: 10, b: 6, c: 8 })).toEqual({ a: 10, b: 5, c: 5, d: 1 });
    // Weights still apply, ties share, and no usable scores fall back to placement.
    expect(gamePoints([['a', 'b'], ['c']], 1.5, { a: 4, b: 4, c: 2 })).toEqual({ a: 15, b: 15, c: 6 });
    expect(gamePoints([['a'], ['b']], 1, { a: 0, b: 0 })).toEqual({ a: 10, b: 1 });
  });

  it('ranks race scores with ties grouped', () => {
    const race = { a: { score: 3, done: true }, b: { score: 5, done: true }, c: { score: 3, done: true } };
    expect(raceRanking(race, ['a', 'b', 'c'])).toEqual([['b'], ['a', 'c']]);
  });
});

describe('hidden information', () => {
  it('never sends sealed bids to other players and survives a host hand-over', async () => {
    const a = await join('a');
    await settle();
    const b = await join('b');
    const c = await join('c');
    await settle();
    a.selectGame('gizliteklif');
    a.start();
    await settle();
    const id = a.getState()!.round!.id;
    const game = () => c.getState()!.round!.game as { bids: unknown; ready: string[]; turn: number; epoch: number };

    b.sendAction({ t: 'game', roundId: id, action: { card: 7 } });
    a.sendAction({ t: 'game', roundId: id, action: { card: 3 } });
    await settle();
    expect(game().ready.sort()).toEqual(['a', 'b']);
    expect(game().bids).toBeNull();
    expect((a.getState()!.round!.game as { bids: Record<string, number> }).bids).toEqual({ a: 3, b: 7 });
    // The host's own view is public too.
    expect((a.snapshot().state!.round!.game as { bids: unknown }).bids).toBeNull();

    // Host leaves before the reveal: the next host asks everyone to bid again.
    await a.leave();
    await settle();
    expect(b.isHost).toBe(true);
    expect(game()).toMatchObject({ ready: [], epoch: 1, turn: 1 });
    for (const [r, card] of [[b, 7], [c, 2]] as const) r.sendAction({ t: 'game', roundId: id, action: { card } });
    await settle();
    expect(game().turn).toBe(1); // a is still seated, waiting on a's bid
  });

  it('sends private game info only to its owner and plays on when a player leaves', async () => {
    const a = await join('a');
    await settle();
    const b = await join('b');
    const c = await join('c');
    await settle();
    a.selectGame('karala');
    a.start();
    await settle();
    const rooms = { a, b, c } as Record<string, RoomController>;
    const round = a.getState()!.round!;
    const full = round.game as { drawer: string; secret: { choices: string[] } };
    const drawer = full.drawer;
    // Shared state never holds the word choices; only the drawer's snapshot has them.
    for (const r of [a, b, c]) {
      expect((r.snapshot().state!.round!.game as { secret: unknown }).secret).toBeNull();
      const secret = r.snapshot().secret as { choices?: string[] } | null;
      if (r.selfId === drawer) expect(secret?.choices).toEqual(full.secret.choices);
      else expect(secret).toBeNull();
    }
    // Guests follow the host clock.
    expect(Math.abs(b.hostNow() - a.hostNow())).toBeLessThan(50);

    rooms[drawer].sendAction({ t: 'game', roundId: round.id, action: { t: 'pick', i: 1 } });
    await settle();
    const word = full.secret.choices[1];
    expect(rooms[drawer].snapshot().secret).toEqual({ word });
    expect((b.snapshot().state!.round!.game as { phase: string }).phase).toBe('draw');

    // A guesser who is not the host leaves for good: the round goes on without them.
    const leaver = ['b', 'c'].find((id) => id !== drawer)!;
    await rooms[leaver].leave();
    await settle(FORFEIT_MS + 500);
    const s = a.getState()!;
    expect(s.phase).toBe('playing');
    expect(s.round!.dropped).toEqual([leaver]);
    // Timers run on the host: the drawing ends, the word is revealed to everyone.
    await settle(90_000);
    const g = a.snapshot().state!.round!.game as { lastWord: string | null; turn: number };
    expect(g.lastWord).toBe(word);
  });
  it('batak: every player sees only their own hand and tricks are collected by the host', async () => {
    const ids = ['a', 'b', 'c', 'd'];
    const rooms: Record<string, RoomController> = {};
    for (const id of ids) {
      rooms[id] = await join(id);
      await settle();
    }
    rooms.a.selectGame('batak');
    rooms.a.start();
    await settle();
    const roundId = rooms.a.getState()!.round!.id;
    const pub = () => rooms.b.snapshot().state!.round!.game as { phase: string; turn: string | null; hands: object; trick: unknown[]; tricks: Record<string, number>; pauseEnd: number };
    const hand = (id: string) => (rooms[id].snapshot().secret as { hand: number[] } | null)?.hand ?? [];
    expect(pub().hands).toEqual({});
    for (const id of ids) expect(hand(id)).toHaveLength(13);
    expect(new Set(ids.flatMap(hand)).size).toBe(52);
    const send = (id: string, action: unknown) => rooms[id].sendAction({ t: 'game', roundId, action });
    // The first bidder bids 5, the rest pass, the bidder picks spades.
    const bidder = pub().turn!;
    send(bidder, { t: 'bid', n: 5 });
    await settle();
    for (let k = 0; k < 3; k++) {
      send(pub().turn!, { t: 'pass' });
      await settle();
    }
    expect(pub().turn).toBe(bidder);
    send(bidder, { t: 'trump', suit: 0 });
    await settle();
    expect(pub().phase).toBe('play');
    // Play one trick with each player's lowest playable card (from their own secret hand).
    const { legalCards } = await import('../src/games/batak/logic');
    for (let k = 0; k < 4; k++) {
      const g = rooms.a.getState()!.round!.game as { turn: string; trick: { by: string; card: number }[]; trump: 0; trumpBroken: boolean };
      const id = g.turn;
      const legal = legalCards(hand(id), g.trick, g.trump, g.trumpBroken);
      send(id, { t: 'play', card: legal[0] });
      await settle();
    }
    expect(pub().trick).toHaveLength(4);
    await settle(2000);
    expect(pub().trick).toHaveLength(0);
    expect(Object.values(pub().tricks).reduce((x, y) => x + y, 0)).toBe(1);
    for (const id of ids) expect(hand(id)).toHaveLength(12);
  });
});

