/**
 * Okey tiles: 0-103 are numbered tiles (4 colours × 1-13 × 2 copies),
 * 104 and 105 are the two false jokers (sahte okey).
 */
export type Tile = number;

export const COLORS = [
  { name: 'Sarı', hex: '#d99a00' },
  { name: 'Mavi', hex: '#1e72c8' },
  { name: 'Siyah', hex: '#222' },
  { name: 'Kırmızı', hex: '#d62839' },
];
export const FALSE_JOKERS = [104, 105];
export const TILE_COUNT = 106;

export const isTile = (t: unknown): t is Tile => Number.isInteger(t) && (t as number) >= 0 && (t as number) < TILE_COUNT;
export const isFalse = (t: Tile) => t >= 104;
export const colorOf = (t: Tile) => Math.floor(t / 26);
export const numOf = (t: Tile) => (t % 13) + 1;

export interface Face {
  color: number;
  num: number;
}

/** The okey is the tile one above the indicator, same colour (13 wraps to 1). */
export function okeyOf(indicator: Tile): Face {
  return { color: colorOf(indicator), num: (numOf(indicator) % 13) + 1 };
}

/** Is this tile a wild okey? */
export const isOkey = (t: Tile, okey: Face) => !isFalse(t) && colorOf(t) === okey.color && numOf(t) === okey.num;

/** What a non-wild tile counts as (false jokers stand in for the okey's face). */
export const faceOf = (t: Tile, okey: Face): Face => (isFalse(t) ? okey : { color: colorOf(t), num: numOf(t) });

const same = (a: Face, b: Face) => a.color === b.color && a.num === b.num;

/** Remove one face equal to `f`; null when missing. */
function take(faces: Face[], f: Face): Face[] | null {
  const i = faces.findIndex((x) => same(x, f));
  return i < 0 ? null : [...faces.slice(0, i), ...faces.slice(i + 1)];
}

/**
 * Can `faces` plus `jokers` wild tiles be split fully into groups of 3-4
 * (same number, different colours) and runs of 3+ (same colour, in a row)?
 * Numbers run 1..14, where 14 is a 1 placed after the 13.
 */
function split(faces: Face[], jokers: number): boolean {
  if (!faces.length) return jokers === 0;
  const first = faces.reduce((m, f) => (f.color < m.color || (f.color === m.color && f.num < m.num) ? f : m));
  const rest = take(faces, first)!;
  // A group with the same number in other colours.
  if (first.num <= 13) {
    const others = [0, 1, 2, 3].filter((c) => c > first.color);
    for (let mask = 0; mask < 1 << others.length; mask++) {
      let left: Face[] | null = rest;
      let size = 1;
      for (let k = 0; k < others.length && left; k++) {
        if (!(mask & (1 << k))) continue;
        left = take(left, { color: others[k], num: first.num });
        size++;
      }
      if (!left || size > 4) continue;
      for (let j = Math.max(0, 3 - size); j <= Math.min(jokers, 4 - size); j++) if (split(left, jokers - j)) return true;
    }
  }
  // A run where `first` is the lowest real tile (jokers may come before it).
  const extend = (left: Face[], free: number, len: number, v: number): boolean => {
    if (len >= 3 && split(left, free)) return true;
    if (v > 14 || len >= 13) return false;
    const next = take(left, { color: first.color, num: v });
    if (next && extend(next, free, len + 1, v + 1)) return true;
    return free > 0 && extend(left, free - 1, len + 1, v + 1);
  };
  for (let pre = 0; pre <= jokers && first.num - pre >= 1; pre++) if (extend(rest, jokers - pre, pre + 1, first.num + 1)) return true;
  return false;
}

/** Seven pairs of identical tiles (a wild okey pairs with anything). */
function pairs(faces: Face[], jokers: number): boolean {
  const count = new Map<string, number>();
  for (const f of faces) count.set(`${f.color}-${f.num}`, (count.get(`${f.color}-${f.num}`) ?? 0) + 1);
  let singles = 0;
  for (const c of count.values()) singles += c % 2;
  return singles <= jokers;
}

export type Finish = 'groups' | 'pairs' | null;

/** How a 14-tile hand finishes, if it does. */
export function finishOf(tiles: Tile[], okey: Face): Finish {
  if (tiles.length !== 14) return null;
  const jokers = tiles.filter((t) => isOkey(t, okey)).length;
  const faces = tiles.filter((t) => !isOkey(t, okey)).map((t) => faceOf(t, okey));
  if (pairs(faces, jokers)) return 'pairs';
  // Every 1 may sit low (1-2-3) or high (12-13-1).
  const ones = faces.map((f, i) => (f.num === 1 ? i : -1)).filter((i) => i >= 0);
  for (let mask = 0; mask < 1 << ones.length; mask++) {
    const fs = faces.map((f, i) => (ones.includes(i) && mask & (1 << ones.indexOf(i)) ? { ...f, num: 14 } : f));
    if (split(fs, jokers)) return 'groups';
  }
  return null;
}

/** The tile to throw from 15 so the other 14 finish, preferring a pairs or okey finish. */
export function finishingTile(hand: Tile[], okey: Face): Tile | null {
  if (hand.length !== 15) return null;
  let best: Tile | null = null;
  const seen = new Set<string>();
  for (const t of hand) {
    const key = isOkey(t, okey) ? 'okey' : `${colorOf(t)}-${numOf(t)}-${isFalse(t)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const rest = hand.filter((x) => x !== t);
    const how = finishOf(rest, okey);
    if (!how) continue;
    if (how === 'pairs' || isOkey(t, okey)) return t;
    best ??= t;
  }
  return best;
}
