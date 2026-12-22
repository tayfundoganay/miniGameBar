import { describe, expect, it } from 'vitest';
import {
  ACHIEVEMENTS,
  ACHIEVEMENT_XP,
  applyDelta,
  cleanProgress,
  emptyProgress,
  favoriteGames,
  levelInfo,
  newlyUnlocked,
  recordDelta,
  roundDelta,
  totalXp,
  tournamentDelta,
  xpForNext,
  type Progress,
  type RoundOutcome,
} from '../src/core/achievements';
import { connectFavorites, favorites, setFavoriteStore, toggleFavorite } from '../src/core/favorites';
import { cleanMeta } from '../src/net/transport';
import { syncPlayers, type RoomState } from '../src/core/roomState';
import { AccountError, AccountStore, isEmail, parseProfile, type AccountRemote } from '../src/net/account';
import sql from '../supabase/accounts.sql?raw';

const ctx = { totalGames: 60 };

function outcome(over: Partial<RoundOutcome> = {}): RoundOutcome {
  return { gameId: 'dortle', tags: ['Klasik'], race: false, team: false, players: 2, won: false, points: 4, hour: 15, ...over };
}

function play(p: Progress, over: Partial<RoundOutcome>): Progress {
  return applyDelta(p, roundDelta(outcome(over), p));
}

describe('progress', () => {
  it('counts rounds, wins, XP and games', () => {
    let p = emptyProgress();
    p = play(p, { won: true, points: 10 });
    p = play(p, { gameId: 'kule', race: true, won: false, points: 6.6 });
    expect(p.n.played).toBe(2);
    expect(p.n.wins).toBe(1);
    expect(p.n.xp).toBe(17);
    expect(p.n['p:dortle']).toBe(1);
    expect(p.n['w:dortle']).toBe(1);
    expect(p.s.games).toEqual(['dortle', 'kule']);
    expect(p.s.wonGames).toEqual(['dortle']);
  });

  it('keeps the win streak and the best streak', () => {
    let p = emptyProgress();
    for (let i = 0; i < 3; i++) p = play(p, { won: true });
    expect(p.n.streak).toBe(3);
    p = play(p, { won: false });
    expect(p.n.streak).toBe(0);
    expect(p.n.bestStreak).toBe(3);
    // A solo practice run does not break a streak.
    p = play(p, { won: true });
    p = play(p, { players: 1, race: true });
    expect(p.n.streak).toBe(1);
  });

  it('counts special wins', () => {
    let p = emptyProgress();
    p = play(p, { won: true, team: true, level: 2, tags: ['Kart'], players: 8 });
    p = play(p, { won: true, race: true, hour: 2, tags: ['Parti'] });
    expect(p.n).toMatchObject({ teamWins: 1, legendWins: 1, cardWins: 1, crowd: 1, raceWins: 1, night: 1, party: 1 });
  });

  it('ignores malformed changes like the server does', () => {
    const p = applyDelta(emptyProgress(), {
      add: { 'bad key!': 1, huge: 5000, neg: -1, ok: 2.7 },
      set: { s: 2_000_000 },
      union: { games: ['dortle', 'BAD', 3 as unknown as string] },
    });
    expect(p.n).toEqual({ ok: 2 });
    expect(p.s).toEqual({ games: ['dortle'] });
  });

  it('reads stored progress defensively', () => {
    expect(cleanProgress(null)).toEqual(emptyProgress());
    expect(cleanProgress({ n: { a: 1, b: 'x' }, s: { games: ['kule', 5] } })).toEqual({ n: { a: 1 }, s: { games: ['kule'] } });
  });

  it('turns tournaments and records into changes', () => {
    expect(applyDelta(emptyProgress(), tournamentDelta(true)).n).toEqual({ tourneys: 1, tourneyWins: 1 });
    expect(recordDelta(false, 3)).toBeNull();
    expect(applyDelta(emptyProgress(), recordDelta(true, 1)!).n).toEqual({ pbs: 1, top1: 1 });
  });
});

describe('achievements', () => {
  it('have unique ids the server accepts', () => {
    const ids = ACHIEVEMENTS.map((a) => a.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^[a-z0-9_-]{1,32}$/);
    // The server takes at most 30 unlocks per call and the device sends all of them.
    expect(ids.length).toBeLessThanOrEqual(30);
    expect(sql).toContain('limit 30');
  });

  it('unlock when their goal is reached', () => {
    let p = emptyProgress();
    expect(newlyUnlocked(p, {}, ctx)).toEqual([]);
    p = play(p, { won: true });
    expect(newlyUnlocked(p, {}, ctx).map((a) => a.id)).toEqual(['ilk-oyun', 'ilk-zafer']);
    expect(newlyUnlocked(p, { 'ilk-oyun': 'x' }, ctx).map((a) => a.id)).toEqual(['ilk-zafer']);
    p = play(p, { won: true });
    p = play(p, { won: true });
    expect(newlyUnlocked(p, {}, ctx).map((a) => a.id)).toContain('seri-3');
  });

  it('"play them all" follows the number of games on the site', () => {
    const p: Progress = { n: {}, s: { games: ['a', 'b'] } };
    expect(newlyUnlocked(p, {}, { totalGames: 2 }).map((a) => a.id)).toContain('hepsi');
    expect(newlyUnlocked(p, {}, { totalGames: 3 }).map((a) => a.id)).not.toContain('hepsi');
  });
});

describe('levels', () => {
  it('needs more XP for each level', () => {
    expect(levelInfo(0)).toEqual({ level: 1, into: 0, need: 100, total: 0 });
    expect(levelInfo(99).level).toBe(1);
    expect(levelInfo(100)).toMatchObject({ level: 2, into: 0, need: xpForNext(2) });
    expect(levelInfo(100 + 150 + 10)).toMatchObject({ level: 3, into: 10 });
    expect(xpForNext(3)).toBeGreaterThan(xpForNext(2));
  });

  it('adds achievement bonuses to XP', () => {
    expect(totalXp({ n: { xp: 40 }, s: {} }, 2)).toBe(40 + 2 * ACHIEVEMENT_XP);
  });

  it('lists favorite games', () => {
    const p: Progress = { n: { 'p:kule': 3, 'w:kule': 1, 'p:dortle': 5, 'p:mayin': 1 }, s: {} };
    expect(favoriteGames(p, 2)).toEqual([
      { gameId: 'dortle', played: 5, wins: 0 },
      { gameId: 'kule', played: 3, wins: 1 },
    ]);
  });
});

describe('room level badge', () => {
  it('passes a valid level through presence and onto the player', () => {
    expect(cleanMeta({ id: 'a', name: 'A', joinedAt: 1, lvl: 7 })?.lvl).toBe(7);
    expect(cleanMeta({ id: 'a', name: 'A', joinedAt: 1, lvl: -1 })?.lvl).toBeUndefined();
    expect(cleanMeta({ id: 'a', name: 'A', joinedAt: 1, lvl: 'x' as unknown as number })?.lvl).toBeUndefined();
    const state = {
      v: 1, code: 'ABCD', hostId: 'a', players: [], scores: {}, phase: 'lobby', selectedGameId: 'dortle', levels: {}, round: null, roundCounter: 0,
    } as RoomState;
    const s1 = syncPlayers(state, [{ id: 'a', name: 'A', joinedAt: 1, lvl: 4 }], 0);
    expect(s1.players[0].lvl).toBe(4);
    const s2 = syncPlayers(s1, [{ id: 'a', name: 'A', joinedAt: 1, lvl: 5 }], 0);
    expect(s2.players[0].lvl).toBe(5);
    const s3 = syncPlayers(s2, [{ id: 'a', name: 'A', joinedAt: 1 }], 0);
    expect(s3.players[0].lvl).toBeUndefined();
    expect(syncPlayers(s3, [{ id: 'a', name: 'A', joinedAt: 1 }], 0)).toBe(s3);
  });
});

function memoryKV() {
  const m = new Map<string, string>();
  return {
    map: m,
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
  };
}

/** In-memory stand-in for `supabase/accounts.sql`. */
class FakeServer implements AccountRemote {
  users = new Map<string, { pw: string; email: string | null; progress: Progress; achievements: Record<string, string> }>();
  tokens = new Map<string, string>();
  down = false;
  calls: string[] = [];
  private seq = 0;

  private profile(u: string) {
    const a = this.users.get(u)!;
    return { username: u, email: a.email, createdAt: '2026-01-01', progress: a.progress, achievements: a.achievements };
  }

  private who(tok: unknown): string {
    const u = this.tokens.get(String(tok));
    if (!u) throw new AccountError('Oturumun kapanmış, yeniden giriş yap.', true);
    return u;
  }

  async call(fn: string, args: Record<string, unknown>): Promise<unknown> {
    this.calls.push(fn);
    if (this.down) throw new AccountError('Sunucuya ulaşılamadı.');
    const tok = () => {
      const t = `t${++this.seq}`;
      this.tokens.set(t, String(args.u));
      return t;
    };
    switch (fn) {
      case 'account_register':
        if (this.users.has(String(args.u))) throw new AccountError('Bu kullanıcı adı alınmış.');
        this.users.set(String(args.u), { pw: String(args.pw), email: String(args.mail).toLowerCase(), progress: emptyProgress(), achievements: {} });
        return { token: tok(), profile: this.profile(String(args.u)) };
      case 'account_login': {
        const a = this.users.get(String(args.u));
        if (!a || a.pw !== args.pw) return null;
        return { token: tok(), profile: this.profile(String(args.u)) };
      }
      case 'account_set_email': {
        const u = this.who(args.tok);
        const a = this.users.get(u)!;
        if (a.pw !== args.pw) throw new AccountError('Şifre yanlış.');
        a.email = String(args.mail).toLowerCase();
        return this.profile(u);
      }
      case 'account_logout':
        this.tokens.delete(String(args.tok));
        return null;
      case 'account_me':
        return this.profile(this.who(args.tok));
      case 'account_sync': {
        const u = this.who(args.tok);
        const a = this.users.get(u)!;
        if (args.delta) a.progress = applyDelta(a.progress, args.delta as never);
        for (const id of (args.unlocks as string[]) ?? []) a.achievements[id] ??= 'server-time';
        return this.profile(u);
      }
    }
    throw new Error(fn);
  }
}

describe('AccountStore', () => {
  const win = roundDelta(outcome({ won: true, points: 10 }), emptyProgress());

  it('is off without a server', () => {
    const store = new AccountStore(null, memoryKV(), () => ctx);
    expect(store.status).toBe('off');
  });

  it('registers, records rounds once and unlocks achievements', async () => {
    const server = new FakeServer();
    const kv = memoryKV();
    const store = new AccountStore(server, kv, () => ctx);
    const unlocked: string[] = [];
    store.onUnlock((list) => unlocked.push(...list.map((a) => a.id)));
    expect(store.status).toBe('guest');
    await store.register('Tayfun', 'gizli123', 'tayfun@ornek.com');
    expect(store.status).toBe('in');
    const fresh = await store.record('ABCD:1:7', win);
    expect(fresh.map((a) => a.id)).toEqual(['ilk-oyun', 'ilk-zafer']);
    expect(unlocked).toEqual(['ilk-oyun', 'ilk-zafer']);
    expect(await store.record('ABCD:1:7', win)).toEqual([]);
    expect(server.users.get('Tayfun')!.progress.n.played).toBe(1);
    expect(Object.keys(server.users.get('Tayfun')!.achievements)).toEqual(['ilk-oyun', 'ilk-zafer']);
    expect(store.level).toMatchObject({ total: 10 + 2 * ACHIEVEMENT_XP });

    // A reload keeps the sign-in.
    const again = new AccountStore(server, kv, () => ctx);
    expect(again.me?.username).toBe('Tayfun');
  });

  it('keeps changes on the device while the server is down', async () => {
    const server = new FakeServer();
    const store = new AccountStore(server, memoryKV(), () => ctx);
    await store.register('Ali', 'sifre12', 'ali@ornek.com');
    server.down = true;
    await store.record('r1', win);
    await store.record('r2', win);
    expect(store.me!.progress.n.played).toBe(2);
    expect(server.users.get('Ali')!.progress.n.played).toBeUndefined();
    server.down = false;
    await store.refresh();
    expect(server.users.get('Ali')!.progress.n.played).toBe(2);
    expect(store.me!.progress.n.played).toBe(2);
  });

  it('picks up achievements reached in another tab', async () => {
    const server = new FakeServer();
    const store = new AccountStore(server, memoryKV(), () => ctx);
    await store.register('Ayşe', 'sifre12', 'ayşe@ornek.com');
    server.users.get('Ayşe')!.progress = { n: { played: 50 }, s: {} };
    const seen: string[] = [];
    store.onUnlock((l) => seen.push(...l.map((a) => a.id)));
    await store.refresh();
    expect(seen).toEqual(['ilk-oyun', 'mudavim']);
    expect(Object.keys(server.users.get('Ayşe')!.achievements).sort()).toEqual(['ilk-oyun', 'mudavim']);
  });

  it('rejects a wrong password and signs out when the key expires', async () => {
    const server = new FakeServer();
    const store = new AccountStore(server, memoryKV(), () => ctx);
    await store.register('Can', 'sifre12', 'can@ornek.com');
    await store.logout();
    expect(store.status).toBe('guest');
    await expect(store.login('Can', 'yanlis1')).rejects.toThrow('yanlış');
    await store.login('Can', 'sifre12');
    server.tokens.clear();
    await store.refresh();
    expect(store.status).toBe('guest');
  });

  it('keeps the e-mail and lets an account change it', async () => {
    const server = new FakeServer();
    const store = new AccountStore(server, memoryKV(), () => ctx);
    await store.register('Ece', 'sifre12', ' Ece@Ornek.com ');
    expect(server.users.get('Ece')!.email).toBe('ece@ornek.com');
    expect(store.me!.email).toBe('ece@ornek.com');
    await expect(store.setEmail('yanlis1', 'yeni@ornek.com')).rejects.toThrow('Şifre');
    await store.setEmail('sifre12', 'yeni@ornek.com');
    expect(store.me!.email).toBe('yeni@ornek.com');
  });

  it('checks e-mails like the server', () => {
    expect(isEmail('a@b.co')).toBe(true);
    expect(isEmail(' ali.veli@ornek.com.tr ')).toBe(true);
    for (const bad of ['', 'ali', 'ali@', 'ali@ornek', 'a b@c.d', 'a@@b.co']) expect(isEmail(bad)).toBe(false);
    expect(sql).toContain("'^[^@[:space:]]+@[^@[:space:]]+\\.[^@[:space:]]+$'");
    expect(parseProfile({ username: 'eski' })?.email).toBeNull();
  });

  it('drops unknown achievements from server data', () => {
    expect(parseProfile({ username: 'x', achievements: { 'ilk-oyun': 't', eski: 't' } })?.achievements).toEqual({ 'ilk-oyun': 't' });
    expect(parseProfile({})).toBeNull();
  });
});

describe('favourites on the account', () => {
  /** Opens the site on a device: its own storage, signed in or not. */
  function open(server: FakeServer, kv: ReturnType<typeof memoryKV>) {
    setFavoriteStore(kv);
    const store = new AccountStore(server, kv, () => ctx);
    return { store, close: connectFavorites(store) };
  }
  const onDevice = (kv: ReturnType<typeof memoryKV>) => JSON.parse(kv.map.get('mgb.favorites') ?? '[]');

  it('moves stars already on a signed-in device to the account and shows them on another', async () => {
    const server = new FakeServer();
    const [pc, phone] = [memoryKV(), memoryKV()];
    const first = new AccountStore(server, pc, () => ctx);
    await first.register('Tayfun', 'gizli123', 'tayfun@ornek.com');
    pc.setItem('mgb.favorites', '["kule","top"]'); // starred before favourites were synced

    const a = open(server, pc);
    expect([...favorites()].sort()).toEqual(['kule', 'top']);
    await a.store.refresh();
    expect(onDevice(pc)).toEqual([]);
    expect([...favorites()].sort()).toEqual(['kule', 'top']);
    a.close();

    phone.setItem('mgb.favorites', '["yilan"]');
    const b = open(server, phone);
    expect(favorites()).toEqual(['yilan']);
    await b.store.login('Tayfun', 'gizli123');
    await b.store.refresh();
    expect([...favorites()].sort()).toEqual(['kule', 'top', 'yilan']);
    toggleFavorite('kule');
    expect(favorites()).not.toContain('kule');
    await b.store.refresh();
    b.close();

    const again = open(server, pc);
    await again.store.refresh();
    expect([...favorites()].sort()).toEqual(['top', 'yilan']);
    await again.store.logout();
    expect(favorites()).toEqual([]); // the account's stars leave with it
    again.close();
  });

  it('keeps stars while the server is down, and unstarring sticks', async () => {
    const server = new FakeServer();
    const kv = memoryKV();
    kv.setItem('mgb.favorites', '["kule"]');
    const a = open(server, kv);
    await a.store.register('Tayfun', 'gizli123', 'tayfun@ornek.com');
    await a.store.refresh();
    server.down = true;
    toggleFavorite('top');
    toggleFavorite('kule');
    await a.store.refresh();
    expect(favorites()).toEqual(['top']);
    a.close();

    const b = open(server, kv); // page reloaded, still offline
    expect(favorites()).toEqual(['top']);
    server.down = false;
    await b.store.refresh();
    expect(favorites()).toEqual(['top']);
    expect(server.users.get('Tayfun')!.progress.n).toMatchObject({ 'fav:top': 1, 'fav:kule': 0 });
    b.close();
  });

  it('does not lose device stars when the login key has expired', async () => {
    const server = new FakeServer();
    const kv = memoryKV();
    await new AccountStore(server, kv, () => ctx).register('Tayfun', 'gizli123', 'tayfun@ornek.com');
    kv.setItem('mgb.favorites', '["kule"]');
    server.tokens.clear();
    const a = open(server, kv);
    await a.store.refresh();
    expect(a.store.status).toBe('guest');
    expect(favorites()).toEqual(['kule']);
    a.close();
  });
});
