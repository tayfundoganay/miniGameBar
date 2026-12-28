import { shuffle, type Rng } from './rng';
import { NIGHTMARE, hasNightmare, raceDuration, type GameDefinition, type PlayerId } from './types';

/** Pause between two tournament games (results stay on screen meanwhile). */
export const TOURNAMENT_BREAK_MS = 15_000;
/** Opening screen: pause before the first card flips (ms). */
export const INTRO_LEAD_MS = 1_200;
/** Opening screen: gap between two cards flipping (ms). */
export const INTRO_FLIP_MS = 650;
/** Opening screen: countdown once every card is shown (ms). */
export const INTRO_COUNTDOWN_MS = 5_000;

/** How long the opening screen stays up before the first game, for this many games. */
export function introDurationMs(games: number): number {
  return INTRO_LEAD_MS + games * INTRO_FLIP_MS + INTRO_COUNTDOWN_MS;
}

/** The last game of a tournament pays this many times its points, so the lead can still change. */
export const FINALE_FACTOR = 1.5;
/** Shorter tournaments have no finale: one of two games would decide too much. */
export const FINALE_MIN_GAMES = 3;

/** Most games one tournament can have. */
export const TOURNAMENT_MAX_GAMES = 20;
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
 * into points by performance (score share, or placement for win/lose games) and weighted by game type and difficulty (see
 * `core/scoring.ts`), the same points the room leaderboard uses.
 */
export interface Tournament {
  /**
   * Games of this tournament. In a random tournament the play order is not
   * fixed up front: the host draws the next game at random from the ones not
   * played yet. In a picked one (`picked`) they are played in this order.
   */
  gameIds: string[];
  /**
   * Multi-game mode: the host chose the games and their order themselves, so
   * they are shown from the start and played one after another as listed.
   */
  picked?: boolean;
  /**
   * Multi-game mode: one level (0-3) for every game that
   * has levels, instead of each game's own lobby setting.
   */
  level?: number;
  /** Son Kalan: the last player of every race is out. `level` then rises round by round. */
  survival?: Survival;
  /** Games started so far, in play order. */
  order: string[];
  /** Position (into `order`) of the game being played or the one that just ended. */
  index: number;
  /** Next game, drawn when the break starts so players can read its rules. */
  nextGameId?: string;
  /** The announced next game, or the one being played, is the last one: it pays FINALE_FACTOR times the points. */
  finale?: boolean;
  /** Spare games the host can swap in for a game nobody wants to play. */
  reserve: string[];
  /** Total tournament points per player. */
  points: Record<PlayerId, number>;
  /** Points per finished game, in play order. Skipped games are not listed. */
  history: TournamentGamePoints[];
  /**
   * Host clock when the opening screen or the break ends and the next game
   * (or the final table) starts.
   */
  nextAt?: number;
  startedAt: number;
}

export interface Survival {
  /** Everyone who started, and who is still in. */
  start: PlayerId[];
  alive: PlayerId[];
  /**
   * Who is out, in order. `round` is the index of the game they lost; players
   * who left between two games sit half a step after the last one.
   */
  out: { id: PlayerId; round: number }[];
  /** Games in a row in which everyone tied, so nobody went out. */
  stale: number;
}

export const SURVIVAL_MIN = 3;
export const SURVIVAL_MAX = 16;
/** After this many games in a row without a loser the ones left share the win. */
export const SURVIVAL_MAX_STALE = 3;
/** Longer races would keep the players who are out waiting. */
const SURVIVAL_MAX_SEC = 120;

/** Races quick enough for Son Kalan. */
export function survivalPool(games: GameDefinition[]): GameDefinition[] {
  return games.filter((g) => g.kind === 'race' && [1, 2].every((l) => raceDuration(g, l) <= SURVIVAL_MAX_SEC));
}

/** Level of the next race: Usta in the first half, then Efsane, and Kâbus for the last two. */
export function survivalLevel(start: number, alive: number): number {
  if (alive <= 2) return NIGHTMARE;
  return (start - alive) / (start - 2) < 0.5 ? 1 : 2;
}

/** The games to draw from: unplayed ones first, and Kâbus games for the final duel. */
export function survivalChoices(t: Tournament, pool: GameDefinition[]): GameDefinition[] {
  const duel = t.survival!.alive.length <= 2 ? pool.filter(hasNightmare) : [];
  const base = duel.length ? duel : pool;
  const fresh = base.filter((g) => !t.order.includes(g.id));
  if (fresh.length) return fresh;
  const other = base.filter((g) => g.id !== t.order[t.order.length - 1]);
  return other.length ? other : base;
}

/** Takes the losers of a finished race out: the last group, unless everyone tied. */
export function eliminate(s: Survival, ranking: PlayerId[][], round: number): Survival {
  if (ranking.length < 2) return { ...s, stale: s.stale + 1 };
  const losers = ranking[ranking.length - 1];
  return {
    ...s,
    alive: s.alive.filter((id) => !losers.includes(id)),
    out: [...s.out, ...losers.map((id) => ({ id, round }))],
    stale: 0,
  };
}

/** Final order: the ones still in, then the others, last one out first. */
export function survivalStandings(s: Survival): PlayerId[][] {
  const rounds = [...new Set(s.out.map((o) => o.round))].sort((a, b) => b - a);
  const groups = rounds.map((r) => s.out.filter((o) => o.round === r).map((o) => o.id));
  return s.alive.length ? [s.alive, ...groups] : groups;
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

/**
 * Random lineup that fits a time budget (seconds, breaks included). Goes through
 * `candidates` in order and keeps every game that still fits, then tops up to
 * two games with the shortest ones left.
 */
export function drawLineupForTime(
  candidates: GameDefinition[],
  targetSec: number,
  levelOf: (g: GameDefinition) => number,
): GameDefinition[] {
  const cost = (g: GameDefinition) => estimateGameSec(g, levelOf(g)) + TOURNAMENT_BREAK_MS / 1000;
  const out: GameDefinition[] = [];
  let total = 0;
  for (const g of candidates) {
    if (out.length >= TOURNAMENT_MAX_GAMES) break;
    if (total + cost(g) <= targetSec) {
      out.push(g);
      total += cost(g);
    }
  }
  const rest = candidates.filter((g) => !out.includes(g)).sort((a, b) => cost(a) - cost(b));
  while (out.length < 2 && rest.length) out.push(rest.shift()!);
  return out;
}

/** Whether every online player can sit in this game at once. */
export function fitsEveryone(game: GameDefinition, online: number): boolean {
  return online >= game.minPlayers && online <= game.maxPlayers;
}

/** Random lineup of `count` different games from the pool. */
export function drawLineup(pool: GameDefinition[], count: number, rng: Rng): GameDefinition[] {
  return shuffle(rng, pool).slice(0, Math.max(0, Math.min(count, pool.length)));
}

/** Games in which this player earned the most points; a game everyone tied counts for nobody. */
export function gamesWon(t: Tournament, id: PlayerId): number {
  return t.history.filter((h) => {
    const all = Object.values(h.points);
    const top = Math.max(...all);
    return h.points[id] === top && top > 0 && all.some((p) => p < top);
  }).length;
}

/** Players sorted by tournament points (best first); equal points go to whoever won more games, then they tie. */
export function standings(t: Tournament, ids: PlayerId[]): PlayerId[][] {
  // Points and wins in one number: wins (at most one per game) only matter when points are equal.
  const rank = new Map(ids.map((id) => [id, (t.points[id] ?? 0) * 1000 + gamesWon(t, id)]));
  const pts = (id: PlayerId) => rank.get(id) ?? 0;
  const sorted = ids.slice().sort((a, b) => pts(b) - pts(a));
  const groups: PlayerId[][] = [];
  for (const id of sorted) {
    const last = groups[groups.length - 1];
    if (last && pts(last[0]) === pts(id)) last.push(id);
    else groups.push([id]);
  }
  return groups;
}
