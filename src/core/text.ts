/** Text helpers for games with typed answers (Turkish aware). */

/** Lower case (Turkish rules), letters/digits/spaces only, single spaces. */
export function normalize(text: string): string {
  return text
    .toLocaleLowerCase('tr')
    .replace(/[^a-z0-9çğıöşüâîû ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Without Turkish letters and spaces, so "kopek" counts for "köpek". */
export function fold(text: string): string {
  return normalize(text)
    .replace(/ç/g, 'c')
    .replace(/ğ/g, 'g')
    .replace(/[ıîi]/g, 'i')
    .replace(/ö/g, 'o')
    .replace(/ş/g, 's')
    .replace(/[üû]/g, 'u')
    .replace(/â/g, 'a')
    .replace(/ /g, '');
}

export function editDistance(a: string, b: string): number {
  if (Math.abs(a.length - b.length) > 2) return 3;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[b.length];
}

/** Collapses spaces and trims; for chat lines and clues. */
export function cleanText(text: unknown, max: number): string {
  return typeof text === 'string' ? text.replace(/\s+/g, ' ').trim().slice(0, max) : '';
}
