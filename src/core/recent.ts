/**
 * Remembers which questions, words and prompts a content game has shown
 * lately, on the device that hosts the round, so the next games reach for
 * the ones nobody has seen yet. Games only run `init` and round starts on the
 * host, so the order the host picks is the order everyone plays.
 *
 * Stored per game as short hashes, newest last, in localStorage. Without
 * storage (tests, private mode) everything is "fresh" and the games behave
 * exactly as before.
 */

export interface RecentStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const PREFIX = 'mgb.recent.';
/** Most entries kept per game: more than any pool, so the oldest seen come back first. */
export const KEEP = 1500;

let store: RecentStore | null | undefined;

function kv(): RecentStore | null {
  if (store !== undefined) return store;
  try {
    store = typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    store = null;
  }
  return store;
}

/** Swaps the storage (tests). `undefined` goes back to localStorage. */
export function setRecentStore(s: RecentStore | null | undefined): void {
  store = s;
}

/** Short stable key for a piece of content (FNV-1a, base 36). */
export function contentKey(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}

function load(game: string): string[] {
  const s = kv();
  if (!s) return [];
  try {
    const v = JSON.parse(s.getItem(PREFIX + game) ?? '[]');
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

/**
 * Reorders `items` so the ones never shown on this device come first (in
 * their given order), then the seen ones from the longest ago to the latest.
 * Shuffle before calling to keep the picks random.
 */
export function preferFresh<T>(game: string, items: readonly T[], text: (item: T) => string): T[] {
  const seen = load(game);
  if (!seen.length) return items.slice();
  const age = new Map<string, number>();
  seen.forEach((k, i) => age.set(k, i + 1));
  const ranked = items.map((item, i) => ({ item, i, a: age.get(contentKey(text(item))) ?? 0 }));
  ranked.sort((x, y) => x.a - y.a || x.i - y.i);
  return ranked.map((r) => r.item);
}

/** Notes content as just shown. */
export function remember(game: string, texts: readonly string[]): void {
  const s = kv();
  if (!s || !texts.length) return;
  const keys = texts.map(contentKey);
  const drop = new Set(keys);
  const next = [...load(game).filter((k) => !drop.has(k)), ...keys].slice(-KEEP);
  try {
    s.setItem(PREFIX + game, JSON.stringify(next));
  } catch {
    // Storage full or blocked: the games still work, just without memory.
  }
}
