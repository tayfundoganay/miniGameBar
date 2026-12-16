import { createRng, pick, randInt, shuffle } from '../../core/rng';

export interface ColorDef {
  id: string;
  /** Word shown on the card, upper case Turkish. */
  word: string;
  /** Short label on the answer button. */
  label: string;
  hex: string;
}

export const COLORS: readonly ColorDef[] = [
  { id: 'kirmizi', word: 'KIRMIZI', label: 'Kırmızı', hex: '#ff4d5e' },
  { id: 'mavi', word: 'MAVİ', label: 'Mavi', hex: '#3d8bff' },
  { id: 'yesil', word: 'YEŞİL', label: 'Yeşil', hex: '#2fd27a' },
  { id: 'sari', word: 'SARI', label: 'Sarı', hex: '#ffd23f' },
  { id: 'mor', word: 'MOR', label: 'Mor', hex: '#b25cff' },
  { id: 'turuncu', word: 'TURUNCU', label: 'Turuncu', hex: '#ff8a2a' },
];

/** `ink`: answer is the color the word is painted in. `word`: answer is what the word says. */
export type Rule = 'ink' | 'word';

export interface Card {
  /** Index into COLORS of what the word says. */
  word: number;
  /** Index into COLORS of the paint color. */
  ink: number;
  rule: Rule;
  /** Answer buttons (indexes into COLORS), in display order. */
  options: number[];
}

/** Card pacing per room level (Çaylak/Usta/Efsane). */
interface Pace {
  /** Cards before the rule starts to switch between ink and word. */
  inkOnly: number;
  /** Chance of a "YAZIYI oku" card once switching started. */
  wordChance: number;
  /** Answer buttons: [count, from card index] steps, ascending. */
  options: [number, number][];
}

const PACE: Pace[] = [
  { inkOnly: 14, wordChance: 0.3, options: [[4, 0], [5, 24]] },
  { inkOnly: 8, wordChance: 0.4, options: [[4, 0], [5, 8], [6, 20]] },
  { inkOnly: 3, wordChance: 0.5, options: [[5, 0], [6, 8]] },
];

const paceOf = (level: number) => PACE[level] ?? PACE[1];

/** Cards before the rule starts to switch between ink and word (at the default level). */
export const INK_ONLY_CARDS = PACE[1].inkOnly;

export function inkOnlyCards(level = 1): number {
  return paceOf(level).inkOnly;
}

export function optionCount(index: number, level = 1): number {
  let n = 4;
  for (const [count, from] of paceOf(level).options) if (index >= from) n = count;
  return n;
}

/**
 * Card `index` of the sequence for `seed`. Deterministic, so everyone in the room
 * sees the same cards. The word and the ink almost always disagree (that is the
 * trap), and after the warm-up the rule flips between "renk" and "yazı".
 */
export function card(seed: number, index: number, level = 1): Card {
  const rng = createRng((seed ^ Math.imul(index + 1, 0x85ebca6b)) >>> 0);
  const pace = paceOf(level);
  const count = optionCount(index, level);
  // Which colors are in play changes per card once the warm-up is over, keeping it fresh.
  const pool =
    index < pace.inkOnly
      ? COLORS.slice(0, count).map((_, i) => i)
      : shuffle(rng, [0, 1, 2, 3, 4, 5]).slice(0, count);
  const options = pool.slice().sort((a, b) => a - b);
  const ink = pick(rng, options);
  // The first cards always trap; later an honest card now and then keeps you guessing.
  const congruent = rng() < 0.12 && index >= 4;
  const others = options.filter((c) => c !== ink);
  const word = congruent ? ink : others[randInt(rng, 0, others.length - 1)];
  const rule: Rule = index < pace.inkOnly ? 'ink' : rng() < pace.wordChance ? 'word' : 'ink';
  return { word, ink, rule, options };
}

export function answerOf(c: Card): number {
  return c.rule === 'ink' ? c.ink : c.word;
}

export interface Tally {
  score: number;
  streak: number;
}

/** Points for a correct answer given the streak before it: 1, plus 1 per full 5 in a row (max +3). */
export function pointsFor(streakBefore: number): number {
  return 1 + Math.min(3, Math.floor((streakBefore + 1) / 5));
}

/** Applies one answer. A mistake costs a point (never below zero) and breaks the streak. */
export function answer(t: Tally, correct: boolean): Tally {
  if (correct) return { score: t.score + pointsFor(t.streak), streak: t.streak + 1 };
  return { score: Math.max(0, t.score - 1), streak: 0 };
}
