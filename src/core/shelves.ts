import type { GameDefinition } from './types';

/**
 * The shelves games are browsed by in the lobby and on the home page. Every
 * game stands on exactly one, worked out from its kind and tags, so a new
 * game needs nothing extra.
 */
export type ShelfId = 'parti' | 'kart' | 'hiz' | 'aksiyon' | 'ikili' | 'zeka' | 'strateji' | 'takim';

export const SHELVES: readonly { id: ShelfId; icon: string; label: string }[] = [
  { id: 'parti', icon: '🎉', label: 'Parti ve sohbet' },
  { id: 'kart', icon: '🃏', label: 'Kart ve zar' },
  { id: 'hiz', icon: '⚡', label: 'Hız ve refleks' },
  { id: 'aksiyon', icon: '🕹️', label: 'Aksiyon' },
  { id: 'ikili', icon: '⚔️', label: 'Kafa kafaya' },
  { id: 'zeka', icon: '🧩', label: 'Bulmaca ve hafıza' },
  { id: 'strateji', icon: '♟️', label: 'Strateji ve macera' },
  { id: 'takim', icon: '👥', label: 'Takım' },
];

type Shelved = Pick<GameDefinition, 'kind' | 'tags'> & { teams?: unknown };

export function shelfOf(game: Shelved): ShelfId {
  const has = (...tags: string[]) => tags.some((t) => game.tags.includes(t));
  if (game.teams || has('Takım')) return 'takim';
  if (has('Dikkat')) return 'zeka';
  if (game.kind === 'race') return has('Bulmaca', 'Mantık', 'Hafıza', 'Strateji') ? 'zeka' : 'hiz';
  if (has('Kart', 'Zar')) return 'kart';
  if (has('Aksiyon', 'Fizik')) return 'aksiyon';
  if (has('Parti', 'Bilgi yarışması')) return 'parti';
  if (has('Kafa kafaya')) return 'ikili';
  return 'strateji';
}

/**
 * Shelves the room can play most of come first; the rest keep the usual
 * order, so the page only moves when the head count does. Empty ones are left out.
 */
export function shelve<G extends Shelved>(games: readonly G[], playable: (g: G) => boolean): { id: ShelfId; icon: string; label: string; games: G[] }[] {
  const rows = SHELVES.map((s) => ({ ...s, games: games.filter((g) => shelfOf(g) === s.id) })).filter((s) => s.games.length);
  const most = (r: { games: G[] }) => r.games.filter(playable).length * 2 >= r.games.length;
  return [...rows.filter(most), ...rows.filter((r) => !most(r))];
}
