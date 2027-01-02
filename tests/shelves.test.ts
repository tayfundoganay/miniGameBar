import { describe, expect, it } from 'vitest';
import { PLAYED_KEEP, withPlayed } from '../src/core/played';
import { SHELVES, shelfOf, shelve } from '../src/core/shelves';
import { GAMES } from '../src/games/registry';

const game = (id: string) => GAMES.find((g) => g.id === id)!;

describe('shelves', () => {
  it('puts every game on exactly one shelf and leaves no shelf nearly empty', () => {
    const rows = shelve(GAMES, () => true);
    expect(rows.map((r) => r.id)).toEqual(SHELVES.map((s) => s.id));
    expect(rows.flatMap((r) => r.games.map((g) => g.id)).sort()).toEqual(GAMES.map((g) => g.id).sort());
    for (const r of rows) expect(r.games.length, r.label).toBeGreaterThanOrEqual(5);
  });

  it('puts games where a player would look for them', () => {
    expect(['karala', 'batak', 'refleks', 'bomba', 'dortle', 'mayin', 'kervan', 'eslibatak'].map((id) => shelfOf(game(id)))).toEqual([
      'parti', 'kart', 'hiz', 'aksiyon', 'ikili', 'zeka', 'strateji', 'takim',
    ]);
    for (const g of GAMES.filter((x) => x.teams)) expect(shelfOf(g)).toBe('takim');
  });

  it('leads with the shelves the room can play', () => {
    const alone = shelve(GAMES, (g) => g.minPlayers <= 1).map((r) => r.id);
    expect(alone.slice(0, 2)).toEqual(['hiz', 'zeka']);
    expect(shelve([game('batak')], () => false).map((r) => r.id)).toEqual(['kart']);
  });
});

describe('recently played', () => {
  it('keeps the newest first, once each, up to the limit', () => {
    expect(withPlayed(['a', 'b', 'c'], 'c')).toEqual(['c', 'a', 'b']);
    const many = Array.from({ length: 20 }, (_, i) => `g${i}`).reduce<string[]>(withPlayed, []);
    expect(many).toHaveLength(PLAYED_KEEP);
    expect(many[0]).toBe('g19');
  });
});
