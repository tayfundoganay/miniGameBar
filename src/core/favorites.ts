/**
 * Games a player starred as favourites. Guests keep them on this device
 * (localStorage); signed-in players keep them on their account, so every
 * device shows the same stars (see `connectFavorites`).
 * Each player has their own list: nothing is sent to the room, so starring a
 * game never changes what the others see.
 */

export interface FavoriteStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** The signed-in player's stars (`AccountStore` in production). */
export interface FavoriteAccount {
  /** Starred game ids, or null when nobody is signed in. */
  readonly favorites: string[] | null;
  /** Resolves to whether the server has the change. */
  setFavorites(ids: readonly string[], on: boolean): Promise<boolean>;
  subscribe(fn: () => void): () => void;
}

const KEY = 'mgb.favorites';

let store: FavoriteStore | null | undefined;
let cache: string[] | null = null;
let account: FavoriteAccount | null = null;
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

/** Stars kept on this device, in the order they were starred. */
function deviceFavorites(): readonly string[] {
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

function saveDevice(list: string[]): void {
  cache = list;
  try {
    kv()?.setItem(KEY, JSON.stringify(list));
  } catch {
    // Storage full or blocked: the star still works until the page reloads.
  }
}

/** Starred game ids: the account's when signed in, plus any on this device not moved to it yet. */
export function favorites(): readonly string[] {
  const own = account?.favorites;
  return own ? [...new Set([...own, ...deviceFavorites()])] : deviceFavorites();
}

export function isFavorite(id: string): boolean {
  return favorites().includes(id);
}

/** Stars or unstars a game; returns whether it is a favourite now. */
export function toggleFavorite(id: string): boolean {
  const on = !isFavorite(id);
  if (account?.favorites) {
    if (!on && deviceFavorites().includes(id)) saveDevice(deviceFavorites().filter((x) => x !== id));
    void account.setFavorites([id], on);
  } else {
    saveDevice(on ? [...deviceFavorites(), id] : deviceFavorites().filter((x) => x !== id));
  }
  listeners.forEach((f) => f());
  return on;
}

/**
 * Keeps the stars of a signed-in player on their account. Stars made on this
 * device before signing in move to the account; they leave the device only
 * once the server has them. Returns a function that disconnects.
 */
export function connectFavorites(acc: FavoriteAccount): () => void {
  account = acc;
  let moving = false;
  const sync = () => {
    const ids = deviceFavorites();
    if (!moving && acc.favorites && ids.length) {
      moving = true;
      void acc.setFavorites(ids, true).then((ok) => {
        moving = false;
        if (ok) saveDevice(deviceFavorites().filter((x) => !ids.includes(x)));
        listeners.forEach((f) => f());
      });
    }
    listeners.forEach((f) => f());
  };
  const off = acc.subscribe(sync);
  sync();
  return () => {
    off();
    if (account === acc) account = null;
  };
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
