import { isPractice } from './bots';
import type { Round } from './roomState';
import { levelFor, raceDuration, type GameDefinition, type PlayerId } from './types';

/**
 * All-time records, independent of rooms: one table per game and level.
 *
 * - Race games list the best scores ("en yüksek skor"); a player can hold
 *   several lines, one per round played.
 * - Head-to-head and party games count wins ("galibiyet").
 *
 * Players have no accounts, so a record belongs to a player name. The
 * personal best is kept per device. This file is pure; storage lives in
 * `net/records.ts`.
 */

export type RecordKind = 'score' | 'win';

/** One finished round worth recording, sent by the player's own device. */
export interface RecordSubmission {
  gameId: string;
  level: number;
  player: string;
  kind: RecordKind;
  /** The score of a race game, 1 for a win. */
  score: number;
}

/** One line of an all-time table. */
export interface BoardEntry {
  player: string;
  /** Score of one round, or number of wins. */
  value: number;
  /** When the value was reached (ms epoch); earlier wins ties. */
  at: number;
}

/** How many lines an all-time table shows at first. */
export const BOARD_SIZE = 10;
/** How many lines "Tümünü göster" can open. */
export const BOARD_MAX = 100;
/** Longest player name stored (the name box allows 16 characters). */
export const MAX_NAME = 24;
/** Fallback cap for race games without `maxScore`: points per second of play. */
export const DEFAULT_POINTS_PER_SEC = 20;
/** Cap the server uses for games missing from `supabase/records.sql`. */
export const SERVER_DEFAULT_CAP = 5000;

export function recordKind(game: GameDefinition): RecordKind {
  return game.kind === 'race' ? 'score' : 'win';
}

/** Highest believable score for one round of a race game at a level. */
export function maxPlausible(game: GameDefinition, level: number): number {
  if (game.kind !== 'race') return 1;
  const lvl = levelFor(game, level);
  const cap = game.maxScore?.(lvl);
  if (Number.isFinite(cap) && cap! > 0) return cap!;
  return Math.min(SERVER_DEFAULT_CAP, raceDuration(game, lvl) * DEFAULT_POINTS_PER_SEC);
}

/** True when a submission is believable: a whole positive number within the game's cap. */
export function isPlausible(game: GameDefinition, level: number, score: number): boolean {
  if (!Number.isInteger(score) || score <= 0) return false;
  return game.kind === 'race' ? score <= maxPlausible(game, level) : score === 1;
}

export function cleanName(name: string | undefined): string {
  return (name ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_NAME);
}

/**
 * What this player should record for a finished round, or null when there is
 * nothing to record: spectators, skipped tournament games, rounds ended by
 * the host, draws, a versus game the player did not win, a score of 0 or an
 * implausible score.
 */
export function submissionFor(
  game: GameDefinition,
  round: Round,
  me: PlayerId,
  myName: string | undefined,
): RecordSubmission | null {
  const result = round.result;
  const player = cleanName(myName);
  if (!result || !player || !round.participants.includes(me)) return null;
  // A skipped tournament game gives nobody points: nothing to record either.
  if (!round.points || !(me in round.points)) return null;
  const level = levelFor(game, round.level);
  if (game.kind === 'race') {
    const score = round.race?.[me]?.score ?? 0;
    if (!isPlausible(game, level, score)) return null;
    return { gameId: game.id, level, player, kind: 'score', score };
  }
  // Wins over computer players alone are practice.
  if (isPractice(round.participants)) return null;
  const won = round.participants.length >= 2 && result.ranking.length > 1 && result.ranking[0].includes(me);
  return won ? { gameId: game.id, level, player, kind: 'win', score: 1 } : null;
}

/** Raw stored row, as kept on the device (and as the server's rows look). */
export interface RecordRow extends RecordSubmission {
  at: number;
}

/**
 * Builds a table from raw rows: one line per score in race games, one line per
 * player (win count) in the others. Implausible rows are dropped, best first,
 * earliest first on ties.
 */
export function boardFromRows(game: GameDefinition, level: number, rows: RecordRow[], size = BOARD_MAX): BoardEntry[] {
  const lvl = levelFor(game, level);
  const kind = recordKind(game);
  const scores: BoardEntry[] = [];
  const byPlayer = new Map<string, BoardEntry>();
  for (const r of rows) {
    if (r.gameId !== game.id || r.level !== lvl || r.kind !== kind) continue;
    if (!isPlausible(game, lvl, r.score)) continue;
    const player = cleanName(r.player);
    if (!player) continue;
    if (kind === 'score') {
      scores.push({ player, value: r.score, at: r.at });
      continue;
    }
    const key = player.toLocaleLowerCase('tr');
    const cur = byPlayer.get(key);
    byPlayer.set(key, cur ? { player: cur.player, value: cur.value + 1, at: Math.max(cur.at, r.at) } : { player, value: 1, at: r.at });
  }
  return sortBoard(kind === 'score' ? scores : [...byPlayer.values()]).slice(0, size);
}

/** Drops implausible lines from a server table and orders it. */
export function cleanBoard(game: GameDefinition, level: number, entries: BoardEntry[], size = BOARD_MAX): BoardEntry[] {
  const lvl = levelFor(game, level);
  const ok = entries.filter(
    (e) => cleanName(e.player) && Number.isInteger(e.value) && e.value > 0 && (game.kind !== 'race' || e.value <= maxPlausible(game, lvl)),
  );
  return sortBoard(ok).slice(0, size);
}

function sortBoard(entries: BoardEntry[]): BoardEntry[] {
  return entries.sort((a, b) => b.value - a.value || a.at - b.at || a.player.localeCompare(b.player, 'tr'));
}

/** 1-based place of a player's best line in a table, or 0 when they are not on it. */
export function placeOf(board: BoardEntry[], player: string): number {
  const key = cleanName(player).toLocaleLowerCase('tr');
  if (!key) return 0;
  return board.findIndex((e) => e.player.toLocaleLowerCase('tr') === key) + 1;
}

/** Key of one table, e.g. "kule:2". */
export function boardKey(gameId: string, level: number): string {
  return `${gameId}:${level}`;
}

/**
 * Personal best after a new submission: the higher score, or one more win.
 * Returns the new value and whether it beat the old one.
 */
export function nextPersonal(kind: RecordKind, old: number | undefined, score: number): { value: number; improved: boolean } {
  if (kind === 'win') return { value: (old ?? 0) + 1, improved: true };
  if (old === undefined || score > old) return { value: score, improved: true };
  return { value: old, improved: false };
}

/** "puan", "galibiyet" etc. for a table header. */
export function unitOf(game: GameDefinition): string {
  return game.kind === 'race' ? game.scoreUnit : 'galibiyet';
}
