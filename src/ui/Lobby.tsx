import type { RoomController } from '../core/room';
import { canStart, type RoomState } from '../core/roomState';
import { GAMES, findGame } from '../games/registry';

export function Lobby({ room, state, isHost }: { room: RoomController; state: RoomState; isHost: boolean }) {
  const selected = findGame(state.selectedGameId) ?? GAMES[0];
  const check = canStart(state, selected);
  const host = state.players.find((p) => p.id === state.hostId);
  const online = state.players.filter((p) => p.connected).length;

  return (
    <section class="lobby">
      <h2>Oyun seç</h2>
      <div class="game-grid">
        {GAMES.map((g) => (
          <button
            type="button"
            key={g.id}
            class={`game-card ${g.id === selected.id ? 'selected' : ''}`}
            onClick={() => room.selectGame(g.id)}
            disabled={!isHost}
          >
            <span class="icon">{g.icon}</span>
            <strong>{g.name}</strong>
            <small>{g.tagline}</small>
            <span class="tags">
              {g.tags.map((t) => (
                <span class="tag" key={t}>
                  {t}
                </span>
              ))}
              <span class="tag muted">
                {g.minPlayers === g.maxPlayers ? `${g.minPlayers} kişi` : `${g.minPlayers}-${g.maxPlayers} kişi`}
              </span>
            </span>
          </button>
        ))}
      </div>

      <div class="card rules">
        <h3>
          {selected.icon} {selected.name}
        </h3>
        <p>{selected.rules}</p>
        {selected.maxPlayers < online && (
          <p class="hint">
            Bu oyun {selected.maxPlayers} kişilik: en az oynamış olanlar oturur, diğerleri izler.
          </p>
        )}
        {isHost ? (
          <>
            <button class="btn primary big" type="button" disabled={!check.ok} onClick={() => room.start()}>
              Başlat
            </button>
            {!check.ok && <p class="hint">{check.reason}</p>}
          </>
        ) : (
          <p class="hint">Oyunu oda sahibi {host ? <b>{host.name}</b> : null} seçip başlatacak.</p>
        )}
      </div>
    </section>
  );
}
