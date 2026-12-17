import { shuffle, type Rng } from '../../core/rng';

/**
 * Shared playing-card helpers for the card games (Batak, Yirmi Bir).
 * A card is a number 0-51: suit = floor(card / 13), rank = card % 13 + 2
 * (2..14, where 11 = J, 12 = Q, 13 = K, 14 = A).
 */
export type Card = number;

/** 0 maça ♠, 1 kupa ♥, 2 karo ♦, 3 sinek ♣. */
export type Suit = 0 | 1 | 2 | 3;

export const SUITS: { icon: string; name: string; red: boolean }[] = [
  { icon: '♠', name: 'Maça', red: false },
  { icon: '♥', name: 'Kupa', red: true },
  { icon: '♦', name: 'Karo', red: true },
  { icon: '♣', name: 'Sinek', red: false },
];

export const suitOf = (c: Card): Suit => Math.floor(c / 13) as Suit;
export const rankOf = (c: Card): number => (c % 13) + 2;
export const cardOf = (suit: Suit, rank: number): Card => suit * 13 + rank - 2;

const RANK_LABEL: Record<number, string> = { 11: 'J', 12: 'Q', 13: 'K', 14: 'A' };
export const rankLabel = (rank: number): string => RANK_LABEL[rank] ?? String(rank);

/** e.g. "A♠", "10♥". */
export const cardLabel = (c: Card): string => `${rankLabel(rankOf(c))}${SUITS[suitOf(c)].icon}`;

/** Turkish name for screen readers, e.g. "Maça As". */
const RANK_NAME: Record<number, string> = { 11: 'Vale', 12: 'Kız', 13: 'Papaz', 14: 'As' };
export const cardName = (c: Card): string => `${SUITS[suitOf(c)].name} ${RANK_NAME[rankOf(c)] ?? rankOf(c)}`;

export const isCard = (c: unknown): c is Card => Number.isInteger(c) && (c as number) >= 0 && (c as number) < 52;

/** `decks` full 52-card decks, shuffled. */
export function shuffledDeck(rng: Rng, decks = 1, without: Card[] = []): Card[] {
  const cards: Card[] = [];
  for (let d = 0; d < decks; d++) for (let c = 0; c < 52; c++) cards.push(c);
  for (const c of without) {
    const i = cards.indexOf(c);
    if (i >= 0) cards.splice(i, 1);
  }
  return shuffle(rng, cards);
}

/** Hand order for display: by suit (♠ ♥ ♣ ♦ alternating colours), high to low. */
const SUIT_ORDER = [0, 1, 3, 2];
export function sortHand(hand: Card[]): Card[] {
  return hand
    .slice()
    .sort((a, b) => SUIT_ORDER.indexOf(suitOf(a)) - SUIT_ORDER.indexOf(suitOf(b)) || rankOf(b) - rankOf(a));
}
