import { describe, expect, it } from 'vitest';
import { playerFit, sortByPlayerFit } from '../src/core/playerFit';
import { GAMES } from '../src/games/registry';

const g = (id: string, minPlayers: number, maxPlayers: number) => ({ id, minPlayers, maxPlayers });
const list = [g('ikili', 2, 2), g('tek', 1, 1), g('kalabalik', 3, 8), g('herkes', 1, 8), g('dortlu', 4, 4)];

describe('playerFit', () => {
  it('classifies by head count', () => {
    expect(playerFit(g('x', 2, 4), 1)).toBe('eksik');
    expect(playerFit(g('x', 2, 4), 2)).toBe('uygun');
    expect(playerFit(g('x', 2, 4), 4)).toBe('uygun');
    expect(playerFit(g('x', 2, 4), 5)).toBe('fazla');
  });
});

describe('sortByPlayerFit', () => {
  it('puts solo games first when alone', () => {
    expect(sortByPlayerFit(list, 1).map((x) => x.id)).toEqual(['tek', 'herkes', 'ikili', 'kalabalik', 'dortlu']);
  });
  it('re-sorts when a second person joins', () => {
    expect(sortByPlayerFit(list, 2).map((x) => x.id)).toEqual(['ikili', 'herkes', 'kalabalik', 'dortlu', 'tek']);
  });
  it('puts games that are too small last when crowded', () => {
    expect(sortByPlayerFit(list, 3).map((x) => x.id)).toEqual(['kalabalik', 'herkes', 'dortlu', 'ikili', 'tek']);
  });
  it('keeps every game and does not mutate input', () => {
    const before = GAMES.map((x) => x.id);
    for (let n = 0; n <= 10; n++) expect(sortByPlayerFit(GAMES, n)).toHaveLength(GAMES.length);
    expect(GAMES.map((x) => x.id)).toEqual(before);
  });
});
