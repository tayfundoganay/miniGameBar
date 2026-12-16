import { useState } from 'preact/hooks';
import type { RoomController } from '../core/room';
import { canStart, levelOf, type RoomState } from '../core/roomState';
import { DIFFICULTIES, LEVEL_NAMES, type Difficulty, type GameDefinition } from '../core/types';
import { GAMES, findGame } from '../games/registry';

const FILTER_KEY = 'mgb.lobbyFilter';

function savedFilter(): Difficulty | 'hepsi' {
  try {
    const v = localStorage.getItem(FILTER_KEY);
    return v === 'kolay' || v === 'orta' || v === 'zor' ? v : 'hepsi';
  } catch {
    return 'hepsi';
  }
}

export function DifficultyBadge({ game }: { game: GameDefinition }) {
  const d = DIFFICULTIES.find((x) => x.id === game.difficulty) ?? DIFFICULTIES[1];
  return (
    <span class={`diff diff-${d.id}`} title={`Zorluk: ${d.label}`}>
      {d.label}
    </span>
  );
}

export function Lobby({ room, state, isHost }: { room: RoomController; state: RoomState; isHost: boolean }) {
  const [filter, setFilterState] = useState<Difficulty | 'hepsi'>(savedFilter);
  const setFilter = (f: Difficulty | 'hepsi') => {
    setFilterState(f);
    try {
      localStorage.setItem(FILTER_KEY, f);
    } catch {
      /* private mode: filter just is not remembered */
    }
  };
  const selected = findGame(state.selectedGameId) ?? GAMES[0];
  const check = canStart(state, selected);
  const host = state.players.find((p) => p.id === state.hostId);
  const online = state.players.filter((p) => p.connected).length;
  const level = levelOf(state, selected);
  const shown = filter === 'hepsi' ? GAMES : GAMES.filter((g) => g.difficulty === filter);
  const countOf = (d: Difficulty) => GAMES.filter((g) => g.difficulty === d).length;

  return (
    <section class="lobby">
      <div class="lobby-head">
        <h2>Oyun seç</h2>
        <div class="filter" role="group" aria-label="Zorluğa göre filtrele">
          <button
            type="button"
            class={`chip ${filter === 'hepsi' ? 'on' : ''}`}
            aria-pressed={filter === 'hepsi'}
            onClick={() => setFilter('hepsi')}
          >
            Hepsi <small>{GAMES.length}</small>
          </button>
          {DIFFICULTIES.map((d) => (
            <button
              type="button"
              key={d.id}
              class={`chip chip-${d.id} ${filter === d.id ? 'on' : ''}`}
              aria-pressed={filter === d.id}
              onClick={() => setFilter(d.id)}
            >
              {d.icon} {d.label} <small>{countOf(d.id)}</small>
            </button>
          ))}
        </div>
      </div>
      <div class="game-grid">
        {shown.map((g) => (
          <button
            type="button"
            key={g.id}
            class={`game-card ${g.id === selected.id ? 'selected' : ''}`}
            onClick={() => room.selectGame(g.id)}
            disabled={!isHost}
          >
            <span class="card-top">
              <span class="icon">{g.icon}</span>
              <DifficultyBadge game={g} />
            </span>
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
              {g.levels && <span class="tag muted">3 seviye</span>}
            </span>
          </button>
        ))}
      </div>

      <div class="card rules">
        <h3>
          {selected.icon} {selected.name} <DifficultyBadge game={selected} />
        </h3>
        <p>{selected.rules}</p>
        {selected.levels && (
          <div class="levels">
            <span class="levels-label">Seviye</span>
            <div class="level-row" role="radiogroup" aria-label="Seviye">
              {selected.levels.map((desc, i) => (
                <button
                  type="button"
                  key={i}
                  role="radio"
                  aria-checked={level === i}
                  class={`level-btn ${level === i ? 'on' : ''}`}
                  disabled={!isHost}
                  onClick={() => room.selectLevel(selected.id, i)}
                >
                  <b>
                    {'★'.repeat(i + 1)} {LEVEL_NAMES[i]}
                  </b>
                  <small>{desc}</small>
                </button>
              ))}
            </div>
            {!isHost && <p class="hint">Seviyeyi oda sahibi seçer; herkes aynı seviyede oynar.</p>}
          </div>
        )}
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
