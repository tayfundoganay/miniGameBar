import type { SupabaseClient } from '@supabase/supabase-js';
import { useEffect, useState } from 'preact/hooks';
import type { GameDefinition } from '../core/types';
import { GAMES } from '../games/registry';
import { supabaseConfig } from './index';
import { supabaseClient } from './supabaseClient';

/**
 * Which games are switched off by the site's admin (`?yonetim`). Switched-off
 * games disappear from the lobby, the multi-game builder and the tournament
 * draw. Online the list lives in Supabase (`supabase/game_switches.sql`) and
 * is shared by everyone; it is also cached on the device so the lobby shows
 * the right games before the server answers. In `?yerel` mode the list is
 * only kept on this device and needs no password.
 *
 * The admin also picks which games a random tournament may draw. A game taken
 * out of tournaments is stored in the same list under `turnuva-<game id>`, so
 * it needs no table of its own. A game that is not listed can be drawn.
 */

/** Server side: the `game_switches` table and the password-checked functions. */
export interface RemoteSwitches {
  /** Ids of the games that are switched off. */
  disabled(): Promise<string[]>;
  checkPassword(password: string): Promise<boolean>;
  set(password: string, gameId: string, enabled: boolean): Promise<void>;
}

interface KV {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const CACHE_KEY = 'mgb.disabledGames';
/** The list is fetched again when a page asks for it after this long. */
const REFRESH_MS = 60_000;

/** The games that are not switched off, in their usual order. */
export function activeGames(games: GameDefinition[], disabled: ReadonlySet<string>): GameDefinition[] {
  return games.filter((g) => !disabled.has(g.id));
}

const TOURNAMENT_PREFIX = 'turnuva-';

/** Key of a game's tournament switch in the list. */
export function tournamentKey(gameId: string): string {
  return TOURNAMENT_PREFIX + gameId;
}

/** The games a random tournament may draw: switched on, left in by the admin and not for adults only. */
export function tournamentGames(games: GameDefinition[], disabled: ReadonlySet<string>): GameDefinition[] {
  return activeGames(games, disabled).filter((g) => !g.adult && !disabled.has(tournamentKey(g.id)));
}

/** Changes sent to the server at the same time by `setMany`. */
const SET_BATCH = 8;

export class GameSwitches {
  private off: Set<string>;
  private listeners = new Set<() => void>();
  private loadedAt = -Infinity;
  private loading: Promise<void> | null = null;

  constructor(
    private remote: RemoteSwitches | null,
    private kv: KV | null,
    private clock: () => number = Date.now,
  ) {
    this.off = new Set(this.readCache());
  }

  /** False in `?yerel` mode: the list is kept on this device only. */
  get hasServer(): boolean {
    return !!this.remote;
  }

  /** Switched-off keys, as last known: game ids, and `tournamentKey`s of games left out of tournaments. */
  get disabled(): ReadonlySet<string> {
    return this.off;
  }

  isEnabled(gameId: string): boolean {
    return !this.off.has(gameId);
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  /** Fetches the list from the server, at most once a minute unless forced. */
  refresh(force = false): Promise<void> {
    if (!this.remote) return Promise.resolve();
    if (this.loading) return this.loading;
    if (!force && this.clock() - this.loadedAt < REFRESH_MS) return Promise.resolve();
    this.loading = this.remote
      .disabled()
      .then((ids) => {
        this.loadedAt = this.clock();
        this.apply(ids);
      })
      .catch(() => {
        /* offline: keep the cached list and try again on the next refresh */
      })
      .finally(() => {
        this.loading = null;
      });
    return this.loading;
  }

  async checkPassword(password: string): Promise<boolean> {
    return this.remote ? this.remote.checkPassword(password) : true;
  }

  /** Switches a game on or off. Online this needs the admin password. */
  async set(password: string, gameId: string, enabled: boolean): Promise<void> {
    if (this.remote) await this.remote.set(password, gameId, enabled);
    const next = new Set(this.off);
    if (enabled) next.delete(gameId);
    else next.add(gameId);
    this.apply([...next]);
  }

  /**
   * Puts games in the tournament pool or takes them out. When some changes
   * fail, the ones that were saved still count and the first error is thrown.
   */
  async setTournament(password: string, gameIds: string[], included: boolean): Promise<void> {
    const keys = gameIds.map(tournamentKey).filter((k) => this.off.has(k) === included);
    const saved: string[] = [];
    const errors: unknown[] = [];
    for (let i = 0; i < keys.length && !errors.length; i += SET_BATCH) {
      const batch = keys.slice(i, i + SET_BATCH);
      const results = await Promise.allSettled(batch.map((k) => this.remote?.set(password, k, included)));
      results.forEach((r, j) => (r.status === 'fulfilled' ? saved.push(batch[j]) : errors.push(r.reason)));
    }
    const next = new Set(this.off);
    for (const k of saved) {
      if (included) next.delete(k);
      else next.add(k);
    }
    this.apply([...next]);
    if (errors.length) throw errors[0];
  }

  private apply(ids: string[]): void {
    const next = new Set(ids);
    if (next.size === this.off.size && [...next].every((id) => this.off.has(id))) return;
    this.off = next;
    try {
      this.kv?.setItem(CACHE_KEY, JSON.stringify([...next]));
    } catch {
      /* not cached */
    }
    for (const fn of this.listeners) fn();
  }

  private readCache(): string[] {
    try {
      const v = JSON.parse(this.kv?.getItem(CACHE_KEY) ?? '[]');
      return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
    } catch {
      return [];
    }
  }
}

/** Supabase implementation of the server side. */
export class SupabaseSwitches implements RemoteSwitches {
  constructor(private client: () => Promise<SupabaseClient>) {}

  async disabled(): Promise<string[]> {
    const { data, error } = await (await this.client()).from('game_switches').select('game_id').eq('enabled', false);
    if (error) throw error;
    return (data ?? []).map((r: { game_id: string }) => String(r.game_id));
  }

  async checkPassword(password: string): Promise<boolean> {
    const { data, error } = await (await this.client()).rpc('admin_check', { pw: password });
    if (error) throw error;
    return data === true;
  }

  async set(password: string, gameId: string, enabled: boolean): Promise<void> {
    const { error } = await (await this.client()).rpc('admin_set_game', { pw: password, g: gameId, is_enabled: enabled });
    if (error) throw error;
  }
}

let shared: GameSwitches | undefined;

/** The game switches of this page. */
export function getGameSwitches(): GameSwitches {
  if (shared) return shared;
  const cfg = supabaseConfig();
  let kv: KV | null = null;
  try {
    kv = typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    kv = null;
  }
  shared = new GameSwitches(cfg ? new SupabaseSwitches(() => supabaseClient(cfg.url, cfg.key)) : null, kv);
  return shared;
}

/** Switched-off keys (see `GameSwitches.disabled`); re-renders when the list changes. */
export function useDisabledGames(): ReadonlySet<string> {
  const sw = getGameSwitches();
  const [off, setOff] = useState(sw.disabled);
  useEffect(() => {
    const update = () => setOff(sw.disabled);
    const stop = sw.subscribe(update);
    update();
    void sw.refresh();
    return stop;
  }, []);
  return off;
}

/** Games that are switched on; re-renders when the list changes. */
export function useActiveGames(): GameDefinition[] {
  return activeGames(GAMES, useDisabledGames());
}

/** Games a random tournament may draw; re-renders when the list changes. */
export function useTournamentGames(): GameDefinition[] {
  return tournamentGames(GAMES, useDisabledGames());
}
