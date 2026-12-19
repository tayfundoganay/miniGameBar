/**
 * Games a player starred as favourites, kept on this device (localStorage).
 * Each player has their own list: nothing is sent to the room, so starring a
 * game never changes what the others see.
 */

export interface FavoriteStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const KEY = 'mgb.favorites';

let store: FavoriteStore | null | undefined;
let cache: string[] | null = null;
const listeners = new Set<() => void>();

function kv(): FavoriteStore | null {
  if (store !== undefined) return store;
  try {
    store = typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    store = null;
  }
  return store;
}

/** Swaps the storage (tests). `undefined` goes back to localStorage. */
export function setFavoriteStore(s: FavoriteStore | null | undefined): void {
  store = s;
  cache = null;
}

/** Starred game ids, in the order they were starred. */
export function favorites(): readonly string[] {
  if (cache) return cache;
  let list: string[] = [];
  try {
    const v = JSON.parse(kv()?.getItem(KEY) ?? '[]');
    if (Array.isArray(v)) list = [...new Set(v.filter((x): x is string => typeof x === 'string'))];
  } catch {
    /* broken value: start empty */
  }
  cache = list;
  return list;
}

export function isFavorite(id: string): boolean {
  return favorites().includes(id);
}

/** Stars or unstars a game; returns whether it is a favourite now. */
export function toggleFavorite(id: string): boolean {
  const on = !isFavorite(id);
  cache = on ? [...favorites(), id] : favorites().filter((x) => x !== id);
  try {
    kv()?.setItem(KEY, JSON.stringify(cache));
  } catch {
    // Storage full or blocked: the star still works until the page reloads.
  }
  listeners.forEach((f) => f());
  return on;
}

export function onFavoritesChange(f: () => void): () => void {
  listeners.add(f);
  return () => listeners.delete(f);
}

/** Favourites first, everything else after; keeps the given order inside each part. */
export function favoritesFirst<G extends { id: string }>(games: readonly G[], favs: readonly string[] = favorites()): G[] {
  const set = new Set(favs);
  return [...games.filter((g) => set.has(g.id)), ...games.filter((g) => !set.has(g.id))];
}
