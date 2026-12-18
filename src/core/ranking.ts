import type { GameResult, PlayerId } from './types';

/**
 * Ranking for score games: higher score first, equal scores share a place,
 * players who left go last. Also fills `scores` for the room leaderboard.
 */
export function rankByScore(stayed: PlayerId[], scores: Record<PlayerId, number>, gone: PlayerId[] = [], summary?: string): GameResult {
  const order = stayed.slice().sort((a, b) => (scores[b] ?? 0) - (scores[a] ?? 0));
  const ranking: PlayerId[][] = [];
  for (const id of order) {
    const last = ranking[ranking.length - 1];
    if (last && (scores[last[0]] ?? 0) === (scores[id] ?? 0)) last.push(id);
    else ranking.push([id]);
  }
  const left = gone.filter((g) => !stayed.includes(g));
  if (left.length) ranking.push(left);
  return {
    ranking,
    scores: Object.fromEntries(stayed.map((p) => [p, Math.max(0, scores[p] ?? 0)])),
    ...(summary ? { summary } : {}),
  };
}

/** Countdown helper for views: whole seconds left until a host-clock deadline. */
export function secondsLeft(deadline: number, now: number): number | null {
  return deadline ? Math.max(0, Math.ceil((deadline - now) / 1000)) : null;
}
