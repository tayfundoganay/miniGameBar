/**
 * Optional accounts: progress, achievements, XP and levels. Pure logic; the
 * account storage lives in `net/account.ts`, the server side in
 * `supabase/accounts.sql`.
 *
 * Progress is a bag of counters (`n`) and sets of game ids (`s`). The device
 * sends changes (`Delta`) instead of the whole progress, so two tabs playing
 * at once never overwrite each other. `applyDelta` mirrors the server's
 * `account_apply`.
 */

export interface Progress {
  n: Record<string, number>;
  s: Record<string, string[]>;
}

export interface Delta {
  /** Adds to a counter (0-1000 per change). */
  add?: Record<string, number>;
  /** Raises a counter to this value if it is lower. */
  max?: Record<string, number>;
  /** Sets a counter. */
  set?: Record<string, number>;
  /** Adds game ids to a set. */
  union?: Record<string, string[]>;
}

const KEY = /^[a-zA-Z0-9:_-]{1,40}$/;
const ITEM = /^[a-z0-9_-]{1,32}$/;
const MAX_COUNTERS = 400;
const MAX_SETS = 20;
const MAX_SET_ITEMS = 200;

export function emptyProgress(): Progress {
  return { n: {}, s: {} };
}

/** Reads progress from untrusted JSON (server or storage). */
export function cleanProgress(raw: unknown): Progress {
  const p = emptyProgress();
  const r = (raw && typeof raw === 'object' ? raw : {}) as { n?: unknown; s?: unknown };
  if (r.n && typeof r.n === 'object') {
    for (const [k, v] of Object.entries(r.n)) if (KEY.test(k) && typeof v === 'number' && Number.isFinite(v)) p.n[k] = v;
  }
  if (r.s && typeof r.s === 'object') {
    for (const [k, v] of Object.entries(r.s)) {
      if (KEY.test(k) && Array.isArray(v)) p.s[k] = v.filter((x): x is string => typeof x === 'string' && ITEM.test(x));
    }
  }
  return p;
}

/** Applies a change to progress (same rules as the server's `account_apply`). */
export function applyDelta(p: Progress, d: Delta): Progress {
  const n = { ...p.n };
  const s = { ...p.s };
  const ops: [keyof Delta, (cur: number, v: number) => number][] = [
    ['add', (c, v) => c + v],
    ['max', (c, v) => Math.max(c, v)],
    ['set', (_c, v) => v],
  ];
  for (const [op, fn] of ops) {
    for (const [k, raw] of Object.entries((d[op] as Record<string, number> | undefined) ?? {})) {
      if (!KEY.test(k) || typeof raw !== 'number') continue;
      const v = Math.floor(raw);
      if (v < 0 || v > 1_000_000 || (op === 'add' && v > 1000)) continue;
      if (!(k in n) && Object.keys(n).length >= MAX_COUNTERS) continue;
      n[k] = fn(n[k] ?? 0, v);
    }
  }
  for (const [k, items] of Object.entries(d.union ?? {})) {
    if (!KEY.test(k) || !Array.isArray(items)) continue;
    if (!(k in s) && Object.keys(s).length >= MAX_SETS) continue;
    const all = new Set([...(s[k] ?? []), ...items.filter((x) => typeof x === 'string' && ITEM.test(x))]);
    s[k] = [...all].sort().slice(0, MAX_SET_ITEMS);
  }
  return { n, s };
}

/** What happened to this player in one finished round. */
export interface RoundOutcome {
  gameId: string;
  tags: string[];
  race: boolean;
  team: boolean;
  /** Level played (0-3), or undefined for games without levels. */
  level?: number;
  /** Players in the round. */
  players: number;
  won: boolean;
  /** Room points earned (already weighted). */
  points: number;
  /** Local hour (0-23) the round ended. */
  hour: number;
}

/** Counters and sets touched by one round. */
export function roundDelta(o: RoundOutcome, before: Progress): Delta {
  const add: Record<string, number> = { played: 1, xp: Math.max(0, Math.round(o.points)), [`p:${o.gameId}`]: 1 };
  const max: Record<string, number> = {};
  const set: Record<string, number> = {};
  const union: Record<string, string[]> = { games: [o.gameId] };
  if (o.players >= 8) add.crowd = 1;
  if (o.hour >= 0 && o.hour < 5) add.night = 1;
  if (o.tags.includes('Parti')) add.party = 1;
  if (o.won) {
    const streak = (before.n.streak ?? 0) + 1;
    add.wins = 1;
    add[`w:${o.gameId}`] = 1;
    set.streak = streak;
    max.bestStreak = streak;
    union.wonGames = [o.gameId];
    if (o.team) add.teamWins = 1;
    if ((o.level ?? 0) >= 2) add.legendWins = 1;
    if (o.tags.includes('Kart')) add.cardWins = 1;
    if (o.race) add.raceWins = 1;
  } else if (o.players >= 2) {
    // Solo practice runs neither win nor break a streak.
    set.streak = 0;
  }
  return { add, max, set, union };
}

/** A finished tournament or multi-game run. */
export function tournamentDelta(won: boolean): Delta {
  return { add: won ? { tourneys: 1, tourneyWins: 1 } : { tourneys: 1 } };
}

/** Extra facts from the all-time records after a round. */
export function recordDelta(personalBest: boolean, allTimePlace: number): Delta | null {
  const d: Delta = {};
  if (personalBest) d.add = { pbs: 1 };
  if (allTimePlace === 1) d.max = { top1: 1 };
  return d.add || d.max ? d : null;
}

export interface AchievementContext {
  /** Number of games on the site, for "play them all". */
  totalGames: number;
}

export interface Achievement {
  id: string;
  icon: string;
  name: string;
  desc: string;
  /** Current value and target. */
  goal: (p: Progress, ctx: AchievementContext) => [number, number];
}

const count = (key: string, target: number) => (p: Progress): [number, number] => [p.n[key] ?? 0, target];
const distinct = (key: string, target: number) => (p: Progress): [number, number] => [p.s[key]?.length ?? 0, target];

export const ACHIEVEMENTS: Achievement[] = [
  { id: 'ilk-oyun', icon: '🎮', name: 'İlk Adım', desc: 'İlk oyununu oyna', goal: count('played', 1) },
  { id: 'ilk-zafer', icon: '🥇', name: 'İlk Zafer', desc: 'İlk galibiyetini al', goal: count('wins', 1) },
  { id: 'mudavim', icon: '🍹', name: 'Müdavim', desc: '50 oyun oyna', goal: count('played', 50) },
  { id: 'demirbas', icon: '🪑', name: 'Barın Demirbaşı', desc: '250 oyun oyna', goal: count('played', 250) },
  { id: 'galip-10', icon: '🏅', name: 'Galibiyet Avcısı', desc: '10 galibiyet al', goal: count('wins', 10) },
  { id: 'galip-50', icon: '👑', name: 'Şampiyon', desc: '50 galibiyet al', goal: count('wins', 50) },
  { id: 'seri-3', icon: '🔥', name: 'Alev Aldı', desc: 'Üst üste 3 oyun kazan', goal: count('bestStreak', 3) },
  { id: 'seri-5', icon: '☄️', name: 'Durdurulamaz', desc: 'Üst üste 5 oyun kazan', goal: count('bestStreak', 5) },
  { id: 'kasif', icon: '🧭', name: 'Kâşif', desc: '10 farklı oyun oyna', goal: distinct('games', 10) },
  { id: 'gezgin', icon: '🗺️', name: 'Gezgin', desc: '30 farklı oyun oyna', goal: distinct('games', 30) },
  {
    id: 'hepsi',
    icon: '🌍',
    name: 'Hepsini Denedim',
    desc: 'Sitedeki her oyunu en az bir kez oyna',
    goal: (p, ctx) => [p.s.games?.length ?? 0, Math.max(1, ctx.totalGames)],
  },
  { id: 'cok-yonlu', icon: '🎭', name: 'Çok Yönlü', desc: '10 farklı oyunda galibiyet al', goal: distinct('wonGames', 10) },
  { id: 'efsane', icon: '⭐', name: 'Efsane', desc: 'Efsane ya da Kâbus seviyesinde bir oyun kazan', goal: count('legendWins', 1) },
  { id: 'takim', icon: '🤝', name: 'Takım Ruhu', desc: 'Takım oyunlarında 5 galibiyet', goal: count('teamWins', 5) },
  { id: 'kart', icon: '🃏', name: 'Kart Ustası', desc: 'Kart oyunlarında 10 galibiyet', goal: count('cardWins', 10) },
  { id: 'yildirim', icon: '⚡', name: 'Yıldırım', desc: 'Rekor yarışlarında 10 galibiyet', goal: count('raceWins', 10) },
  { id: 'parti', icon: '🥳', name: 'Parti Hayvanı', desc: '20 parti oyunu oyna', goal: count('party', 20) },
  { id: 'turnuva', icon: '🏆', name: 'Turnuva Şampiyonu', desc: 'Bir turnuvayı ya da çoklu oyunu birinci bitir', goal: count('tourneyWins', 1) },
  { id: 'maraton', icon: '🏃', name: 'Maratoncu', desc: '5 turnuva ya da çoklu oyunu sonuna kadar oyna', goal: count('tourneys', 5) },
  { id: 'kendini-as', icon: '📈', name: 'Kendini Aş', desc: 'Rekor yarışlarında 10 kez kişisel rekor kır', goal: count('pbs', 10) },
  { id: 'zirve', icon: '🔝', name: 'Zirvedeki', desc: 'Bir oyunun tüm zamanlar tablosunda 1. ol', goal: count('top1', 1) },
  { id: 'kalabalik', icon: '🎉', name: 'Kalabalık Masa', desc: '8 ya da daha çok kişiyle bir oyun oyna', goal: count('crowd', 1) },
  { id: 'gece-kusu', icon: '🦉', name: 'Gece Kuşu', desc: 'Gece 00:00 ile 05:00 arası 5 oyun oyna', goal: count('night', 5) },
];

/** Bonus XP each unlocked achievement gives. */
export const ACHIEVEMENT_XP = 25;

export function isDone(a: Achievement, p: Progress, ctx: AchievementContext): boolean {
  const [cur, target] = a.goal(p, ctx);
  return cur >= target;
}

/** Achievements reached by this progress that are not unlocked yet. */
export function newlyUnlocked(p: Progress, unlocked: Record<string, unknown>, ctx: AchievementContext): Achievement[] {
  return ACHIEVEMENTS.filter((a) => !(a.id in unlocked) && isDone(a, p, ctx));
}

/** XP needed to go from `level` to `level + 1`. */
export function xpForNext(level: number): number {
  return 100 + 50 * (level - 1);
}

export interface LevelInfo {
  level: number;
  /** XP gathered towards the next level. */
  into: number;
  /** XP the next level takes. */
  need: number;
  total: number;
}

/** Total XP: room points earned plus achievement bonuses. */
export function totalXp(p: Progress, achievements: number): number {
  return (p.n.xp ?? 0) + achievements * ACHIEVEMENT_XP;
}

export function levelInfo(xp: number): LevelInfo {
  let level = 1;
  let rest = Math.max(0, Math.floor(xp));
  while (rest >= xpForNext(level) && level < 999) {
    rest -= xpForNext(level);
    level++;
  }
  return { level, into: rest, need: xpForNext(level), total: Math.max(0, Math.floor(xp)) };
}

/** Name shown next to a level. */
export function levelTitle(level: number): string {
  if (level >= 30) return 'Efsane';
  if (level >= 20) return 'Usta';
  if (level >= 12) return 'Kurt';
  if (level >= 6) return 'Müdavim';
  if (level >= 3) return 'Oyuncu';
  return 'Çaylak';
}

const FAV = 'fav:';

/** Change that stars (or unstars) games. Kept as 1/0 counters, so removing a star syncs too. */
export function favoriteDelta(ids: readonly string[], on: boolean): Delta {
  return { set: Object.fromEntries(ids.map((id) => [FAV + id, on ? 1 : 0])) };
}

/** Games starred in this progress. */
export function starredGames(p: Progress): string[] {
  return Object.keys(p.n)
    .filter((k) => k.startsWith(FAV) && p.n[k] > 0)
    .map((k) => k.slice(FAV.length));
}

/** Games this player played most, with win counts, best first. */
export function favoriteGames(p: Progress, limit = 3): { gameId: string; played: number; wins: number }[] {
  return Object.entries(p.n)
    .filter(([k]) => k.startsWith('p:'))
    .map(([k, played]) => ({ gameId: k.slice(2), played, wins: p.n[`w:${k.slice(2)}`] ?? 0 }))
    .sort((a, b) => b.played - a.played || b.wins - a.wins || a.gameId.localeCompare(b.gameId))
    .slice(0, limit);
}
