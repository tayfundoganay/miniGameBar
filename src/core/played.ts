/** The games last played on this device, newest first, so the lobby can offer them again. */

const KEY = 'mgb.played';
/** As many as fit a short row. */
export const PLAYED_KEEP = 10;

/** `list` with `id` moved to the front. */
export function withPlayed(list: readonly string[], id: string): string[] {
  return [id, ...list.filter((x) => x !== id)].slice(0, PLAYED_KEEP);
}

export function playedGames(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(0, PLAYED_KEEP) : [];
  } catch {
    return [];
  }
}

export function notePlayed(id: string): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(withPlayed(playedGames(), id)));
  } catch {
    /* private mode: the row just stays empty */
  }
}
