import { useEffect, useState } from 'preact/hooks';
import { favorites, onFavoritesChange, toggleFavorite } from '../core/favorites';
import type { GameDefinition } from '../core/types';

/** The starred game ids; re-renders when a star changes anywhere on the page. */
export function useFavorites(): readonly string[] {
  const [list, setList] = useState(favorites);
  useEffect(() => onFavoritesChange(() => setList(favorites())), []);
  return list;
}

export function FavoriteButton({ game, favs }: { game: GameDefinition; favs: readonly string[] }) {
  const on = favs.includes(game.id);
  const label = on ? `${game.name}: favorilerden çıkar` : `${game.name}: favorilere ekle`;
  return (
    <button
      type="button"
      class={`btn small fav-btn ${on ? 'on' : ''}`}
      aria-pressed={on}
      aria-label={label}
      title={on ? 'Favorilerden çıkar' : 'Favorilere ekle'}
      onClick={() => toggleFavorite(game.id)}
    >
      {on ? '★' : '☆'}
    </button>
  );
}
