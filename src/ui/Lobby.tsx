import { botsIn, botsNeeded, headCount, humansOnline } from '../core/bots';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { RoomController } from '../core/room';
import { playerFit, sortByPlayerFit } from '../core/playerFit';
import { canStart, levelOf, type RoomState } from '../core/roomState';
import { DIFFICULTIES, levelLabel, type Difficulty, type GameDefinition } from '../core/types';
import { findGame } from '../games/registry';
import { useActiveGames } from '../net/gameSwitch';
import { HowToBody, HowToButton } from './HowTo';
import { RecordsBoard, RecordsButton } from './Records';
import { WeightLine, WeightTag } from './Scoring';
import { MultiGameSetup, TournamentSetup } from './Tournament';
import { SurvivalSetup } from './Survival';
import { TeamPanel } from './Teams';
import { LevelPicker } from './LevelPicker';
import { GameIcon } from './GameIcon';
import { FavoriteButton, useFavorites } from './Favorite';
import { favoritesFirst } from '../core/favorites';
import { preferFresh, remember } from '../core/recent';
import { randomSeed, createRng, shuffle } from '../core/rng';
import { matchesSearch } from '../core/search';
import { WishBar, WishTag } from './Wishes';

const FILTER_KEY = 'mgb.lobbyFilter';
const MODE_KEY = 'mgb.lobbyMode';

type Mode = 'tek' | 'coklu' | 'turnuva' | 'sonkalan';
type Filter = Difficulty | 'hepsi' | 'favori' | 'takim';

function savedMode(): Mode {
  try {
    const v = localStorage.getItem(MODE_KEY);
    return v === 'turnuva' || v === 'coklu' || v === 'sonkalan' ? v : 'tek';
  } catch {
    return 'tek';
  }
}

function savedFilter(): Filter {
  try {
    const v = localStorage.getItem(FILTER_KEY);
    return v === 'kolay' || v === 'orta' || v === 'zor' || v === 'favori' || v === 'takim' ? v : 'hepsi';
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

interface LobbyProps {
  room: RoomController;
  state: RoomState;
  isHost: boolean;
  byCode: boolean;
  copied: boolean;
  onInvite: () => void;
  onQr: () => void;
}

export function Lobby({ room, state, isHost, byCode, copied, onInvite, onQr }: LobbyProps) {
  const [filter, setFilterState] = useState<Filter>(savedFilter);
  const [mode, setModeState] = useState<Mode>(savedMode);
  const setMode = (m: Mode) => {
    setModeState(m);
    try {
      localStorage.setItem(MODE_KEY, m);
    } catch {
      /* not remembered */
    }
  };
  const setFilter = (f: Filter) => {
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
  const online = humansOnline(state).length;
  const bots = botsIn(state).length;
  const fitOf = (g: GameDefinition) => playerFit(g, headCount(state, g));
  /** Computer players the selected game still needs; the host can start with them in one tap. */
  const fill = check.ok ? 0 : botsNeeded(state, selected);
  const level = levelOf(state, selected);
  const favs = useFavorites();
  const [query, setQuery] = useState('');
  const filtered = (
    filter === 'hepsi'
      ? GAMES
      : filter === 'favori'
        ? GAMES.filter((g) => favs.includes(g.id))
        : filter === 'takim'
          ? GAMES.filter((g) => g.teams)
          : GAMES.filter((g) => g.difficulty === filter)
  ).filter((g) => matchesSearch(g, query));
  const searching = query.trim() !== '';
  // Starred games lead each group, so they are the first thing seen.
  const sorted = sortByPlayerFit(favoritesFirst(filtered, favs), (g) => headCount(state, g));
  const fillable = (g: GameDefinition) => fitOf(g) === 'eksik' && botsNeeded(state, g) > 0;
  // Right after the games the room can play now: those it can play with computer players.
  const ready = sorted.filter((g) => fitOf(g) === 'uygun');
  const withBots = sorted.filter(fillable);
  const shown = [...ready, ...withBots, ...sorted.filter((g) => fitOf(g) !== 'uygun' && !fillable(g))];
  // Host: a random game of those listed that the room can play now, not repeating until all came up.
  // Games for adults only are left out: the host has to pick those.
  const playable = ready.filter((g) => !g.adult);
  const surprise = () => {
    const pick = preferFresh('surpriz', shuffle(createRng(randomSeed()), playable), (g) => g.id)[0];
    if (!pick) return;
    remember('surpriz', [pick.id]);
    room.selectGame(pick.id);
  };
  const favCount = GAMES.filter((g) => favs.includes(g.id)).length;
  const firstWithBots = withBots.length ? ready.length : -1;
  const firstMissing = shown.findIndex((g) => fitOf(g) === 'eksik' && !fillable(g));
  const firstCrowded = shown.findIndex((g) => fitOf(g) === 'fazla');
  const countOf = (d: Difficulty) => GAMES.filter((g) => g.difficulty === d).length;
  const rulesRef = useRef<HTMLDivElement>(null);
  const showRules = () => rulesRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });

  const modeTabs = isHost && (
    <div class="seg mode-tabs" role="tablist" aria-label="Oyun modu">
      <button type="button" role="tab" aria-selected={mode === 'tek'} class={mode === 'tek' ? 'on' : ''} onClick={() => setMode('tek')}>
        <span class="seg-icon">🎮</span>
        <span>Tek oyun</span>
      </button>
      <button type="button" role="tab" aria-selected={mode === 'coklu'} class={mode === 'coklu' ? 'on' : ''} onClick={() => setMode('coklu')}>
        <span class="seg-icon">🎯</span>
        <span>Çoklu oyun</span><span class="wide-only"> (sen seç)</span>
      </button>
      <button type="button" role="tab" aria-selected={mode === 'turnuva'} class={mode === 'turnuva' ? 'on' : ''} onClick={() => setMode('turnuva')}>
        <span class="seg-icon">🏆</span>
        <span>Turnuva</span><span class="wide-only"> (karışık oyunlar)</span>
      </button>
      <button type="button" role="tab" aria-selected={mode === 'sonkalan'} class={mode === 'sonkalan' ? 'on' : ''} onClick={() => setMode('sonkalan')}>
        <span class="seg-icon">🪓</span>
        <span>Son Kalan</span>
      </button>
    </div>
  );

  // Alone in the room: what to do next, in order. Gone as soon as someone joins.
  const nextStep = isHost && online < 2 && (
    <div class="card next-step">
      <div>
        <h3>{byCode ? `${state.code} odasında senden başka kimse yok` : 'Odan hazır'}</h3>
        <p>
          {byCode
            ? 'Arkadaşın çıkmış ya da kod yanlış olabilir. Kodu kontrol et ya da burada bekle.'
            : 'Arkadaşlarını çağır, sonra aşağıdan oyun seçip Başlat’a bas. Beklerken tek başına ya da 🤖 bilgisayara karşı da oynayabilirsin.'}
        </p>
      </div>
      <div class="next-step-actions">
        <button class={`btn ${byCode ? '' : 'primary'}`} type="button" onClick={onInvite}>
          {copied ? 'Link kopyalandı ✓' : 'Arkadaşlarını çağır'}
        </button>
        <button class="btn" type="button" onClick={onQr}>
          QR kod
        </button>
      </div>
    </div>
  );

  const wishes = (
    <WishBar
      room={room}
      state={state}
      games={GAMES}
      isHost={isHost}
      onPick={(id) => {
        setMode('tek');
        room.selectGame(id);
      }}
    />
  );

  if (isHost && mode === 'coklu') {
    return (
      <section class="lobby">
        {nextStep}
        {modeTabs}
        {wishes}
        <MultiGameSetup room={room} state={state} />
      </section>
    );
  }

  if (isHost && mode === 'turnuva') {
    return (
      <section class="lobby">
        {nextStep}
        {modeTabs}
        {wishes}
        <TournamentSetup room={room} state={state} />
      </section>
    );
  }

  if (isHost && mode === 'sonkalan') {
    return (
      <section class="lobby">
        {nextStep}
        {modeTabs}
        {wishes}
        <SurvivalSetup room={room} state={state} />
      </section>
    );
  }

  return (
    <section class="lobby">
      {nextStep}
      {modeTabs}
      <div class="lobby-head">
        <h2>{isHost ? 'Oyun seç' : `Oyunu ${host?.name ?? 'oda sahibi'} seçiyor`}</h2>
        {isHost && (
          <button type="button" class="btn small" disabled={!playable.length} onClick={surprise} title="Listedeki oyunlardan rastgele birini seçer">
            🎲 Rastgele seç
          </button>
        )}
        <div class="filter" role="group" aria-label="Zorluğa göre filtrele">
          <button
            type="button"
            class={`chip ${filter === 'hepsi' ? 'on' : ''}`}
            aria-pressed={filter === 'hepsi'}
            onClick={() => setFilter('hepsi')}
          >
            Hepsi <small>{GAMES.length}</small>
          </button>
          <button
            type="button"
            class={`chip chip-favori ${filter === 'favori' ? 'on' : ''}`}
            aria-pressed={filter === 'favori'}
            onClick={() => setFilter('favori')}
          >
            ⭐ Favoriler <small>{favCount}</small>
          </button>
          <button
            type="button"
            class={`chip chip-takim ${filter === 'takim' ? 'on' : ''}`}
            aria-pressed={filter === 'takim'}
            onClick={() => setFilter('takim')}
          >
            👥 Takım <small>{GAMES.filter((g) => g.teams).length}</small>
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
      {wishes}
      <div class="game-search">
        <span class="game-search-icon" aria-hidden="true">
          🔍
        </span>
        <input
          type="search"
          value={query}
          placeholder="Oyun ara…"
          aria-label="Oyun ara"
          enterKeyHint="search"
          onInput={(e) => setQuery((e.target as HTMLInputElement).value)}
          onKeyDown={(e) => e.key === 'Escape' && setQuery('')}
        />
        {searching && (
          <button type="button" class="game-search-clear" aria-label="Aramayı temizle" onClick={() => setQuery('')}>
            ✕
          </button>
        )}
      </div>
      <div class="game-grid">
        {searching && !shown.length && (
          <p class="fit-divider muted" key="search-empty">
            “{query.trim()}” ile eşleşen oyun yok{filter !== 'hepsi' ? ' (seçili filtrede). Filtreyi “Hepsi” yapıp tekrar dene.' : '.'}
          </p>
        )}
        {!searching && filter === 'favori' && !shown.length && (
          <p class="fit-divider muted" key="fav-empty">
            Henüz favori oyunun yok. Beğendiğin oyunun kartındaki ☆ düğmesine dokun, burada toplansın.
          </p>
        )}
        {ready.length > 0 && (
          <p class="fit-divider" key="fit-ok">
            ✅ Şu an {online} kişiyle{bots > 0 ? ` ve ${bots} bilgisayarla` : ''} oynanabilir
          </p>
        )}
        {shown.map((g, i) => {
          const fit = fitOf(g);
          const need = i >= firstWithBots && fillable(g) ? botsNeeded(state, g) : 0;
          const wanted = !!state.wishes?.[room.selfId]?.includes(g.id);
          return [
          i === firstWithBots && (
            <p class="fit-divider" key="fit-bots">
              🤖 Boş yerlere bilgisayar oturursa oynanabilir
            </p>
          ),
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
          <div class={`game-card-wrap fit-${need ? 'uygun' : fit}`} key={g.id}>
          <button
            type="button"
            class={`game-card ${g.id === selected.id ? 'selected' : ''} ${wanted && !isHost ? 'wanted' : ''}`}
            aria-pressed={isHost ? undefined : wanted}
            onClick={() => (isHost ? room.selectGame(g.id) : room.wish(g.id, !wanted))}
          >
            <span class="card-top">
              <GameIcon game={g} />
              {g.tags.includes('Yeni') && <span class="tag">Yeni</span>}
              <WishTag state={state} game={g} />
            </span>
            <strong>{g.name}</strong>
            <small>{g.tagline}</small>
            <span class="tags">
              <DifficultyBadge game={g} />
              <span class="tag muted">
                {g.minPlayers === g.maxPlayers ? `${g.minPlayers} kişi` : `${g.minPlayers}-${g.maxPlayers} kişi`}
              </span>
              {need > 0 && <span class="tag bot">🤖 +{need} bilgisayar</span>}
              {fit === 'eksik' && !need && <span class="tag need">+{g.minPlayers - headCount(state, g)} kişi gerekli</span>}
              {fit === 'fazla' && <span class="tag need">en fazla {g.maxPlayers} kişi</span>}
              {g.teams && <span class="tag team">👥 Takım</span>}
              <WeightTag game={g} level={levelOf(state, g)} />
            </span>
          </button>
          <FavoriteButton game={g} favs={favs} />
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
        <div class="tags">
          {selected.tags.map((t) => (
            <span class="tag" key={t}>
              {t}
            </span>
          ))}
        </div>
        <HowToBody game={selected} />
        <TeamPanel room={room} state={state} game={selected} isHost={isHost} />
        <WeightLine game={selected} level={level} />
        <details class="howto-more">
          <summary>Ayrıntılı kurallar</summary>
          <p>{selected.rules}</p>
        </details>
        <LevelPicker room={room} game={selected} level={level} isHost={isHost} />
        <details class="lobby-records">
          <summary>🏆 Rekorlar</summary>
          <RecordsBoard game={selected} level={level} />
        </details>
      </div>

      {/* Stays at the bottom of the screen, so the host never scrolls past 30 games to press start. */}
      <div class="start-bar">
        <button type="button" class="start-pick" onClick={showRules} title="Kuralları göster">
          <GameIcon game={selected} />
          <span class="start-text">
            <b>{selected.name}</b>
            <small>
              {selected.levels ? `${levelLabel(level)} · ` : ''}
              {isHost ? (check.ok ? 'Kurallar ↓' : fill ? `${fill} bilgisayar oyuncusuyla` : check.reason) : `${host?.name ?? 'Oda sahibi'} başlatacak`}
            </small>
          </span>
        </button>
        {isHost && (
          <button class="btn primary" type="button" disabled={!check.ok && !fill} onClick={() => room.start(fill > 0)}>
            {fill ? '🤖 Başlat ▶' : 'Başlat ▶'}
          </button>
        )}
      </div>
    </section>
  );
}
