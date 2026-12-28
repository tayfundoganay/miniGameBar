import { LEVEL_NAMES, levelFor, type Difficulty, type GameDefinition, type GameResult, type PlayerId } from './types';

/**
 * Scoring for the room leaderboard and tournaments.
 *
 * Every game gives 1-10 base points, then multiplies them by a weight.
 *
 * Base points follow how well you played, not only your place:
 *  - Games with a score (every race, and versus games that keep points, stones,
 *    gold, boxes...) pay by score share: 1 + 6 × (your score / winner's score).
 *    The winner gets 10; a narrow loss is worth up to 7, a blowout ~1.
 *    Winning always pays clearly more, and a lower place never earns
 *    more than a higher one.
 *  - Pure win/loss games without a score fall back to placement points
 *    (winner 10, second 7, the rest evenly down to 1 for last).
 *  - Ties share the places they cover, so a draw pays less than a win.
 *  - Co-op games (one team, nobody to beat) pay by the team's success.
 *  - Team games score each team as one player. Players who left get 1.
 *
 * The weight is:
 *
 *   weight = game type × difficulty × level
 *
 * so a 15-minute strategy game or a hard duel counts for more than a
 * 30-second reflex race. Players who sat a game out get nothing.
 */

/** Points for the winner of a game before the weight; last place gets 1. */
export const TOP_POINTS = 10;

/** How a game plays, for scoring. */
export type GameCategory = 'yaris' | 'uzunyaris' | 'duello' | 'parti' | 'uzun';

export const CATEGORIES: Record<GameCategory, { label: string; icon: string; factor: number; hint: string }> = {
  yaris: { label: 'Rekor yarışı', icon: '⚡', factor: 1, hint: 'kısa, herkes aynı anda oynar' },
  uzunyaris: { label: 'Uzun yarış', icon: '⏳', factor: 1.25, hint: '3 dk ve üstü tek kişilik bulmaca / rekor yarışı' },
  duello: { label: 'Kafa kafaya', icon: '⚔️', factor: 1.25, hint: 'iki kişilik, rakibe karşı strateji' },
  parti: { label: 'Parti / masa oyunu', icon: '🎉', factor: 1.25, hint: "10 dk'dan kısa, ikiden çok kişiyle oynanabilen oyun" },
  uzun: { label: 'Uzun oyun', icon: '🎭', factor: 1.5, hint: '10 dk ve üstü parti / strateji oyunu' },
};

export const DIFFICULTY_FACTOR: Record<Difficulty, number> = { kolay: 1, orta: 1.2, zor: 1.4 };

/** Level factor, only for games with levels (Çaylak / Usta / Efsane / Kâbus). */
export const LEVEL_FACTOR = [0.8, 1, 1.2, 1.5] as const;

/** Versus games this long (minutes) with more than two seats count as long games. */
const LONG_MINUTES = 10;
/** Races this long (seconds) are worth as much as a short table game. */
const LONG_RACE_SEC = 180;

export function categoryOf(game: GameDefinition): GameCategory {
  if (game.kind === 'race') return game.durationSec >= LONG_RACE_SEC ? 'uzunyaris' : 'yaris';
  if (game.maxPlayers <= 2) return 'duello';
  return (game.minutes ?? 0) >= LONG_MINUTES ? 'uzun' : 'parti';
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

/** Most base points a player outside the winning group can get. */
export const RUNNER_UP_CAP = 7;

/** Base points of a first solo run at a game and level: there is no record to compare it with yet. */
export const SOLO_FIRST = RUNNER_UP_CAP;

/**
 * A race played alone is a race against your own record: matching or beating
 * it pays like a win, less pays by share as if the record had won, and a run
 * without a score earns nothing (it used to pay a full win).
 */
export function soloPoints(score: number, best: number | undefined, weight = 1): number {
  const s = num(score);
  if (s <= 0) return 0;
  const old = num(best);
  const base = old <= 0 ? SOLO_FIRST : s >= old ? TOP_POINTS : 1 + (RUNNER_UP_CAP - 1) * (s / old);
  return Math.round(round1(base) * weight);
}

/**
 * Points for each finishing slot before ties: the winner gets 10, second
 * place the runner-up cap (7) and the rest step down evenly to 1 for last.
 * So the gap between winning and coming second is the same in every game,
 * whether it has 2 players or 10.
 */
export function placeValues(n: number): number[] {
  if (n <= 0) return [];
  if (n === 1) return [TOP_POINTS];
  if (n === 2) return [TOP_POINTS, 1];
  return [TOP_POINTS, ...Array.from({ length: n - 1 }, (_, k) => 1 + ((RUNNER_UP_CAP - 1) * (n - 2 - k)) / (n - 2))];
}

/**
 * Unweighted placement points. Tied players share the places they cover
 * (average of those slots), so a draw is worth less than a win: a 2-player
 * draw pays 5,5 each, not 10.
 */
export function placementPoints(ranking: PlayerId[][]): Record<PlayerId, number> {
  const n = ranking.reduce((sum, g) => sum + g.length, 0);
  const slots = placeValues(n);
  const points: Record<PlayerId, number> = {};
  let place = 0;
  for (const group of ranking) {
    const pts = round1(avg(slots.slice(place, place + group.length)));
    for (const id of group) points[id] = pts;
    place += group.length;
  }
  return points;
}

/**
 * Unweighted base points from how well everyone played. `scores` holds each
 * player's in-game score (higher is better); without usable scores (none
 * given, or the winner has no positive score) placement points are used.
 *
 * Players tied for first share the win with what a tied runner-up would get
 * (7), so two players tied on top get 8,5 each: more than a narrow loss,
 * less than a clean win.
 */
export function performancePoints(
  ranking: PlayerId[][],
  scores?: Record<PlayerId, number>,
): Record<PlayerId, number> {
  const players = ranking.flat();
  if (players.length <= 1 || !scores) return placementPoints(ranking);
  const best = Math.max(...ranking[0].map((id) => num(scores[id])));
  if (!(best > 0)) return placementPoints(ranking);
  const points: Record<PlayerId, number> = {};
  const top = ranking[0].length;
  let ceiling = round1((TOP_POINTS + RUNNER_UP_CAP * (top - 1)) / top);
  ranking.forEach((group, i) => {
    let low = ceiling;
    for (const id of group) {
      const share = id in scores ? Math.min(1, Math.max(0, num(scores[id]) / best)) : 0;
      const pts = i === 0 ? ceiling : round1(Math.min(1 + (RUNNER_UP_CAP - 1) * share, ceiling));
      points[id] = pts;
      low = Math.min(low, pts);
    }
    ceiling = Math.min(ceiling, low);
  });
  return points;
}

/**
 * Team games: each team is scored as one player, then every member gets the
 * team's points. Without this a winning team of three would look like a
 * three-way tie, and a drawn team game would pay everyone like a win.
 * Members who left mid-game (ranked in a later group than their team) get 1.
 */
export function teamPoints(
  ranking: PlayerId[][],
  teams: PlayerId[][],
  scores?: Record<PlayerId, number>,
): Record<PlayerId, number> {
  const teamOf = new Map<PlayerId, string>();
  teams.forEach((t, i) => t.forEach((p) => teamOf.set(p, `#team${i}`)));
  const unitOf = (p: PlayerId) => teamOf.get(p) ?? p;
  const placedAt = new Map<string, number>();
  const unitRanking: string[][] = [];
  const unitScores: Record<string, number> = {};
  ranking.forEach((group, gi) => {
    const units: string[] = [];
    for (const p of group) {
      const u = unitOf(p);
      if (placedAt.has(u)) continue;
      placedAt.set(u, gi);
      units.push(u);
      if (scores && p in scores) unitScores[u] = scores[p];
    }
    if (units.length) unitRanking.push(units);
  });
  const unitPts = performancePoints(unitRanking, scores ? unitScores : undefined);
  const points: Record<PlayerId, number> = {};
  ranking.forEach((group, gi) => {
    for (const p of group) {
      const u = unitOf(p);
      points[p] = placedAt.get(u) === gi ? unitPts[u] : 1;
    }
  });
  return points;
}

/** Most base points the team's own success pays in a co-op game; its star player gets one more. */
export const COOP_TOP = TOP_POINTS - 1;

/**
 * Co-op games: everybody gets 1 to 9 by how well the team did (`success`,
 * 0-1), and a single best player gets +1. Ranking team-mates against each
 * other would pay a team that failed as much as a flawless one. Players who
 * left (no score) get 1.
 */
export function coopPoints(result: Pick<GameResult, 'ranking' | 'scores'>, success: number, weight = 1): Record<PlayerId, number> {
  const { ranking, scores } = result;
  const team = 1 + (COOP_TOP - 1) * Math.min(1, Math.max(0, num(success)));
  const stayed = ranking.flat().filter((id) => !scores || id in scores);
  const star = stayed.length > 1 && ranking[0].length === 1 && stayed.includes(ranking[0][0]) ? ranking[0][0] : undefined;
  const out: Record<PlayerId, number> = {};
  for (const id of ranking.flat()) {
    const base = !stayed.includes(id) ? 1 : round1(team) + (id === star ? 1 : 0);
    out[id] = Math.round(base * weight);
  }
  return out;
}

/** Points each participant earns for a game: base points × weight, rounded. */
export function gamePoints(
  ranking: PlayerId[][],
  weight = 1,
  scores?: Record<PlayerId, number>,
  teams?: PlayerId[][],
): Record<PlayerId, number> {
  const base = teams?.length ? teamPoints(ranking, teams, scores) : performancePoints(ranking, scores);
  const out: Record<PlayerId, number> = {};
  for (const [id, pts] of Object.entries(base)) out[id] = Math.round(pts * weight);
  return out;
}

/**
 * How a player's points came about, in one line for the results screen, e.g.
 * "1 + 6 × 27/30 = 6,4 · ×1,2 = 8". Null for co-op games and runs alone, which
 * have their own rule and their own note on that screen.
 */
export function explainPoints(
  result: GameResult,
  id: PlayerId,
  weight: number,
  points: number,
  teams?: PlayerId[][],
): string | null {
  const { ranking, scores } = result;
  if (result.coop !== undefined || ranking.flat().length < 2) return null;
  const at = ranking.findIndex((g) => g.includes(id));
  if (at < 0) return null;
  const base = (teams?.length ? teamPoints(ranking, teams, scores) : performancePoints(ranking, scores))[id];
  const n = (x: number) => String(round1(x)).replace('.', ',');
  const paid = n(base) === String(points) ? n(base) : `${n(base)} ≈ ${points}`;
  const total = weight === 1 ? paid : `${n(base)} ${formatWeight(weight)} = ${points}`;
  const team = teams?.length ? 'takım ' : '';
  if (scores && !(id in scores)) return `oyundan ayrıldı: ${total}`;
  const tied = teams?.length ? teams.filter((t) => t.some((p) => ranking[at].includes(p))).length : ranking[at].length;
  if (at === 0) return tied > 1 ? `${team}ilk sırada berabere: ${total}` : `${team}kazandı: ${total}`;
  const best = Math.max(...ranking[0].map((p) => num(scores?.[p])));
  if (!scores || !(best > 0)) return `sıralama puanı: ${total}`;
  const mine = Math.min(best, Math.max(0, num(scores[id])));
  const raw = round1(1 + (RUNNER_UP_CAP - 1) * (mine / best));
  const formula = `1 + ${RUNNER_UP_CAP - 1} × ${n(mine)}/${n(best)}`;
  // Nobody earns more than the player in front of them.
  return raw === base ? `${team}${formula} = ${total}` : `${team}${formula}, öndekini geçemez: ${total}`;
}

function avg(values: number[]): number {
  return values.length ? values.reduce((a, b) => a + b, 0) / values.length : 0;
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function num(n: unknown): number {
  return typeof n === 'number' && Number.isFinite(n) ? n : 0;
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
