import type { RoomController } from '../core/room';
import { previewTeams, type RoomState } from '../core/roomState';
import { TEAMS, teamProblem } from '../core/teams';
import type { GameDefinition } from '../core/types';
import { colorOf } from './colors';

/**
 * Lobby panel for team games: the two teams as they will play. The host taps
 * a player to move them to the other team or shuffles everyone; players not
 * placed yet join the smaller team.
 */
export function TeamPanel({ room, state, game, isHost }: { room: RoomController; state: RoomState; game: GameDefinition; isHost: boolean }) {
  if (!game.teams) return null;
  const teams = previewTeams(state);
  const problem = teamProblem(teams.map((t) => t.length), game.teams);
  const placed = state.teams ?? {};
  const size = (n: number) => `${n}'${n === 2 ? 'ye' : 'e'} ${n}`;
  const rule = game.teams.min === game.teams.max ? size(game.teams.min) : `${size(game.teams.min)} – ${size(game.teams.max)}`;
  return (
    <div class="team-panel">
      <div class="team-panel-head">
        <b>👥 Takımlar</b>
        <small class="muted">{rule}</small>
        {isHost && (
          <button type="button" class="btn small ghost" onClick={() => room.shuffleTeams()}>
            🎲 Karıştır
          </button>
        )}
      </div>
      <div class="team-cols">
        {teams.map((ids, t) => (
          <div class="team-col" key={t} style={{ '--tc': TEAMS[t].color } as any}>
            <h4>
              {TEAMS[t].icon} {TEAMS[t].name} <small>{ids.length}</small>
            </h4>
            <ul>
              {ids.map((id) => {
                const p = state.players.find((x) => x.id === id);
                return (
                  <li key={id}>
                    <button
                      type="button"
                      class="team-chip"
                      disabled={!isHost}
                      title={isHost ? 'Diğer takıma geçir' : undefined}
                      onClick={() => room.setTeam(id, 1 - t)}
                    >
                      <span class="dot" style={{ background: colorOf(p?.color) }} />
                      <span class="team-chip-name">{p?.name ?? '?'}</span>
                      {placed[id] === undefined && <small class="muted"> (otomatik)</small>}
                      {isHost && <span class="team-move">{t === 0 ? '→' : '←'}</span>}
                    </button>
                  </li>
                );
              })}
              {ids.length === 0 && <li class="muted">Boş</li>}
            </ul>
          </div>
        ))}
      </div>
      <p class="hint">
        {problem ??
          (isHost ? 'Bir oyuncuya dokunarak diğer takıma geçir. Yeni gelenler kendiliğinden küçük takıma katılır.' : 'Takımları oda sahibi ayarlar.')}
      </p>
    </div>
  );
}
