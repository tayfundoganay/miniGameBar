/**
 * A small QR code encoder for invite links: byte mode, error correction M,
 * versions 1-6 (up to 106 bytes). Returns the modules row by row, dark = true,
 * without the quiet zone around it.
 */

/** Per version: data bytes per block, error correction bytes per block, blocks. */
const VERSIONS = [
  [16, 10, 1],
  [28, 16, 1],
  [44, 26, 1],
  [32, 18, 2],
  [43, 24, 2],
  [27, 16, 4],
] as const;

// GF(256) with the QR polynomial 0x11d.
const EXP: number[] = [];
const LOG: number[] = [];
for (let i = 0, x = 1; i < 255; i++) {
  EXP[i] = EXP[i + 255] = x;
  LOG[x] = i;
  x = x << 1 ^ (x & 128 ? 0x11d : 0);
}

/** Reed-Solomon remainder of `data` with `n` check bytes. */
function check(data: number[], n: number): number[] {
  let gen = [1];
  for (let i = 0; i < n; i++) {
    const next = [...gen, 0];
    gen.forEach((g, j) => (next[j + 1] ^= g ? EXP[LOG[g] + i] : 0));
    gen = next;
  }
  const rest = [...data, ...Array<number>(n).fill(0)];
  for (let i = 0; i < data.length; i++) {
    const lead = rest[i];
    if (lead) gen.forEach((g, j) => (rest[i + j] ^= EXP[LOG[g] + LOG[lead]]));
  }
  return rest.slice(data.length);
}

/** All bytes in the order they are drawn: blocks interleaved, then their check bytes. */
function codewords(bytes: Uint8Array, perBlock: number, ec: number, blocks: number): number[] {
  const size = perBlock * blocks;
  // Mode 0100, 8-bit length, the bytes, terminator 0000: everything is shifted by half a byte.
  const data = [0x40 | bytes.length >> 4];
  for (let i = 0; i <= bytes.length; i++) data.push(((i ? bytes[i - 1] : bytes.length) << 4 & 0xf0) | (bytes[i] ?? 0) >> 4);
  for (let pad = 0xec; data.length < size; pad ^= 0xec ^ 0x11) data.push(pad);
  const parts = Array.from({ length: blocks }, (_, b) => data.slice(b * perBlock, (b + 1) * perBlock));
  const checks = parts.map((p) => check(p, ec));
  const weave = (rows: number[][]) => rows[0].flatMap((_, i) => rows.map((r) => r[i]));
  return [...weave(parts), ...weave(checks)];
}

export function qrCode(text: string): boolean[][] | null {
  const bytes = new TextEncoder().encode(text);
  const v = VERSIONS.findIndex(([d, , b]) => bytes.length + 2 <= d * b);
  if (v < 0) return null;
  const n = 21 + v * 4;
  const grid: (boolean | undefined)[][] = Array.from({ length: n }, () => Array<boolean | undefined>(n).fill(undefined));
  const put = (r: number, c: number, dark: boolean) => {
    if (r >= 0 && c >= 0 && r < n && c < n) grid[r][c] = dark;
  };

  // The three corner squares with their light border.
  for (const [r0, c0] of [[0, 0], [0, n - 7], [n - 7, 0]])
    for (let r = -1; r <= 7; r++)
      for (let c = -1; c <= 7; c++) {
        const ring = Math.max(Math.abs(r - 3), Math.abs(c - 3));
        put(r0 + r, c0 + c, ring !== 2 && ring !== 4);
      }
  if (v > 0) {
    for (let r = -2; r <= 2; r++) for (let c = -2; c <= 2; c++) put(n - 7 + r, n - 7 + c, Math.max(Math.abs(r), Math.abs(c)) !== 1);
  }
  for (let i = 8; i < n - 8; i++) {
    put(6, i, i % 2 === 0);
    put(i, 6, i % 2 === 0);
  }
  put(n - 8, 8, true);

  // Format: error correction M (00) and mask 0 (000), with its fixed check bits. Any mask is valid.
  const format = 0b101010000010010;
  for (let i = 0; i < 15; i++) {
    const dark = (format >> i & 1) === 1;
    // Around the top left corner, skipping the timing lines.
    if (i < 8) put(i < 6 ? i : i + 1, 8, dark);
    else put(8, i < 9 ? 7 : 14 - i, dark);
    // The copy split over the other two corners.
    if (i < 8) put(8, n - 1 - i, dark);
    else put(n - 15 + i, 8, dark);
  }

  // The bytes zigzag upwards and downwards in columns of two, from the bottom right.
  const [perBlock, ec, blocks] = VERSIONS[v];
  const all = codewords(bytes, perBlock, ec, blocks);
  let bit = 0;
  let up = true;
  for (let right = n - 1; right > 0; right -= 2) {
    if (right === 6) right--;
    for (let k = 0; k < n; k++) {
      const r = up ? n - 1 - k : k;
      for (const c of [right, right - 1]) {
        if (grid[r][c] !== undefined) continue;
        const one = ((all[bit >> 3] ?? 0) >> (7 - (bit & 7)) & 1) === 1;
        bit++;
        grid[r][c] = one !== ((r + c) % 2 === 0);
      }
    }
    up = !up;
  }
  return grid as boolean[][];
}
