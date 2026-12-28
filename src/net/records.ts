import type { SupabaseClient } from '@supabase/supabase-js';
import {
  BOARD_MAX,
  boardFromRows,
  boardKey,
  cleanBoard,
  cleanName,
  isPlausible,
  maxPlausible,
  nextPersonal,
  recordKind,
  type BoardEntry,
  type RecordKind,
  type RecordRow,
  type RecordSubmission,
} from '../core/records';
import { NIGHTMARE, levelFor, type GameDefinition } from '../core/types';
import { supabaseConfig } from './index';
import { supabaseClient } from './supabaseClient';

/**
 * Storage for all-time records. Online the tables live in Supabase
 * (`supabase/records.sql`); when that is not reachable, or in `?yerel` mode,
 * the tables of this device are shown instead. Every submission is also kept
 * on the device, so the fallback is never empty for your own games.
 */

/** Server side of the records: the `game_records` table (scores) and `game_leaderboard` view (win counts). */
export interface RemoteRecords {
  /** Best lines first, none above `max` when it is given. */
  board(gameId: string, level: number, kind: RecordKind, limit: number, max?: number): Promise<BoardEntry[]>;
  insert(sub: RecordSubmission): Promise<void>;
}

export type BoardSource = 'online' | 'device';

export interface Board {
  entries: BoardEntry[];
  source: BoardSource;
}

export interface SubmitOutcome {
  /** Personal best (or win count) on this device after the round. */
  personal: number;
  /** True when the score beat the old personal best (always true for a win). */
  improved: boolean;
  /** Where the submission was stored. */
  source: BoardSource;
}

interface KV {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const ROWS_KEY = 'mgb.records.rows';
const MINE_KEY = 'mgb.records.mine';
const SENT_KEY = 'mgb.records.sent';
const MAX_ROWS = 1500;
const MAX_SENT = 200;
/** After a server error, use the device tables for this long before trying again. */
const RETRY_MS = 60_000;
/** Server tables are cached this long. */
const CACHE_MS = 30_000;

export class RecordStore {
  private downUntil = 0;
  private cache = new Map<string, { at: number; board: Board }>();
  private listeners = new Set<() => void>();

  constructor(
    private remote: RemoteRecords | null,
    private kv: KV | null,
    private clock: () => number = Date.now,
  ) {}

  /** False in `?yerel` mode: only this device's tables exist. */
  get hasServer(): boolean {
    return !!this.remote;
  }

  /** Called after every submission, so open tables can reload. */
  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  /** All-time table of a game at a level, best first (up to BOARD_MAX lines). */
  async board(game: GameDefinition, level: number): Promise<Board> {
    const lvl = levelFor(game, level);
    const key = boardKey(game.id, lvl);
    const hit = this.cache.get(key);
    if (hit && this.clock() - hit.at < CACHE_MS) return hit.board;
    let board: Board;
    if (this.remoteUp()) {
      try {
        const kind = recordKind(game);
        const max = kind === 'score' ? maxPlausible(game, lvl) : undefined;
        const raw = await this.remote!.board(game.id, lvl, kind, BOARD_MAX, max);
        board = { entries: cleanBoard(game, lvl, raw), source: 'online' };
      } catch {
        this.downUntil = this.clock() + RETRY_MS;
        board = this.deviceBoard(game, lvl);
      }
    } else {
      board = this.deviceBoard(game, lvl);
    }
    this.cache.set(key, { at: this.clock(), board });
    return board;
  }

  /** Personal best score (or number of wins) on this device. */
  personal(gameId: string, level: number): number | undefined {
    const v = this.readJson<Record<string, number>>(MINE_KEY, {})[boardKey(gameId, level)];
    return typeof v === 'number' && v > 0 ? v : undefined;
  }

  /**
   * Records one finished round. `roundKey` identifies the round (room, round
   * id, seed) so a re-render or a page reload never records it twice. Returns
   * null when the round was already recorded or the score is implausible.
   */
  async submit(game: GameDefinition, sub: RecordSubmission, roundKey: string): Promise<SubmitOutcome | null> {
    if (!isPlausible(game, sub.level, sub.score)) return null;
    const sent = this.readJson<string[]>(SENT_KEY, []);
    if (sent.includes(roundKey)) return null;
    this.writeJson(SENT_KEY, [...sent, roundKey].slice(-MAX_SENT));

    const key = boardKey(sub.gameId, sub.level);
    const mine = this.readJson<Record<string, number>>(MINE_KEY, {});
    const next = nextPersonal(sub.kind, mine[key], sub.score);
    mine[key] = next.value;
    this.writeJson(MINE_KEY, mine);
    const rows = this.readJson<RecordRow[]>(ROWS_KEY, []);
    this.writeJson(ROWS_KEY, [...rows, { ...sub, at: this.clock() }].slice(-MAX_ROWS));

    let source: BoardSource = 'device';
    if (this.remoteUp()) {
      try {
        await this.remote!.insert(sub);
        source = 'online';
      } catch {
        // A server without the Kâbus update of records.sql refuses only that level: the rest still works.
        if (sub.level !== NIGHTMARE) this.downUntil = this.clock() + RETRY_MS;
      }
    }
    this.cache.delete(key);
    for (const fn of this.listeners) fn();
    return { personal: next.value, improved: next.improved, source };
  }

  private remoteUp(): boolean {
    return !!this.remote && this.clock() >= this.downUntil;
  }

  private deviceBoard(game: GameDefinition, level: number): Board {
    return { entries: boardFromRows(game, level, this.readJson<RecordRow[]>(ROWS_KEY, [])), source: 'device' };
  }

  private readJson<T>(key: string, fallback: T): T {
    try {
      const v = this.kv?.getItem(key);
      if (!v) return fallback;
      const parsed = JSON.parse(v);
      return Array.isArray(fallback) === Array.isArray(parsed) && parsed && typeof parsed === 'object' ? parsed : fallback;
    } catch {
      return fallback;
    }
  }

  private writeJson(key: string, value: unknown): void {
    try {
      this.kv?.setItem(key, JSON.stringify(value));
    } catch {
      /* private mode or full storage: records are just not kept on this device */
    }
  }
}

/** Supabase implementation of the server side. */
export class SupabaseRecords implements RemoteRecords {
  constructor(private client: () => Promise<SupabaseClient>) {}

  async board(gameId: string, level: number, kind: RecordKind, limit: number, max?: number): Promise<BoardEntry[]> {
    if (kind === 'score') return this.scores(gameId, level, limit, max);
    const { data, error } = await (await this.client())
      .from('game_leaderboard')
      .select('player,value,at')
      .eq('game_id', gameId)
      .eq('level', level)
      .eq('kind', kind)
      .order('value', { ascending: false })
      .order('at', { ascending: true })
      .limit(limit);
    if (error) throw error;
    return (data ?? []).map((r: { player: string; value: number; at: string }) => ({
      player: String(r.player),
      value: Number(r.value),
      at: Date.parse(r.at) || 0,
    }));
  }

  /** Every round is its own line, so a player can appear more than once. */
  private async scores(gameId: string, level: number, limit: number, max?: number): Promise<BoardEntry[]> {
    let query = (await this.client())
      .from('game_records')
      .select('player,score,created_at')
      .eq('game_id', gameId)
      .eq('level', level)
      .eq('kind', 'score');
    if (max !== undefined) query = query.lte('score', max);
    const { data, error } = await query
      .order('score', { ascending: false })
      .order('created_at', { ascending: true })
      .limit(limit);
    if (error) throw error;
    return (data ?? []).map((r: { player: string; score: number; created_at: string }) => ({
      player: cleanName(r.player),
      value: Number(r.score),
      at: Date.parse(r.created_at) || 0,
    }));
  }

  async insert(sub: RecordSubmission): Promise<void> {
    const { error } = await (await this.client()).from('game_records').insert({
      game_id: sub.gameId,
      level: sub.level,
      player: sub.player,
      kind: sub.kind,
      score: sub.score,
    });
    if (error) throw error;
  }
}

let shared: RecordStore | undefined;

/** The records store of this page. */
export function getRecords(): RecordStore {
  if (shared) return shared;
  const cfg = supabaseConfig();
  const remote = cfg
    ? new SupabaseRecords(() => supabaseClient(cfg.url, cfg.key))
    : null;
  let kv: KV | null = null;
  try {
    kv = typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    kv = null;
  }
  shared = new RecordStore(remote, kv);
  return shared;
}
