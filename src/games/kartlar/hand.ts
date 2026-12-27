import './hand.css';

/** More cards than this do not fit side by side on a phone with enough of each showing to tap the right one. */
const ROW = 9;

/** Class and style of a hand of `n` cards: on phones it uses the whole width, a big one in rows (hand.css). */
export function handRows(n: number): { class: string; style: Record<string, number> } {
  return { class: 'pc-rows', style: { '--cols': Math.ceil(n / Math.max(1, Math.ceil(n / ROW))) } };
}
