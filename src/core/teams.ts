import { createRng, shuffle } from './rng';
import type { GameResult, PlayerId } from './types';

/**
 * Team games (2'ye 2, 3'e 3…): the room is split into two teams. The host can
 * move players between teams in the lobby; anyone not placed yet joins the
 * smaller team when a round starts. Teams may differ by at most one player.
 *
 * A team game ranks whole teams: the winning team shares first place, so every
 * member gets the winner's points (see `core/scoring.ts`).
 */

export type TeamIndex = 0 | 1;

export const TEAMS = [
  { name: 'Kırmızı', icon: '🔴', color: '#ff5d73' },
  { name: 'Mavi', icon: '🔵', color: '#4cc9f0' },
] as const;

/** Players per team a team game allows. */
export interface TeamRule {
  min: number;
  max: number;
}

export const teamLabel = (t: number) => `${TEAMS[t]?.icon ?? ''} ${TEAMS[t]?.name ?? '?'}`;

/** Which team (0/1) a player is on, or -1. */
export function teamOf(teams: PlayerId[][] | undefined, id: PlayerId): number {
  if (!teams) return -1;
  return teams.findIndex((t) => t.includes(id));
}

/**
 * Splits `players` into two teams following the host's choices (`wanted`).
 * Players without a choice go to the smaller team (random order); if the
 * choices leave the teams more than one apart, random members of the bigger
 * team move over.
 */
export function resolveTeams(players: PlayerId[], wanted: Record<PlayerId, number> | undefined, seed: number): [PlayerId[], PlayerId[]] {
  const rng = createRng((seed ^ 0x7ea5) >>> 0);
  const teams: [PlayerId[], PlayerId[]] = [[], []];
  const free: PlayerId[] = [];
  for (const p of players) {
    const w = wanted?.[p];
    if (w === 0 || w === 1) teams[w].push(p);
    else free.push(p);
  }
  for (const p of shuffle(rng, free)) teams[teams[0].length <= teams[1].length ? 0 : 1].push(p);
  while (Math.abs(teams[0].length - teams[1].length) > 1) {
    const [big, small] = teams[0].length > teams[1].length ? [teams[0], teams[1]] : [teams[1], teams[0]];
    const i = Math.floor(rng() * big.length);
    small.push(big.splice(i, 1)[0]);
  }
  return teams;
}

/** Seats players alternately (A1, B1, A2, B2…), e.g. partners face each other at a 4-player table. */
export function interleave(teams: PlayerId[][]): PlayerId[] {
  const out: PlayerId[] = [];
  const n = Math.max(...teams.map((t) => t.length));
  for (let i = 0; i < n; i++) for (const t of teams) if (t[i] !== undefined) out.push(t[i]);
  return out;
}

/** Default split for a team game started without teams (tests, old rooms): alternate seats. */
export function splitAlternate(players: PlayerId[]): [PlayerId[], PlayerId[]] {
  return [players.filter((_, i) => i % 2 === 0), players.filter((_, i) => i % 2 === 1)];
}

/** Can a team game be played with these teams? Returns the reason when not. */
export function teamProblem(sizes: number[], rule: TeamRule): string | null {
  const [a, b] = sizes;
  if (Math.min(a, b) < rule.min) return `Her takımda en az ${rule.min} kişi olmalı.`;
  if (Math.max(a, b) > rule.max) return `Bir takımda en fazla ${rule.max} kişi olabilir.`;
  if (Math.abs(a - b) > 1) return 'Takımlar arasında en fazla 1 kişi fark olabilir.';
  return null;
}

/**
 * Result of a team game from the team scores. The team with the higher score
 * wins and its members share first place; equal scores are a draw. Every
 * member carries the team score, so points follow how close the game was.
 * Players who left (`gone`) come last.
 */
export function teamResult(teams: PlayerId[][], score: [number, number], gone: PlayerId[] = [], unit = 'puan'): GameResult {
  const stay = teams.map((t) => t.filter((p) => !gone.includes(p)));
  const scores: Record<PlayerId, number> = {};
  stay.forEach((t, i) => t.forEach((p) => (scores[p] = Math.max(0, score[i]))));
  let ranking: PlayerId[][];
  let summary: string;
  if (score[0] === score[1]) {
    ranking = [[...stay[0], ...stay[1]]];
    summary = `Berabere! ${score[0]}-${score[1]}`;
  } else {
    const w = score[0] > score[1] ? 0 : 1;
    ranking = [stay[w], stay[1 - w]];
    summary = `${teamLabel(w)} takım kazandı: ${score[w]}-${score[1 - w]} ${unit}`;
  }
  ranking = ranking.filter((g) => g.length);
  if (gone.length) ranking.push(gone.slice());
  return { ranking, scores, summary };
}
