import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it } from 'vitest';
import {
  boardFromRows,
  cleanBoard,
  isPlausible,
  maxPlausible,
  nextPersonal,
  placeOf,
  submissionFor,
  SERVER_DEFAULT_CAP,
  type RecordRow,
} from '../src/core/records';
import type { Round } from '../src/core/roomState';
import { GAMES, findGame } from '../src/games/registry';
import { RecordStore, SupabaseRecords, type RemoteRecords } from '../src/net/records';
import sql from '../supabase/records.sql?raw';

const kule = findGame('kule')!;
const refleks = findGame('refleks')!;
const dortle = findGame('dortle')!;

function round(over: Partial<Round>): Round {
  return { id: 1, gameId: 'kule', seed: 7, level: 1, participants: ['a', 'b'], startedAt: 0, ...over };
}

function memoryKV() {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
}

describe('plausibility', () => {
  it('every race game has a positive cap per level', () => {
    for (const g of GAMES.filter((x) => x.kind === 'race')) {
      for (const l of [0, 1, 2]) expect(maxPlausible(g, l)).toBeGreaterThan(0);
    }
  });
  it('refleks cap is exact: six trials at the fastest human reaction', () => {
    expect(maxPlausible(refleks, 1)).toBe(6 * 600);
    expect(isPlausible(refleks, 1, 3600)).toBe(true);
    expect(isPlausible(refleks, 1, 3601)).toBe(false);
  });
  it('rejects zero, negative, fractional and huge scores', () => {
    expect(isPlausible(kule, 1, 0)).toBe(false);
    expect(isPlausible(kule, 1, -5)).toBe(false);
    expect(isPlausible(kule, 1, 1.5)).toBe(false);
    expect(isPlausible(kule, 1, 1e6)).toBe(false);
    expect(isPlausible(kule, 1, 42)).toBe(true);
  });
  it('a versus record is always one win', () => {
    expect(isPlausible(dortle, 1, 1)).toBe(true);
    expect(isPlausible(dortle, 1, 2)).toBe(false);
  });
});

describe('submissionFor', () => {
  const result = { ranking: [['a'], ['b']] };
  it('race: records my score at the round level', () => {
    const r = round({ level: 2, result, points: { a: 10, b: 1 }, race: { a: { score: 30, done: true }, b: { score: 4, done: true } } as Round['race'] });
    expect(submissionFor(kule, r, 'b', 'Ayşe')).toEqual({ gameId: 'kule', level: 2, player: 'Ayşe', kind: 'score', score: 4 });
  });
  it('race: nothing for a score of 0, spectators or skipped games', () => {
    const race = { a: { score: 0, done: true } } as Round['race'];
    expect(submissionFor(kule, round({ result, points: { a: 10 }, race }), 'a', 'A')).toBeNull();
    expect(submissionFor(kule, round({ result, points: { a: 10, b: 1 }, race: { a: { score: 5, done: true } } as Round['race'] }), 'c', 'C')).toBeNull();
    expect(submissionFor(kule, round({ result, points: {}, race: { a: { score: 5, done: true } } as Round['race'] }), 'a', 'A')).toBeNull();
  });
  it('versus: a win for the winner only, nothing on a draw', () => {
    const r = round({ gameId: 'dortle', result, points: { a: 13, b: 1 } });
    expect(submissionFor(dortle, r, 'a', 'Ali')).toEqual({ gameId: 'dortle', level: 1, player: 'Ali', kind: 'win', score: 1 });
    expect(submissionFor(dortle, r, 'b', 'Bora')).toBeNull();
    const draw = round({ gameId: 'dortle', result: { ranking: [['a', 'b']] }, points: { a: 13, b: 13 } });
    expect(submissionFor(dortle, draw, 'a', 'Ali')).toBeNull();
  });
  it('games without levels always record the default level', () => {
    const r = round({ gameId: 'dortle', level: 2, result, points: { a: 13, b: 1 } });
    expect(submissionFor(dortle, r, 'a', 'Ali')?.level).toBe(1);
  });
});

describe('tables', () => {
  const rows: RecordRow[] = [
    { gameId: 'kule', level: 1, player: 'Ali', kind: 'score', score: 20, at: 1 },
    { gameId: 'kule', level: 1, player: 'ali', kind: 'score', score: 35, at: 2 },
    { gameId: 'kule', level: 1, player: 'Can', kind: 'score', score: 35, at: 1 },
    { gameId: 'kule', level: 2, player: 'Efe', kind: 'score', score: 99, at: 1 },
    { gameId: 'kule', level: 1, player: 'Hile', kind: 'score', score: 999999, at: 1 },
  ];
  it('every score is its own line, per level, implausible dropped, earlier wins ties', () => {
    const b = boardFromRows(kule, 1, rows);
    expect(b.map((e) => [e.player, e.value])).toEqual([
      ['Can', 35],
      ['ali', 35],
      ['Ali', 20],
    ]);
    expect(boardFromRows(kule, 2, rows).map((e) => e.player)).toEqual(['Efe']);
    expect(placeOf(b, 'ALİ')).toBe(2);
    expect(placeOf(b, 'Zeynep')).toBe(0);
  });
  it('counts wins per player', () => {
    const w: RecordRow[] = [1, 2, 3].map((at) => ({ gameId: 'dortle', level: 1, player: at < 3 ? 'Ali' : 'Can', kind: 'win', score: 1, at }));
    expect(boardFromRows(dortle, 1, w).map((e) => [e.player, e.value])).toEqual([
      ['Ali', 2],
      ['Can', 1],
    ]);
  });
  it('cleans server tables and cuts them to size', () => {
    const many = Array.from({ length: 15 }, (_, i) => ({ player: `P${i}`, value: i + 1, at: 0 }));
    const b = cleanBoard(kule, 1, [...many, { player: 'X', value: 1e7, at: 0 }], 10);
    expect(b).toHaveLength(10);
    expect(b[0].value).toBe(15);
  });
  it('personal best only goes up; wins add up', () => {
    expect(nextPersonal('score', 10, 5)).toEqual({ value: 10, improved: false });
    expect(nextPersonal('score', 10, 12)).toEqual({ value: 12, improved: true });
    expect(nextPersonal('win', 2, 1)).toEqual({ value: 3, improved: true });
  });
});

describe('RecordStore', () => {
  const sub = { gameId: 'kule', level: 1, player: 'Ali', kind: 'score' as const, score: 25 };
  it('falls back to device tables when the server fails', async () => {
    const failing: RemoteRecords = {
      board: async () => {
        throw new Error('table missing');
      },
      insert: async () => {
        throw new Error('table missing');
      },
    };
    const store = new RecordStore(failing, memoryKV());
    const out = await store.submit(kule, sub, 'R:1:7');
    expect(out).toEqual({ personal: 25, improved: true, source: 'device' });
    const board = await store.board(kule, 1);
    expect(board.source).toBe('device');
    expect(board.entries[0]).toMatchObject({ player: 'Ali', value: 25 });
    expect(store.personal('kule', 1)).toBe(25);
  });
  it('never records the same round twice, nor implausible scores', async () => {
    const inserted: unknown[] = [];
    const remote: RemoteRecords = { board: async () => [], insert: async (s) => void inserted.push(s) };
    const store = new RecordStore(remote, memoryKV());
    expect((await store.submit(kule, sub, 'R:1:7'))?.source).toBe('online');
    expect(await store.submit(kule, sub, 'R:1:7')).toBeNull();
    expect(await store.submit(kule, { ...sub, score: 1e6 }, 'R:2:7')).toBeNull();
    expect(inserted).toHaveLength(1);
  });
  it('drops implausible lines coming from the server', async () => {
    const remote: RemoteRecords = {
      board: async () => [
        { player: 'Hile', value: 50000, at: 0 },
        { player: 'Ali', value: 40, at: 0 },
      ],
      insert: async () => {},
    };
    const board = await new RecordStore(remote, memoryKV()).board(kule, 1);
    expect(board).toEqual({ source: 'online', entries: [{ player: 'Ali', value: 40, at: 0 }] });
  });
});

describe('SupabaseRecords', () => {
  function fakeClient(data: unknown[]) {
    const calls: unknown[][] = [];
    const query: Record<string, unknown> = { then: (ok: (v: unknown) => void) => ok({ data, error: null }) };
    for (const m of ['from', 'select', 'eq', 'lte', 'order', 'limit'])
      query[m] = (...args: unknown[]) => {
        calls.push([m, ...args]);
        return query;
      };
    const client = { from: query.from } as unknown as SupabaseClient;
    return { calls, remote: new SupabaseRecords(async () => client) };
  }
  it('score tables read every round, so one player can hold several lines', async () => {
    const at = '2026-01-01T00:00:00Z';
    const { calls, remote } = fakeClient([
      { player: 'Ali', score: 46, created_at: at },
      { player: 'Ali ', score: 45, created_at: at },
    ]);
    const board = await new RecordStore(remote, memoryKV()).board(kule, 1);
    expect(board.entries.map((e) => [e.player, e.value])).toEqual([
      ['Ali', 46],
      ['Ali', 45],
    ]);
    expect(calls).toContainEqual(['from', 'game_records']);
    expect(calls).toContainEqual(['lte', 'score', maxPlausible(kule, 1)]);
  });
  it('win tables still count per player', async () => {
    const { calls, remote } = fakeClient([{ player: 'Ali', value: 3, at: '2026-01-01T00:00:00Z' }]);
    const board = await new RecordStore(remote, memoryKV()).board(dortle, 1);
    expect(board.entries.map((e) => [e.player, e.value])).toEqual([['Ali', 3]]);
    expect(calls).toContainEqual(['from', 'game_leaderboard']);
  });
});

describe('supabase/records.sql', () => {
  it('server caps match the games', () => {
    const caps = new Map<string, number[]>();
    for (const m of sql.matchAll(/when '(\w+)' then \(array\[([\d, ]+)\]\)/g)) caps.set(m[1], m[2].split(',').map(Number));
    expect(caps.size).toBeGreaterThan(0);
    for (const g of GAMES.filter((x) => x.kind === 'race')) {
      const mine = g.levels!.map((_, l) => l).map((l) => maxPlausible(g, l));
      // Games missing from the SQL use the server default of 5000: their caps must stay below it.
      if (caps.has(g.id)) expect(caps.get(g.id), g.id).toEqual(mine);
      else for (const c of mine) expect(c, g.id).toBeLessThanOrEqual(SERVER_DEFAULT_CAP);
    }
  });
});
