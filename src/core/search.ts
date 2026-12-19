/**
 * Game search for the lobby. Matches the name, the one-line pitch and the
 * tags, ignoring case and Turkish letters, so "sifre" finds "Şifre Kırıcı".
 * Every word typed must match somewhere.
 */

const FOLD: Record<string, string> = { ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u', â: 'a', î: 'i', û: 'u' };

export function foldText(s: string): string {
  return s
    .toLocaleLowerCase('tr-TR')
    .replace(/[çğıöşüâîû]/g, (c) => FOLD[c])
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

export interface Searchable {
  name: string;
  tagline?: string;
  tags?: readonly string[];
}

export function matchesSearch(game: Searchable, query: string): boolean {
  const words = foldText(query).split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const hay = foldText([game.name, game.tagline ?? '', ...(game.tags ?? [])].join(' '));
  return words.every((w) => hay.includes(w));
}
