import { botsIn, botsNeeded, headCount, humansOnline } from '../core/bots';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { RoomController } from '../core/room';
import { playerFit, sortByPlayerFit } from '../core/playerFit';
import { canStart, levelOf, type RoomState } from '../core/roomState';
import { DIFFICULTIES, levelLabel, type GameDefinition } from '../core/types';
import { findGame } from '../games/registry';
import { useActiveGames } from '../net/gameSwitch';
import { GameSearch, type DifficultyFilter } from './GameSearch';
import { GameSheet } from './GameSheet';
import { HowToButton } from './HowTo';
import { RecordsButton } from './Records';
import { WeightTag } from './Scoring';
import { Shelf } from './Shelf';
import { MultiGameSetup, TournamentSetup } from './Tournament';
import { SurvivalSetup } from './Survival';
import { GameIcon } from './GameIcon';
import { FavoriteButton, useFavorites } from './Favorite';
import { estimateGameSec, formatDuration } from '../core/tournament';
import './lobby.css';
import { favoritesFirst } from '../core/favorites';
import { playedGames } from '../core/played';
import { SHELVES, shelfOf, shelve, type ShelfId } from '../core/shelves';
import { preferFresh, remember } from '../core/recent';
import { randomSeed, createRng, shuffle } from '../core/rng';
import { matchesSearch } from '../core/search';
import { WishBar, WishButton, WishTag } from './Wishes';

const FILTER_KEY = 'mgb.lobbyFilter';
const MODE_KEY = 'mgb.lobbyMode';

type Mode = 'tek' | 'coklu' | 'turnuva' | 'sonkalan';
type Filter = ShelfId | 'hepsi' | 'favori';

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
    return v === 'favori' || SHELVES.some((s) => s.id === v) ? (v as Filter) : 'hepsi';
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
  const [difficulty, setDifficulty] = useState<DifficultyFilter>('hepsi');
  const [played] = useState(playedGames);
  const filtered = GAMES.filter(
    (g) =>
      (filter === 'hepsi' || (filter === 'favori' ? favs.includes(g.id) : shelfOf(g) === filter)) &&
      (difficulty === 'hepsi' || g.difficulty === difficulty) &&
      matchesSearch(g, query),
  );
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
  /** Nothing narrowed down: browse shelf by shelf. Otherwise one list of what matches. */
  const browsing = filter === 'hepsi' && difficulty === 'hepsi' && !searching;
  const byId = (ids: readonly string[]) => ids.map((id) => GAMES.find((g) => g.id === id)).filter((g): g is GameDefinition => !!g);
  const [sheet, setSheet] = useState(false);
  const headRef = useRef<HTMLDivElement>(null);
  const chipsRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Keep the chosen chip in sight on phones, where the chips scroll sideways.
    const row = chipsRef.current;
    const on = row?.querySelector<HTMLElement>('.chip.on');
    if (row && on) row.scrollLeft = on.offsetLeft - (row.clientWidth - on.offsetWidth) / 2;
  }, [filter]);
  const openShelf = (f: Filter) => {
    setFilter(f);
    headRef.current?.scrollIntoView({ block: 'start' });
  };
  const peopleTag = (g: GameDefinition) => (
    <span class="tag muted">{g.minPlayers === g.maxPlayers ? `${g.minPlayers} kişi` : `${g.minPlayers}-${g.maxPlayers} kişi`}</span>
  );
  const card = (g: GameDefinition, compact = false) => {
    const fit = fitOf(g);
    const need = fillable(g) ? botsNeeded(state, g) : 0;
    const wanted = !!state.wishes?.[room.selfId]?.includes(g.id);
    return (
      <div class={`game-card-wrap fit-${need ? 'uygun' : fit} ${compact ? 'compact' : ''}`} key={g.id}>
        <button
          type="button"
          class={`game-card ${g.id === selected.id ? 'selected' : ''} ${wanted && !isHost ? 'wanted' : ''}`}
          aria-pressed={isHost ? g.id === selected.id : wanted}
          onClick={() => (isHost ? room.selectGame(g.id) : room.wish(g.id, !wanted))}
        >
          <span class="card-top">
            <GameIcon game={g} />
            {!compact && g.tags.includes('Yeni') && <span class="tag">Yeni</span>}
            <WishTag state={state} game={g} />
          </span>
          <strong>{g.name}</strong>
          <small>{g.tagline}</small>
          <span class="tags">
            {(!compact || (!need && fit === 'uygun')) && <DifficultyBadge game={g} />}
            {peopleTag(g)}
            {need > 0 && <span class="tag bot">🤖 +{need}{compact ? '' : ' bilgisayar'}</span>}
            {fit === 'eksik' && !need && <span class="tag need">+{g.minPlayers - headCount(state, g)} kişi{compact ? '' : ' gerekli'}</span>}
            {fit === 'fazla' && <span class="tag need">en fazla {g.maxPlayers}{compact ? '' : ' kişi'}</span>}
            {!compact && g.teams && <span class="tag team">👥 Takım</span>}
            {!compact && <WeightTag game={g} level={levelOf(state, g)} />}
          </span>
        </button>
        <FavoriteButton game={g} favs={favs} />
        {!compact && <RecordsButton game={g} level={levelOf(state, g)} />}
        {!compact && <HowToButton game={g} label="" />}
      </div>
    );
  };

  const startNote = [
    isHost ? (check.ok ? '' : fill ? `+${fill} 🤖` : check.reason) : `${host?.name ?? 'Oda sahibi'} başlatacak`,
    (check.ok || fill || !isHost) && (selected.levels ? levelLabel(level) : selected.teams ? 'Takımlar' : 'Kurallar'),
  ]
    .filter(Boolean)
    .join(' · ');
  const startButton = isHost && (
    <button class="btn primary" type="button" disabled={!check.ok && !fill} onClick={() => room.start(fill > 0)}>
      Başlat ▶
    </button>
  );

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
      <div class="lobby-head" ref={headRef}>
        <h2>{isHost ? 'Oyun seç' : `Oyunu ${host?.name ?? 'oda sahibi'} seçiyor`}</h2>
        {isHost && (
          <button type="button" class="btn small" disabled={!playable.length} onClick={surprise} title="Listedeki oyunlardan rastgele birini seçer">
            🎲 Rastgele seç
          </button>
        )}
        <div class="filter" role="group" aria-label="Türe göre filtrele" ref={chipsRef}>
          {(
            [
              { id: 'hepsi', text: 'Hepsi', count: GAMES.length },
              { id: 'favori', text: '⭐ Favoriler', count: favCount },
              ...SHELVES.map((s) => ({ id: s.id, text: `${s.icon} ${s.label}`, count: GAMES.filter((g) => shelfOf(g) === s.id).length })),
            ] as { id: Filter; text: string; count: number }[]
          ).map((c) => (
            <button type="button" key={c.id} class={`chip ${filter === c.id ? 'on' : ''}`} aria-pressed={filter === c.id} onClick={() => setFilter(c.id)}>
              {c.text} <small>{c.count}</small>
            </button>
          ))}
        </div>
      </div>
      {wishes}
      <GameSearch query={query} onQuery={setQuery} difficulty={difficulty} onDifficulty={setDifficulty} />
      {browsing ? (
        <div class="shelves">
          {byId(played).length > 0 && (
            <Shelf icon="🕘" label="Son oynadıkların">
              {byId(played).map((g) => card(g, true))}
            </Shelf>
          )}
          {favCount > 0 && (
            <Shelf icon="⭐" label="Favorilerin" count={favCount} onAll={() => openShelf('favori')}>
              {byId(favs).map((g) => card(g, true))}
            </Shelf>
          )}
          {shelve(shown, (g) => fitOf(g) === 'uygun' || fillable(g)).map((s) => (
            <Shelf key={s.id} icon={s.icon} label={s.label} count={s.games.length} onAll={() => openShelf(s.id)}>
              {s.games.map((g) => card(g, true))}
            </Shelf>
          ))}
        </div>
      ) : (
      <div class="game-grid">
        {!shown.length && (filter !== 'favori' || favCount > 0 || searching) && (
          <div class="fit-divider empty-list" key="empty">
            <p>{searching ? `“${query.trim()}” ile eşleşen oyun yok.` : 'Bu seçimle eşleşen oyun yok.'}</p>
            {(filter !== 'hepsi' || difficulty !== 'hepsi') && (
              <button
                type="button"
                class="btn small"
                onClick={() => {
                  setFilter('hepsi');
                  setDifficulty('hepsi');
                }}
              >
                Bütün oyunlarda ara
              </button>
            )}
          </div>
        )}
        {!searching && filter === 'favori' && !favCount && (
          <p class="fit-divider muted" key="fav-empty">
            Henüz favori oyunun yok. Beğendiğin oyunun kartındaki ☆ düğmesine dokun, burada toplansın.
          </p>
        )}
        {ready.length > 0 && (
          <p class="fit-divider" key="fit-ok">
            ✅ Şu an {online} kişiyle{bots > 0 ? ` ve ${bots} bilgisayarla` : ''} oynanabilir
          </p>
        )}
        {shown.map((g, i) => [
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
          card(g),
        ])}
      </div>
      )}

      {/* Stays at the bottom of the screen: the picked game, its settings and start, wherever the list is scrolled to. */}
      <div class="start-bar">
        <button type="button" class="start-pick" aria-haspopup="dialog" onClick={() => setSheet(true)} title="Seviye, kurallar ve rekorlar">
          <GameIcon game={selected} />
          <span class="start-text">
            <b>{selected.name}</b>
            <small>{startNote}</small>
          </span>
          <svg class="start-more" viewBox="0 0 12 12" aria-hidden="true">
            <path d="M2 8l4-4 4 4" fill="none" stroke="currentColor" stroke-width="2" />
          </svg>
        </button>
        {startButton}
      </div>
      {sheet && (
        <GameSheet
          room={room}
          state={state}
          game={selected}
          isHost={isHost}
          onClose={() => setSheet(false)}
          badges={
            <>
              <DifficultyBadge game={selected} />
              {peopleTag(selected)}
              <span class="tag muted">{formatDuration(estimateGameSec(selected, level))}</span>
            </>
          }
        >
          <p class="muted">{isHost ? (check.ok ? '' : fill ? `Boş yerlere ${fill} bilgisayar oturur.` : check.reason) : `${host?.name ?? 'Oda sahibi'} başlatacak.`}</p>
          {isHost ? startButton : <WishButton room={room} state={state} game={selected} />}
        </GameSheet>
      )}
    </section>
  );
}
