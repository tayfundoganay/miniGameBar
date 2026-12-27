import type { Round, RoomState } from './roomState';
import { standings, survivalStandings, type Tournament } from './tournament';
import { levelFor, levelLabel, type GameDefinition, type PlayerId } from './types';

const MEDALS = ['🥇', '🥈', '🥉'];
/** A chat message, not a table: more players than this are summed up. */
const MAX_LINES = 8;

/** One line per player with their place; tied players share it. */
function lines(state: RoomState, ranking: PlayerId[][], what: (id: PlayerId) => string): string[] {
  let place = 0;
  const all = ranking.flatMap((group) => {
    const mark = MEDALS[place] ?? `${place + 1}.`;
    place += group.length;
    return group.map((id) => {
      const detail = what(id);
      return `${mark} ${state.players.find((p) => p.id === id)?.name ?? '?'}${detail && `: ${detail}`}`;
    });
  });
  return all.length > MAX_LINES ? [...all.slice(0, MAX_LINES), `… ve ${all.length - MAX_LINES} kişi daha`] : all;
}

/** A finished round as a message to send to friends. */
export function roundText(state: RoomState, round: Round, game: GameDefinition): string {
  const result = round.result!;
  const what = (id: PlayerId) => {
    if (game.kind === 'race') return `${round.race?.[id]?.score ?? 0} ${game.scoreUnit}`;
    const score = result.scores?.[id];
    return score === undefined ? '' : String(score);
  };
  const level = game.levels ? ` (${levelLabel(levelFor(game, round.level))})` : '';
  const head = `${game.icon} ${game.name}${level}`;
  if (round.participants.length === 1) return `${head}\nSkorum: ${what(round.participants[0])}`;
  return [head, ...(result.ranking.length === 1 ? ['Berabere!'] : []), ...lines(state, result.ranking, what)].join('\n');
}

/** A finished tournament, multi-game list or Son Kalan. */
export function finalText(state: RoomState, t: Tournament): string {
  if (t.survival) return [`🪓 Son Kalan (${t.history.length} yarış)`, ...lines(state, survivalStandings(t.survival), () => '')].join('\n');
  const played = state.players.filter((p) => (t.points[p.id] ?? 0) > 0).map((p) => p.id);
  return [`🏆 ${t.picked ? 'Çoklu oyun' : 'Turnuva'} (${t.history.length} oyun)`, ...lines(state, standings(t, played), (id) => `${t.points[id]} puan`)].join('\n');
}
