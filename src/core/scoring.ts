import { LEVEL_NAMES, levelFor, type Difficulty, type GameDefinition, type PlayerId } from './types';

/**
 * Scoring for the room leaderboard and tournaments.
 *
 * Every game gives placement points (winner 10, last place 1, the rest evenly
 * in between, ties share the better place), then multiplies them by a weight:
 *
 *   weight = game type × difficulty × level
 *
 * so a 15-minute strategy game or a hard duel counts for more than a
 * 30-second reflex race. Players who sat a game out get nothing.
 */

/** Points for the winner of a game before the weight; last place gets 1. */
export const TOP_POINTS = 10;

/** How a game plays, for scoring. */
export type GameCategory = 'yaris' | 'duello' | 'uzun';

export const CATEGORIES: Record<GameCategory, { label: string; icon: string; factor: number; hint: string }> = {
  yaris: { label: 'Rekor yarışı', icon: '⚡', factor: 1, hint: 'kısa, herkes aynı anda oynar' },
  duello: { label: 'Kafa kafaya', icon: '⚔️', factor: 1.25, hint: 'sıra tabanlı, rakibe karşı strateji' },
  uzun: { label: 'Uzun oyun', icon: '🎭', factor: 1.5, hint: '10 dk ve üstü parti / strateji oyunu' },
};

export const DIFFICULTY_FACTOR: Record<Difficulty, number> = { kolay: 1, orta: 1.2, zor: 1.4 };

/** Level factor, only for games with levels (Çaylak / Usta / Efsane). */
export const LEVEL_FACTOR = [0.8, 1, 1.2] as const;

/** Versus games this long (minutes) with more than two seats count as long games. */
const LONG_MINUTES = 10;

export function categoryOf(game: GameDefinition): GameCategory {
  if (game.kind === 'race') return 'yaris';
  if ((game.minutes ?? 0) >= LONG_MINUTES && game.maxPlayers > 2) return 'uzun';
  return 'duello';
}

export interface Weight {
  /** Product of the three factors, rounded to two decimals. */
  total: number;
  category: GameCategory;
  type: number;
  difficulty: number;
  /** 1 for games without levels. */
  level: number;
}

/** Scoring weight of a game at a level. */
export function weightOf(game: GameDefinition, level?: number): Weight {
  const category = categoryOf(game);
  const type = CATEGORIES[category].factor;
  const difficulty = DIFFICULTY_FACTOR[game.difficulty] ?? 1;
  const lvl = game.levels ? LEVEL_FACTOR[levelFor(game, level)] : 1;
  return { total: round2(type * difficulty * lvl), category, type, difficulty, level: lvl };
}

/** Unweighted placement points: winner 10, last 1, ties share the better place. */
export function placementPoints(ranking: PlayerId[][]): Record<PlayerId, number> {
  const n = ranking.reduce((sum, g) => sum + g.length, 0);
  const points: Record<PlayerId, number> = {};
  let place = 0;
  for (const group of ranking) {
    const pts = n <= 1 ? TOP_POINTS : 1 + ((TOP_POINTS - 1) * (n - 1 - place)) / (n - 1);
    for (const id of group) points[id] = pts;
    place += group.length;
  }
  return points;
}

/** Points each participant earns for a game: placement points × weight, rounded. */
export function gamePoints(ranking: PlayerId[][], weight = 1): Record<PlayerId, number> {
  const out: Record<PlayerId, number> = {};
  for (const [id, pts] of Object.entries(placementPoints(ranking))) out[id] = Math.round(pts * weight);
  return out;
}

/** "×1,5" in Turkish number style. */
export function formatWeight(w: number): string {
  return `×${String(round2(w)).replace('.', ',')}`;
}

/** Short explanation of a game's weight, e.g. "Kafa kafaya ×1,25 · Zor ×1,4 · Efsane ×1,2". */
export function describeWeight(game: GameDefinition, level?: number): string {
  const w = weightOf(game, level);
  const parts = [
    `${CATEGORIES[w.category].label} ${formatWeight(w.type)}`,
    `${difficultyLabel(game.difficulty)} ${formatWeight(w.difficulty)}`,
  ];
  if (game.levels) parts.push(`${LEVEL_NAMES[levelFor(game, level)]} ${formatWeight(w.level)}`);
  return parts.join(' · ');
}

function difficultyLabel(d: Difficulty): string {
  return d === 'kolay' ? 'Kolay' : d === 'orta' ? 'Orta' : 'Zor';
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
