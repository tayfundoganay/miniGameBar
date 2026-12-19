import { describe, expect, it } from 'vitest';
import { foldText, matchesSearch } from '../src/core/search';
import { GAMES } from '../src/games/registry';

describe('lobby game search', () => {
  const g = { name: 'Şifre Kırıcı', tagline: 'İpuçlarından gizli sayıyı çöz', tags: ['Mantık'] };

  it('ignores case and Turkish letters', () => {
    expect(foldText('ŞİFRE Kırıcı')).toBe('sifre kirici');
    expect(matchesSearch(g, 'sifre')).toBe(true);
    expect(matchesSearch(g, 'KIRICI')).toBe(true);
    expect(matchesSearch(g, 'ipuc')).toBe(true);
  });

  it('looks at tags and needs every word', () => {
    expect(matchesSearch(g, 'mantik sifre')).toBe(true);
    expect(matchesSearch(g, 'mantik top')).toBe(false);
  });

  it('an empty query matches everything', () => {
    expect(GAMES.filter((x) => matchesSearch(x, '   ')).length).toBe(GAMES.length);
  });
});
