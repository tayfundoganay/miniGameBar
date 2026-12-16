/** Player palette, chosen to be distinct on the dark background. */
export const PALETTE = [
  '#ff5d73',
  '#ffc93c',
  '#3ddc97',
  '#4cc9f0',
  '#b388ff',
  '#ff9f43',
  '#f472b6',
  '#a3e635',
  '#22d3ee',
  '#e2e8f0',
];

export function colorOf(index: number | undefined): string {
  return PALETTE[(index ?? 0) % PALETTE.length];
}
