import { useEffect, useRef, useState } from 'preact/hooks';
import type { RoomController } from '../core/room';
import { playerFit, sortByPlayerFit } from '../core/playerFit';
import { canStart, levelOf, type RoomState } from '../core/roomState';
import { DIFFICULTIES, LEVEL_NAMES, type Difficulty, type GameDefinition } from '../core/types';
import { findGame } from '../games/registry';
import { useActiveGames } from '../net/gameSwitch';
import { HowToBody, HowToButton } from './HowTo';
import { RecordsBoard, RecordsButton } from './Records';
import { WeightLine, WeightTag } from './Scoring';
import { MultiGameSetup, TournamentSetup } from './Tournament';
import { TeamPanel } from './Teams';

const FILTER_KEY = 'mgb.lobbyFilter';
const MODE_KEY = 'mgb.lobbyMode';

type Mode = 'tek' | 'coklu' | 'turnuva';

function savedMode(): Mode {
  try {
    const v = localStorage.getItem(MODE_KEY);
    return v === 'turnuva' || v === 'coklu' ? v : 'tek';
  } catch {
    return 'tek';
  }
}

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
  const [mode, setModeState] = useState<Mode>(savedMode);
  const setMode = (m: Mode) => {
    setModeState(m);
    try {
      localStorage.setItem(MODE_KEY, m);
    } catch {
      /* not remembered */
    }
  };
  const setFilter = (f: Difficulty | 'hepsi') => {
    setFilterState(f);
    try {
      localStorage.setItem(FILTER_KEY, f);
    } catch {
      /* private mode: filter just is not remembered */
    }
  };
  const GAMES = useActiveGames();
  const picked = findGame(state.selectedGameId);
  // A game switched off by the admin is not offered; the host moves on to the first active one.
  const selected = picked && GAMES.includes(picked) ? picked : (GAMES[0] ?? picked!);
  useEffect(() => {
    if (isHost && state.phase === 'lobby' && selected.id !== state.selectedGameId) room.selectGame(selected.id);
  }, [isHost, state.phase, selected.id, state.selectedGameId]);
  const check = canStart(state, selected);
  const host = state.players.find((p) => p.id === state.hostId);
  const online = state.players.filter((p) => p.connected).length;
  const level = levelOf(state, selected);
  const shown = sortByPlayerFit(filter === 'hepsi' ? GAMES : GAMES.filter((g) => g.difficulty === filter), online);
  const firstMissing = shown.findIndex((g) => playerFit(g, online) === 'eksik');
  const firstCrowded = shown.findIndex((g) => playerFit(g, online) === 'fazla');
  const firstOff = shown.findIndex((g) => playerFit(g, online) !== 'uygun');
  const countOf = (d: Difficulty) => GAMES.filter((g) => g.difficulty === d).length;
  const rulesRef = useRef<HTMLDivElement>(null);
  const showRules = () => rulesRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });

  const modeTabs = isHost && (
    <div class="seg mode-tabs" role="tablist" aria-label="Oyun modu">
      <button type="button" role="tab" aria-selected={mode === 'tek'} class={mode === 'tek' ? 'on' : ''} onClick={() => setMode('tek')}>
        🎮 Tek oyun
      </button>
      <button type="button" role="tab" aria-selected={mode === 'coklu'} class={mode === 'coklu' ? 'on' : ''} onClick={() => setMode('coklu')}>
        🎯 Çoklu oyun<span class="wide-only"> (sen seç)</span>
      </button>
      <button type="button" role="tab" aria-selected={mode === 'turnuva'} class={mode === 'turnuva' ? 'on' : ''} onClick={() => setMode('turnuva')}>
        🏆 Turnuva<span class="wide-only"> (karışık oyunlar)</span>
      </button>
    </div>
  );

  if (isHost && mode === 'coklu') {
    return (
      <section class="lobby">
        {modeTabs}
        <MultiGameSetup room={room} state={state} />
      </section>
    );
  }

  if (isHost && mode === 'turnuva') {
    return (
      <section class="lobby">
        {modeTabs}
        <TournamentSetup room={room} state={state} />
      </section>
    );
  }

  return (
    <section class="lobby">
      {modeTabs}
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
        {firstOff !== 0 && (
          <p class="fit-divider" key="fit-ok">
            ✅ Şu an {online} kişiyle oynanabilir
          </p>
        )}
        {shown.map((g, i) => {
          const fit = playerFit(g, online);
          return [
          i === firstMissing && (
            <p class="fit-divider muted" key="fit-missing">
              ⏳ Daha fazla kişi gerekiyor
            </p>
          ),
          i === firstCrowded && (
            <p class="fit-divider muted" key="fit-crowded">
              🚫 Odada çok kişi var
            </p>
          ),
          <div class={`game-card-wrap fit-${fit}`} key={g.id}>
          <button
            type="button"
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
                <span class="tag genre" key={t}>
                  {t}
                </span>
              ))}
              <span class="tag muted">
                {g.minPlayers === g.maxPlayers ? `${g.minPlayers} kişi` : `${g.minPlayers}-${g.maxPlayers} kişi`}
              </span>
              {fit === 'eksik' && <span class="tag need">+{g.minPlayers - online} kişi gerekli</span>}
              {fit === 'fazla' && <span class="tag need">en fazla {g.maxPlayers} kişi</span>}
              {g.teams && <span class="tag team">👥 Takım</span>}
              {g.levels && <span class="tag muted">3 seviye</span>}
              <WeightTag game={g} level={levelOf(state, g)} />
            </span>
          </button>
          <RecordsButton game={g} level={levelOf(state, g)} />
          <HowToButton game={g} label="" />
          </div>,
          ];
        })}
      </div>

      <div class="card rules" ref={rulesRef}>
        <h3>
          {selected.icon} {selected.name} <DifficultyBadge game={selected} />
        </h3>
        <HowToBody game={selected} />
        <TeamPanel room={room} state={state} game={selected} isHost={isHost} />
        <WeightLine game={selected} level={level} />
        <details class="howto-more">
          <summary>Ayrıntılı kurallar</summary>
          <p>{selected.rules}</p>
        </details>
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
        <details class="lobby-records">
          <summary>🏆 Rekorlar</summary>
          <RecordsBoard game={selected} level={level} />
        </details>
      </div>

      {/* Stays at the bottom of the screen, so the host never scrolls past 30 games to press start. */}
      <div class="start-bar">
        <button type="button" class="start-pick" onClick={showRules} title="Kuralları göster">
          <span class="icon">{selected.icon}</span>
          <span class="start-text">
            <b>{selected.name}</b>
            <small>
              {selected.levels ? `${'★'.repeat(level + 1)} ${LEVEL_NAMES[level]} · ` : ''}
              {isHost ? (check.ok ? 'Kurallar ↓' : check.reason) : `${host?.name ?? 'Oda sahibi'} başlatacak`}
            </small>
          </span>
        </button>
        {isHost && (
          <button class="btn primary" type="button" disabled={!check.ok} onClick={() => room.start()}>
            Başlat ▶
          </button>
        )}
      </div>
    </section>
  );
}
