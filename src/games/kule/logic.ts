/** Tower stacking: a block slides over the tower; drop it so it overlaps the block below. */
export const AREA = 100; // play area width in units
export const START_W = 46;
/** Drops this close to perfect snap into place and keep the full width. */
export const PERFECT = 1.6;
export const SPEEDS = [38, 55, 75]; // units per second, per level

export interface Block {
  x: number;
  w: number;
}

/** Position of the sliding block `t` seconds after it appeared (bounces between the walls). */
export function slidePos(t: number, w: number, speed: number, fromLeft: boolean): number {
  const span = AREA - w;
  if (span <= 0) return 0;
  const d = (t * speed) % (2 * span);
  const p = d <= span ? d : 2 * span - d;
  return fromLeft ? p : span - p;
}

/** Result of dropping `cur` on `below`: the part that stays, or null when it misses. */
export function drop(below: Block, cur: Block): { block: Block; perfect: boolean } | null {
  if (Math.abs(cur.x - below.x) <= PERFECT) return { block: { ...below }, perfect: true };
  const left = Math.max(below.x, cur.x);
  const right = Math.min(below.x + below.w, cur.x + cur.w);
  if (right - left <= 0.5) return null;
  return { block: { x: left, w: right - left }, perfect: false };
}

/** Points for a block: 1, plus a combo bonus for perfect drops in a row. */
export function points(perfect: boolean, combo: number): number {
  return perfect ? 1 + Math.min(combo, 4) : 1;
}

/** Perfect combos grow a narrowed block back a little. */
export function regrow(block: Block, combo: number): Block {
  if (combo < 3 || block.w >= START_W) return block;
  const w = Math.min(START_W, block.w + 3);
  return { x: Math.max(0, Math.min(AREA - w, block.x - (w - block.w) / 2)), w };
}
