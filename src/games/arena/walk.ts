/** Shortest walks on a small grid, for games where you tap a place and your character goes there. */

const STEPS: [number, number][] = [
  [1, 0],
  [0, 1],
  [-1, 0],
  [0, -1],
];

/**
 * Cells from `from` (included) to the nearest cell for which `goal` is true,
 * or null when none can be reached. `turn` changes which of the equally short
 * ways is taken, so that not everybody walks in the same lane.
 */
export function walk(w: number, h: number, open: (cell: number) => boolean, from: number, goal: (cell: number) => boolean, turn = 0): number[] | null {
  if (goal(from)) return [from];
  const back = new Map<number, number>([[from, -1]]);
  const queue = [from];
  for (let i = 0; i < queue.length; i++) {
    const c = queue[i];
    const x = c % w;
    const y = (c - x) / w;
    for (let k = 0; k < 4; k++) {
      const [dx, dy] = STEPS[(k + turn) % 4];
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const n = ny * w + nx;
      if (back.has(n) || !open(n)) continue;
      back.set(n, c);
      if (goal(n)) {
        const path = [n];
        for (let p = c; p !== -1; p = back.get(p)!) path.push(p);
        return path.reverse();
      }
      queue.push(n);
    }
  }
  return null;
}
