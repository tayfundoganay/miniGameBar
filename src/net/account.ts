import type { SupabaseClient } from '@supabase/supabase-js';
import {
  ACHIEVEMENTS,
  applyDelta,
  cleanProgress,
  emptyProgress,
  favoriteDelta,
  levelInfo,
  newlyUnlocked,
  starredGames,
  totalXp,
  type Achievement,
  type AchievementContext,
  type Delta,
  type LevelInfo,
  type Progress,
} from '../core/achievements';
import { supabaseConfig } from './index';
import { supabaseClient } from './supabaseClient';

/**
 * Optional accounts (`supabase/accounts.sql`). Playing never needs one: with
 * no account nothing here runs. With one, every finished round adds to the
 * account's progress and unlocks achievements.
 *
 * The login key stays in this browser's storage; the server keeps only its
 * hash. Changes that could not reach the server wait on the device and are
 * sent with the next one, so a dropped connection loses nothing.
 */

export interface Profile {
  username: string;
  /** Kept for password resets; null for accounts made before e-mails were asked. */
  email: string | null;
  createdAt: string;
  progress: Progress;
  /** Achievement id → when it was unlocked (ISO time). */
  achievements: Record<string, string>;
}

/** Server calls; `SupabaseAccountRemote` in production, a fake in tests. */
export interface AccountRemote {
  call(fn: string, args: Record<string, unknown>): Promise<unknown>;
}

export class AccountError extends Error {
  constructor(
    message: string,
    /** True when the login key is no longer valid. */
    readonly signedOut = false,
  ) {
    super(message);
  }
}

interface KV {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

interface Pending {
  key: string;
  delta: Delta | null;
}

const TOKEN_KEY = 'mgb.account.token';
const PROFILE_KEY = 'mgb.account.profile';
const PENDING_KEY = 'mgb.account.pending';
const SENT_KEY = 'mgb.account.sent';
const MAX_PENDING = 50;
const MAX_SENT = 300;

export type AccountStatus = 'off' | 'guest' | 'in';

export class AccountStore {
  private token: string | null = null;
  private profile: Profile | null = null;
  private listeners = new Set<() => void>();
  private unlockListeners = new Set<(a: Achievement[]) => void>();
  private chain: Promise<unknown> = Promise.resolve();

  constructor(
    private remote: AccountRemote | null,
    private kv: KV | null,
    private ctx: () => AchievementContext,
  ) {
    if (!remote) return;
    this.token = this.read(TOKEN_KEY);
    if (this.token) this.profile = parseProfile(this.readJson(PROFILE_KEY));
  }

  /** `off`: accounts need the online server (not in `?yerel` mode). */
  get status(): AccountStatus {
    if (!this.remote) return 'off';
    return this.token ? 'in' : 'guest';
  }

  get me(): Profile | null {
    return this.token ? this.profile : null;
  }

  /** Level of the signed-in player, or undefined for guests. */
  get level(): LevelInfo | undefined {
    const p = this.me;
    return p ? levelInfo(totalXp(p.progress, Object.keys(p.achievements).length)) : undefined;
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  /** Called with achievements unlocked on this device. */
  onUnlock(fn: (a: Achievement[]) => void): () => void {
    this.unlockListeners.add(fn);
    return () => this.unlockListeners.delete(fn);
  }

  async register(username: string, password: string, email: string): Promise<void> {
    const res = await this.callRemote('account_register', { u: username.trim(), pw: password, mail: email.trim() });
    this.signIn(res);
  }

  /** Adds or changes the account's e-mail (the password confirms it). */
  async setEmail(password: string, email: string): Promise<void> {
    if (!this.token) return;
    const p = parseProfile(await this.callRemote('account_set_email', { tok: this.token, pw: password, mail: email.trim() }));
    if (p) this.setProfile({ ...p, achievements: { ...p.achievements, ...this.profile?.achievements } });
  }

  async login(username: string, password: string): Promise<void> {
    const res = await this.callRemote('account_login', { u: username.trim(), pw: password });
    if (!res) throw new AccountError('Kullanıcı adı ya da şifre yanlış.');
    this.signIn(res);
  }

  /** Calls a server function as the signed-in account (`tok` is added). */
  async rpc(fn: string, args: Record<string, unknown>): Promise<unknown> {
    if (!this.token) throw new AccountError('Önce giriş yap.', true);
    try {
      return await this.callRemote(fn, { tok: this.token, ...args });
    } catch (e) {
      if (e instanceof AccountError && e.signedOut) this.clear();
      throw e;
    }
  }

  async logout(): Promise<void> {
    const tok = this.token;
    this.clear();
    if (tok) await this.callRemote('account_logout', { tok }).catch(() => {});
  }

  /** Deletes the account and all its data. */
  async deleteAccount(password: string): Promise<void> {
    if (!this.token) return;
    await this.callRemote('account_delete', { tok: this.token, pw: password });
    this.clear();
  }

  /** Reloads the profile from the server and sends changes left on the device. */
  refresh(): Promise<void> {
    return this.queue(async () => {
      if (!this.token) return;
      try {
        const p = parseProfile(await this.callRemote('account_me', { tok: this.token }));
        if (p) this.setProfile(this.withLateUnlocks(p));
        await this.flush();
      } catch (e) {
        if (e instanceof AccountError && e.signedOut) this.clear();
      }
    });
  }

  /**
   * Adds a change to the account. `key` identifies the event (a round, a
   * tournament) so a re-render or reload never counts it twice. Returns the
   * achievements this change unlocked.
   */
  record(key: string, delta: Delta | null): Promise<Achievement[]> {
    return this.queue(async () => {
      if (!this.token || !this.profile) return [];
      const sent = this.readJson<string[]>(SENT_KEY) ?? [];
      if (sent.includes(key)) return [];
      this.writeJson(SENT_KEY, [...sent, key].slice(-MAX_SENT));
      // Show the result at once; the server copy follows.
      const before = this.profile;
      const progress = delta ? applyDelta(before.progress, delta) : before.progress;
      const fresh = newlyUnlocked(progress, before.achievements, this.ctx());
      const now = new Date().toISOString();
      const achievements = { ...before.achievements };
      for (const a of fresh) achievements[a.id] = now;
      this.setProfile({ ...before, progress, achievements });
      if (fresh.length) for (const fn of this.unlockListeners) fn(fresh);
      const pending = this.readJson<Pending[]>(PENDING_KEY) ?? [];
      this.writeJson(PENDING_KEY, [...pending, { key, delta }].slice(-MAX_PENDING));
      await this.flush().catch(() => {});
      return fresh;
    });
  }

  /** Games starred on the account, or null when nobody is signed in. */
  get favorites(): string[] | null {
    return this.me ? starredGames(this.me.progress) : null;
  }

  /**
   * Stars or unstars games on the account. Shows at once and waits on the
   * device while the server is unreachable. Resolves to whether the server
   * has the change.
   */
  setFavorites(ids: readonly string[], on: boolean): Promise<boolean> {
    if (!this.token || !this.profile || !ids.length) return Promise.resolve(false);
    const token = this.token;
    const delta = favoriteDelta(ids, on);
    const keys = new Set(Object.keys(delta.set!));
    // An older waiting star change for the same games is out of date.
    const pending = (this.readJson<Pending[]>(PENDING_KEY) ?? []).filter(
      (p) => !p.key.startsWith('fav:') || !Object.keys(p.delta?.set ?? {}).every((k) => keys.has(k)),
    );
    const key = `fav:${Date.now()}:${Math.random().toString(36).slice(2)}`;
    this.writeJson(PENDING_KEY, [...pending, { key, delta }].slice(-MAX_PENDING));
    this.setProfile({ ...this.profile, progress: applyDelta(this.profile.progress, delta) });
    return this.queue(async () => {
      try {
        await this.flush();
        return this.token === token;
      } catch {
        return false;
      }
    });
  }

  /** Sends waiting changes, one call each, oldest first. */
  private async flush(): Promise<void> {
    let pending = this.readJson<Pending[]>(PENDING_KEY) ?? [];
    while (pending.length && this.token) {
      const [next] = pending;
      const local = this.profile;
      const unlocks = local ? Object.keys(local.achievements) : [];
      try {
        const res = parseProfile(await this.callRemote('account_sync', { tok: this.token, delta: next.delta, unlocks }));
        if (res) this.setProfile(this.withLateUnlocks(res));
      } catch (e) {
        if (e instanceof AccountError && e.signedOut) this.clear();
        throw e;
      }
      pending = (this.readJson<Pending[]>(PENDING_KEY) ?? []).filter((p) => p.key !== next.key);
      this.writeJson(PENDING_KEY, pending);
    }
  }

  /**
   * The server's progress can be ahead of this device (another tab played
   * too): achievements it reached are unlocked here and sent next time.
   */
  private withLateUnlocks(p: Profile): Profile {
    const fresh = newlyUnlocked(p.progress, p.achievements, this.ctx());
    if (!fresh.length) return p;
    const now = new Date().toISOString();
    const achievements = { ...p.achievements };
    for (const a of fresh) achievements[a.id] = now;
    const pending = this.readJson<Pending[]>(PENDING_KEY) ?? [];
    if (!pending.some((x) => x.delta === null)) this.writeJson(PENDING_KEY, [...pending, { key: `unlock:${Date.now()}`, delta: null }]);
    for (const fn of this.unlockListeners) fn(fresh);
    return { ...p, achievements };
  }

  private signIn(res: unknown): void {
    const r = (res ?? {}) as { token?: unknown; profile?: unknown };
    const profile = parseProfile(r.profile);
    if (typeof r.token !== 'string' || !profile) throw new AccountError('Sunucudan beklenmeyen yanıt geldi.');
    this.token = r.token;
    this.write(TOKEN_KEY, r.token);
    this.kv?.removeItem(PENDING_KEY);
    this.setProfile(profile);
  }

  private clear(): void {
    this.token = null;
    this.profile = null;
    for (const k of [TOKEN_KEY, PROFILE_KEY, PENDING_KEY]) {
      try {
        this.kv?.removeItem(k);
      } catch {
        /* storage blocked */
      }
    }
    this.emit();
  }

  private setProfile(p: Profile | null): void {
    if (!p) return;
    // Star changes still on their way win over an older server copy.
    const waiting = (this.readJson<Pending[]>(PENDING_KEY) ?? []).filter((x) => x.key.startsWith('fav:') && x.delta);
    p = { ...p, progress: waiting.reduce((acc, x) => applyDelta(acc, x.delta!), p.progress) };
    this.profile = p;
    this.writeJson(PROFILE_KEY, p);
    this.emit();
  }

  private emit(): void {
    for (const fn of this.listeners) fn();
  }

  private queue<T>(job: () => Promise<T>): Promise<T> {
    const run = this.chain.then(job, job);
    this.chain = run.catch(() => {});
    return run;
  }

  private async callRemote(fn: string, args: Record<string, unknown>): Promise<unknown> {
    if (!this.remote) throw new AccountError('Hesaplar sadece çevrim içi modda kullanılabilir.');
    return this.remote.call(fn, args);
  }

  private read(key: string): string | null {
    try {
      return this.kv?.getItem(key) ?? null;
    } catch {
      return null;
    }
  }

  private write(key: string, value: string): void {
    try {
      this.kv?.setItem(key, value);
    } catch {
      /* storage full or blocked */
    }
  }

  private readJson<T>(key: string): T | null {
    try {
      const v = this.read(key);
      return v ? (JSON.parse(v) as T) : null;
    } catch {
      return null;
    }
  }

  private writeJson(key: string, value: unknown): void {
    this.write(key, JSON.stringify(value));
  }
}

/** Same check as the server's `account_clean_email`. */
export function isEmail(s: string): boolean {
  const m = s.trim();
  return m.length <= 254 && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(m);
}

/** Reads a profile from untrusted JSON, or null. */
export function parseProfile(raw: unknown): Profile | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.username !== 'string' || !r.username) return null;
  const achievements: Record<string, string> = {};
  const known = new Set(ACHIEVEMENTS.map((a) => a.id));
  if (r.achievements && typeof r.achievements === 'object') {
    for (const [k, v] of Object.entries(r.achievements)) if (known.has(k)) achievements[k] = String(v);
  }
  return {
    username: r.username,
    email: typeof r.email === 'string' && r.email ? r.email : null,
    createdAt: typeof r.createdAt === 'string' ? r.createdAt : '',
    progress: r.progress ? cleanProgress(r.progress) : emptyProgress(),
    achievements,
  };
}

/** Supabase implementation: the `account_*` functions of `supabase/accounts.sql`. */
export class SupabaseAccountRemote implements AccountRemote {
  constructor(private client: () => Promise<SupabaseClient>) {}

  async call(fn: string, args: Record<string, unknown>): Promise<unknown> {
    let res;
    try {
      res = await (await this.client()).rpc(fn, args);
    } catch {
      throw new AccountError('Sunucuya ulaşılamadı. Bağlantını kontrol edip yeniden dene.');
    }
    const { data, error } = res;
    if (!error) return data;
    if (error.code === '28000') throw new AccountError('Oturumun kapanmış, yeniden giriş yap.', true);
    if (error.code === 'PGRST202' || error.code === '42883') {
      const file = fn === 'deniz' ? 'deniz' : 'accounts';
      throw new AccountError(`${file === 'deniz' ? 'Sis Denizi' : 'Hesap sistemi'} sunucuda henüz kurulmamış (supabase/${file}.sql).`);
    }
    if (['22023', '23505', '28P01'].includes(error.code ?? '')) throw new AccountError(`${error.message}.`);
    throw new AccountError('Sunucu isteği tamamlayamadı. Biraz sonra yeniden dene.');
  }
}

let shared: AccountStore | undefined;
let context: AchievementContext = { totalGames: 0 };

/** Tells the store how many games the site has (for "play them all"). */
export function setAchievementContext(ctx: AchievementContext): void {
  context = ctx;
}

export function achievementContext(): AchievementContext {
  return context;
}

/** The account store of this page. */
export function getAccount(): AccountStore {
  if (shared) return shared;
  const cfg = supabaseConfig();
  const remote = cfg ? new SupabaseAccountRemote(() => supabaseClient(cfg.url, cfg.key)) : null;
  let kv: KV | null = null;
  try {
    kv = typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    kv = null;
  }
  shared = new AccountStore(remote, kv, achievementContext);
  return shared;
}
