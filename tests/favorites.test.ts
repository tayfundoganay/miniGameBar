import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { favorites, favoritesFirst, isFavorite, onFavoritesChange, setFavoriteStore, toggleFavorite } from '../src/core/favorites';

function memoryStore() {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), m };
}

describe('favourite games', () => {
  let mem: ReturnType<typeof memoryStore>;
  beforeEach(() => setFavoriteStore((mem = memoryStore())));
  afterEach(() => setFavoriteStore(null));

  it('stars and unstars a game and keeps it in storage', () => {
    expect(toggleFavorite('kule')).toBe(true);
    expect(isFavorite('kule')).toBe(true);
    toggleFavorite('top');
    expect(favorites()).toEqual(['kule', 'top']);
    setFavoriteStore(mem); // reload from storage
    expect(favorites()).toEqual(['kule', 'top']);
    expect(toggleFavorite('kule')).toBe(false);
    expect(favorites()).toEqual(['top']);
  });

  it('tells listeners about changes', () => {
    let calls = 0;
    const off = onFavoritesChange(() => calls++);
    toggleFavorite('a');
    off();
    toggleFavorite('b');
    expect(calls).toBe(1);
  });

  it('ignores a broken stored value', () => {
    mem.setItem('mgb.favorites', '{bad');
    setFavoriteStore(mem);
    expect(favorites()).toEqual([]);
  });

  it('puts favourites first and keeps the order otherwise', () => {
    const games = ['a', 'b', 'c', 'd'].map((id) => ({ id }));
    expect(favoritesFirst(games, ['c', 'a']).map((g) => g.id)).toEqual(['a', 'c', 'b', 'd']);
  });
});
