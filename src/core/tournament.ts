import { shuffle, type Rng } from './rng';
import { raceDuration, type GameDefinition, type PlayerId } from './types';

/** Pause between two tournament games (results stay on screen meanwhile). */
export const TOURNAMENT_BREAK_MS = 15_000;
/** Most games one tournament can have. */
export const TOURNAMENT_MAX_GAMES = 20;
/** Points for the winner of a tournament game; last place gets 1. */
export const TOURNAMENT_TOP_POINTS = 10;
/** Countdown and result settling around a race, on top of its clock (s). */
const RACE_OVERHEAD_SEC = 6;
/** Fallback length of a versus game without `minutes`. */
const DEFAULT_VERSUS_MINUTES = 5;

export interface TournamentGamePoints {
  gameId: string;
  roundId: number;
  points: Record<PlayerId, number>;
}

/**
 * A run of different games played back to back. Each game's ranking is turned
 * into tournament points by placement, so a 2-player board game and a
 * 10-player race weigh the same.
 */
export interface Tournament {
  /** Lineup in play order. */
  gameIds: string[];
  /** Index (into `gameIds`) of the game being played or the one that just ended. */
  index: number;
  /** Total tournament points per player. */
  points: Record<PlayerId, number>;
  /** Points per finished game, in play order. Skipped games are not listed. */
  history: TournamentGamePoints[];
  /** Host clock when the break ends and the next game (or the final table) starts. */
  nextAt?: number;
  startedAt: number;
}

/**
 * Placement points for one game: the winner gets 10, last place 1, the rest
 * evenly in between. Tied players share the better place. Players who sat
 * the game out get nothing.
 */
export function tournamentPoints(ranking: PlayerId[][]): Record<PlayerId, number> {
  const n = ranking.reduce((sum, g) => sum + g.length, 0);
  const points: Record<PlayerId, number> = {};
  let place = 0;
  for (const group of ranking) {
    const pts =
      n <= 1
        ? TOURNAMENT_TOP_POINTS
        : 1 + Math.round(((TOURNAMENT_TOP_POINTS - 1) * (n - 1 - place)) / (n - 1));
    for (const id of group) points[id] = pts;
    place += group.length;
  }
  return points;
}

/** Rough length of one game in seconds, at the given level. */
export function estimateGameSec(game: GameDefinition, level: number): number {
  if (game.kind === 'race') return raceDuration(game, level) + RACE_OVERHEAD_SEC;
  return Math.round((game.minutes ?? DEFAULT_VERSUS_MINUTES) * 60);
}

/** Rough length of a whole tournament in seconds, breaks included. */
export function estimateTournamentSec(games: GameDefinition[], levelOf: (g: GameDefinition) => number): number {
  const play = games.reduce((sum, g) => sum + estimateGameSec(g, levelOf(g)), 0);
  return play + (games.length * TOURNAMENT_BREAK_MS) / 1000;
}

/** "~45 sn", "~12 dk", "~1 sa 5 dk". */
export function formatDuration(sec: number): string {
  if (sec < 60) return `~${Math.max(1, Math.round(sec))} sn`;
  const min = Math.round(sec / 60);
  if (min < 60) return `~${min} dk`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `~${h} sa ${m} dk` : `~${h} sa`;
}

/** Whether every online player can sit in this game at once. */
export function fitsEveryone(game: GameDefinition, online: number): boolean {
  return online >= game.minPlayers && online <= game.maxPlayers;
}

/** Random lineup of `count` different games from the pool. */
export function drawLineup(pool: GameDefinition[], count: number, rng: Rng): GameDefinition[] {
  return shuffle(rng, pool).slice(0, Math.max(0, Math.min(count, pool.length)));
}

/** Players sorted by tournament points (best first), grouped by ties. */
export function standings(t: Tournament, ids: PlayerId[]): PlayerId[][] {
  const pts = (id: PlayerId) => t.points[id] ?? 0;
  const sorted = ids.slice().sort((a, b) => pts(b) - pts(a));
  const groups: PlayerId[][] = [];
  for (const id of sorted) {
    const last = groups[groups.length - 1];
    if (last && pts(last[0]) === pts(id)) last.push(id);
    else groups.push([id]);
  }
  return groups;
}
