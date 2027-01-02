import { humansOnline, isBot } from '../core/bots';
import { useEffect, useMemo, useState } from 'preact/hooks';
import { useTournamentProgress } from './Account';
import type { RoomController } from '../core/room';
import { levelOf, type RoomState } from '../core/roomState';
import { createRng, randomSeed } from '../core/rng';
import {
  INTRO_FLIP_MS,
  INTRO_LEAD_MS,
  FINALE_FACTOR,
  TOURNAMENT_MAX_GAMES,
  drawLineup,
  drawLineupForTime,
  estimateTournamentSec,
  fitsEveryone,
  formatDuration,
  standings,
  gamesWon,
  type Tournament,
} from '../core/tournament';
import { LEVEL_NAMES, NIGHTMARE, levelFor, levelLabel, type GameDefinition, type PlayerId } from '../core/types';
import { formatWeight } from '../core/scoring';
import { findGame } from '../games/registry';
import { useActiveGames, useTournamentGames } from '../net/gameSwitch';
import { colorOf } from './colors';
import { HowToBody, HowToButton } from './HowTo';
import { DifficultyBadge } from './Lobby';
import { finalText } from '../core/shareText';
import { ShareButton } from './Share';
import { GameSearch, type DifficultyFilter } from './GameSearch';
import { matchesSearch } from '../core/search';
import { SHELVES, shelfOf, type ShelfId } from '../core/shelves';

const MEDALS = ['🥇', '🥈', '🥉'];
const MIN_GAMES = 2;
const MIN_MINUTES = 5;
const MAX_MINUTES = 90;
const PICKS_KEY = 'mgb.multiPicks';
const LEVEL_KEY = 'mgb.multiLevel';

function savedLevel(): number {
  try {
    const saved = localStorage.getItem(LEVEL_KEY);
    const v = Number(saved);
    if (saved === null) return 1; // Number(null) is 0, the easiest level
    return v === 0 || v === 2 || v === NIGHTMARE ? v : 1;
  } catch {
    return 1;
  }
}

/** "Turnuva" or "Çoklu oyun", with its icon. */
export function modeTitle(t: Tournament): string {
  return t.picked ? '🎯 Çoklu oyun' : '🏆 Turnuva';
}

function savedPicks(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(PICKS_KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((id): id is string => typeof id === 'string' && !!findGame(id)) : [];
  } catch {
    return [];
  }
}

/**
 * Host's multi-game builder: the host picks the games one by one, and they are
 * played in that order. The list is remembered for the next time.
 */
export function MultiGameSetup({ room, state }: { room: RoomController; state: RoomState }) {
  const [savedList, setPicksState] = useState<string[]>(savedPicks);
  const [diff, setDiff] = useState<DifficultyFilter>('hepsi');
  const [query, setQuery] = useState('');
  const [shelf, setShelf] = useState<ShelfId | 'hepsi'>('hepsi');
  const [fitAll, setFitAll] = useState(false);
  const [lvl, setLvlState] = useState<number>(savedLevel);
  const setLvl = (n: number) => {
    setLvlState(n);
    try {
      localStorage.setItem(LEVEL_KEY, String(n));
    } catch {
      /* not remembered */
    }
  };
  const setPicks = (next: string[]) => {
    setPicksState(next);
    try {
      localStorage.setItem(PICKS_KEY, JSON.stringify(next));
    } catch {
      /* not remembered */
    }
  };

  const GAMES = useActiveGames();
  // Games the admin switched off since the list was saved are left out.
  const picks = savedList.filter((id) => GAMES.some((g) => g.id === id));
  const online = humansOnline(state).length;
  const level = (g: GameDefinition) => levelFor(g, lvl);
  const shown = GAMES.filter((g) => (diff === 'hepsi' || g.difficulty === diff) && (shelf === 'hepsi' || shelfOf(g) === shelf) && matchesSearch(g, query) && (!fitAll || fitsEveryone(g, online)));
  const games = picks.map((id) => findGame(id)).filter((g): g is GameDefinition => !!g);
  const playable = (g: GameDefinition) => online >= g.minPlayers;
  const total = estimateTournamentSec(games, level);
  const full = picks.length >= TOURNAMENT_MAX_GAMES;
  const ready = games.length >= MIN_GAMES && games.some(playable);

  const toggle = (id: string) =>
    setPicks(picks.includes(id) ? picks.filter((x) => x !== id) : full ? picks : [...picks, id]);
  const move = (i: number, by: number) => {
    const j = i + by;
    if (j < 0 || j >= picks.length) return;
    const next = picks.slice();
    [next[i], next[j]] = [next[j], next[i]];
    setPicks(next);
  };

  return (
    <div class="card tourney-setup multi-setup">
      <h3>🎯 Çoklu oyun</h3>
      <p class="hint">
        Oynamak istediğin oyunları sırayla seç, hepsi arka arkaya oynansın. Puanlar turnuvadaki gibi toplanır ve sonda
        genel sıralama çıkar.
      </p>

      <div class="filter multi-level" role="radiogroup" aria-label="Seviye">
        <span class="muted">Seviye:</span>
        {LEVEL_NAMES.map((_, i) => (
          <button
            type="button"
            key={i}
            role="radio"
            class={`chip ${lvl === i ? 'on' : ''}`}
            aria-checked={lvl === i}
            onClick={() => setLvl(i)}
          >
            {levelLabel(i)}
          </button>
        ))}
        <small class="muted">{lvl === NIGHTMARE ? 'Kâbus’u olmayan oyunlar Efsane’de oynanır.' : 'Seviyeli tüm oyunlar bu seviyede oynanır.'}</small>
      </div>

      <div class="multi-find">
        <GameSearch query={query} onQuery={setQuery} difficulty={diff} onDifficulty={setDiff} />
        <div class="filter" role="group" aria-label="Tür">
          {[{ id: 'hepsi' as const, icon: '', label: 'Hepsi' }, ...SHELVES].map((s) => (
            <button type="button" key={s.id} class={`chip ${shelf === s.id ? 'on' : ''}`} aria-pressed={shelf === s.id} onClick={() => setShelf(s.id)}>
              {s.icon} {s.label}
            </button>
          ))}
        </div>
        <label class="check">
          <input type="checkbox" checked={fitAll} onChange={(e) => setFitAll((e.target as HTMLInputElement).checked)} />
          Sadece herkesin aynı anda oynayabildiği oyunlar ({online} kişi)
        </label>
      </div>

      {!shown.length && <p class="hint">Bu seçimle eşleşen oyun yok.</p>}
      <ul class="multi-pool">
        {shown.map((g) => {
          const at = picks.indexOf(g.id);
          return (
            <li key={g.id}>
              <button
                type="button"
                class={`multi-game ${at >= 0 ? 'on' : ''}`}
                aria-pressed={at >= 0}
                disabled={at < 0 && full}
                onClick={() => toggle(g.id)}
                title={at >= 0 ? 'Listeden çıkar' : 'Listeye ekle'}
              >
                <span class="multi-num" aria-hidden="true">{at >= 0 ? at + 1 : '+'}</span>
                <span class="multi-icon">{g.icon}</span>
                <span class="multi-name">{g.name}</span>
                <small class="muted">
                  {g.minPlayers === g.maxPlayers ? g.minPlayers : `${g.minPlayers}-${g.maxPlayers}`} kişi
                </small>
              </button>
            </li>
          );
        })}
      </ul>

      <div class="multi-order">
        <h4>
          Oynanış sırası <small class="muted">({games.length}/{TOURNAMENT_MAX_GAMES})</small>
        </h4>
        {games.length === 0 ? (
          <p class="hint">Yukarıdan oyunlara dokunarak listeye ekle. En az {MIN_GAMES} oyun gerekli.</p>
        ) : (
          <ol>
            {games.map((g, i) => (
              <li key={g.id} class={playable(g) ? '' : 'off'}>
                <span class="multi-num">{i + 1}</span>
                <span class="multi-icon">{g.icon}</span>
                <span class="multi-name">
                  {g.name}
                  {!playable(g) && <small class="warn"> · {g.minPlayers} kişi gerek, sırası gelince yine eksikse atlanır</small>}
                </span>
                <span class="multi-btns">
                  <button type="button" class="btn small ghost" disabled={i === 0} onClick={() => move(i, -1)} aria-label={`${g.name} yukarı`}>
                    ↑
                  </button>
                  <button type="button" class="btn small ghost" disabled={i === games.length - 1} onClick={() => move(i, 1)} aria-label={`${g.name} aşağı`}>
                    ↓
                  </button>
                  <button type="button" class="btn small ghost" onClick={() => toggle(g.id)} aria-label={`${g.name} çıkar`}>
                    ✕
                  </button>
                </span>
              </li>
            ))}
          </ol>
        )}
        {games.length > 0 && (
          <button type="button" class="btn small ghost" onClick={() => setPicks([])}>
            Listeyi temizle
          </button>
        )}
      </div>

      {games.length > 0 && (
        <div class="tourney-total" title="Oyunlar ve aradaki molalar dahil">
          <span class="tourney-total-icon" aria-hidden="true">⏱</span>
          <span>
            Toplam oyun süresi
            <b>{formatDuration(total)}</b>
          </span>
          <small class="muted">Molalar dahil</small>
        </div>
      )}

      <button
        class="btn primary big"
        type="button"
        disabled={!ready}
        onClick={() => room.startTournament(picks, [], { picked: true, level: lvl })}
      >
        ▶ Oyunları başlat
      </button>
    </div>
  );
}

/**
 * Host's tournament builder: pick a length, and the games are drawn at random.
 * Only the total time is shown here; the games are revealed to everyone on the
 * opening screen once the tournament starts.
 */
export function TournamentSetup({ room, state }: { room: RoomController; state: RoomState }) {
  const [fitAll, setFitAll] = useState(true);
  const [minutes, setMinutes] = useState(15);
  const [seed, setSeed] = useState(randomSeed);

  // The admin picks these in the panel (`?yonetim`).
  const GAMES = useTournamentGames();
  const online = humansOnline(state).length;
  const level = (g: GameDefinition) => levelOf(state, g);
  const pool = GAMES.filter((g) => !fitAll || fitsEveryone(g, online));
  const poolKey = pool.map((g) => g.id).join();
  // Shuffled once per seed, so the time shown is the time of the games that will be played.
  const candidates = useMemo(() => drawLineup(pool, pool.length, createRng(seed)), [seed, poolKey]);
  // The slider never goes past what all fitting games together take, so a
  // longer setting always changes something.
  const allSec = estimateTournamentSec(candidates.slice(0, TOURNAMENT_MAX_GAMES), level);
  const maxMinutes = Math.min(MAX_MINUTES, Math.max(MIN_MINUTES, Math.ceil(allSec / 60 / 5) * 5));
  const shownMinutes = Math.min(minutes, maxMinutes);
  const lineup = candidates.length >= MIN_GAMES ? drawLineupForTime(candidates, shownMinutes * 60, level) : [];
  const total = estimateTournamentSec(lineup, level);
  const reserve = candidates.filter((g) => !lineup.includes(g)).map((g) => g.id);
  const ready = lineup.length >= MIN_GAMES && lineup.some((g) => online >= g.minPlayers);

  const start = () => {
    room.startTournament(lineup.map((g) => g.id), reserve);
    // A new draw for the next tournament.
    setSeed(randomSeed());
  };

  return (
    <div class="card tourney-setup">
      <h3>🏆 Turnuva</h3>
      <p class="hint">
        Oyunlar rastgele seçilir ve sürpriz kalır: turnuva başlayınca açılış ekranında herkese gösterilir. Her oyunda
        kazanan 10 alır, diğerleri skorlarına göre 1-7; bu puan oyunun türüne ve zorluğuna göre çarpanla büyür.
      </p>

      <label class="check">
        <input type="checkbox" checked={fitAll} onChange={(e) => setFitAll((e.target as HTMLInputElement).checked)} />
        Sadece herkesin aynı anda oynayabildiği oyunlar ({online} kişi)
      </label>

      {candidates.length < MIN_GAMES ? (
        <p class="hint">
          {GAMES.length < MIN_GAMES
            ? `Turnuva için en az ${MIN_GAMES} oyun gerekli. Oyunlar yönetim panelinden seçilir.`
            : 'Bu kişi sayısına uyan yeterli oyun yok. Yukarıdaki kişi sayısı seçeneğini kapat.'}
        </p>
      ) : (
        <>
          <div class="count-row">
            <label for="tourney-len">
              İstediğin süre: <b>~{shownMinutes} dk</b>
            </label>
            <input
              id="tourney-len"
              type="range"
              min={MIN_MINUTES}
              max={maxMinutes}
              step={5}
              value={shownMinutes}
              onInput={(e) => setMinutes(Number((e.target as HTMLInputElement).value))}
            />
            <span class="muted">
              {MIN_MINUTES}-{maxMinutes} dk
            </span>
          </div>
          <div class="tourney-total" title="Oyunlar ve aradaki molalar dahil">
            <span class="tourney-total-icon" aria-hidden="true">⏱</span>
            <span>
              Toplam oyun süresi
              <b>{formatDuration(total)}</b>
            </span>
            <small class="muted">Molalar dahil · oyunlar sürpriz 🎁</small>
          </div>
        </>
      )}

      <button class="btn primary big" type="button" disabled={!ready} onClick={start}>
        🎲 Turnuvayı başlat
      </button>
      <p class="hint">Seviyeli oyunlar, tek oyun sekmesinde o oyun için seçili seviyede oynanır (varsayılan Usta).</p>
      <TournamentPool games={GAMES} drawable={pool} />
    </div>
  );
}

/** Every game of the tournament; the ones that do not fit the players online are listed apart. */
function TournamentPool({ games, drawable }: { games: GameDefinition[]; drawable: GameDefinition[] }) {
  if (!games.length) return null;
  const ruledOut = games.filter((g) => !drawable.includes(g));
  const list = (items: GameDefinition[], off = false) => (
    <ul class={`tourney-pool-list ${off ? 'off' : ''}`}>
      {items.map((g) => (
        <li key={g.id}>
          <span aria-hidden="true">{g.icon}</span> {g.name}
        </li>
      ))}
    </ul>
  );
  return (
    <section class="tourney-pool" aria-label="Turnuva oyunları">
      <h4>
        Turnuva oyunları <small class="muted">({games.length})</small>
      </h4>
      {drawable.length > 0 && (
        <>
          <p class="hint">Turnuvanın oyunları bunların arasından çekilir:</p>
          {list(drawable)}
        </>
      )}
      {ruledOut.length > 0 && (
        <>
          <p class="hint">Kişi sayısı uymadığı için şu an çıkmaz:</p>
          {list(ruledOut, true)}
        </>
      )}
    </section>
  );
}

/**
 * Opening screen shown to everyone when a tournament starts: the games flip
 * in one by one, then a countdown to the first game. Timed from the host
 * clock, so late joiners land on the same moment.
 */
export function TournamentIntro({ room, state, isHost }: { room: RoomController; state: RoomState; isHost: boolean }) {
  const t = state.tournament!;
  const [, setTick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setTick((n) => n + 1), 100);
    return () => clearInterval(id);
  }, []);
  const games = t.gameIds.map((id) => findGame(id)).filter((g): g is GameDefinition => !!g);
  const elapsed = room.hostNow() - t.startedAt;
  const shown = Math.max(0, Math.min(games.length, Math.floor((elapsed - INTRO_LEAD_MS) / INTRO_FLIP_MS) + 1));
  const allShown = shown >= games.length;
  const left = t.nextAt === undefined ? 0 : Math.max(0, Math.ceil((t.nextAt - room.hostNow()) / 1000));
  const total = estimateTournamentSec(games, (g) => levelOf(state, g));
  return (
    <div class="card tourney-intro">
      <div class="intro-glow" aria-hidden="true" />
      <p class="intro-kicker">Mini Oyun Bar sunar</p>
      <h2 class="intro-title">{modeTitle(t)} başlıyor!</h2>
      <p class="intro-meta">
        <span>
          <b>{games.length}</b> oyun
        </span>
        <span>
          ⏱ <b>{formatDuration(total)}</b>
        </span>
        {t.level !== undefined && (
          <span>
            <b>{levelLabel(t.level)}</b>
          </span>
        )}
      </p>
      <ul class="intro-cards" aria-live="polite">
        {games.map((g, i) => (
          <li key={g.id} class={`intro-card ${i < shown ? 'shown' : ''}`}>
            <div class="intro-card-inner">
              <div class="intro-face intro-back" aria-hidden={i < shown}>
                {t.picked ? i + 1 : '❔'}
              </div>
              <div class="intro-face intro-front" aria-hidden={i >= shown}>
                {t.picked && <span class="intro-order">{i + 1}</span>}
                <span class="intro-icon">{g.icon}</span>
                <span class="intro-name">{g.name}</span>
                <DifficultyBadge game={g} />
              </div>
            </div>
          </li>
        ))}
      </ul>
      <p class="intro-foot">
        {allShown ? (
          <>
            {t.picked ? `İlk oyun ${games[0]?.icon ?? ''} ${games[0]?.name ?? ''}` : 'Sıra sürpriz, ilk oyun'}{' '}
            <b key={left} class="intro-count">
              {left}
            </b>{' '}
            sn sonra!
          </>
        ) : (
          t.picked ? 'Oyun sırası…' : 'Oyunlar çekiliyor…'
        )}
      </p>
      {isHost && (
        <div class="actions">
          <button class="btn primary" type="button" onClick={() => room.nextTournamentGame()}>
            Hemen başlat
          </button>
        </div>
      )}
    </div>
  );
}

/** Seconds left until the host's break ends, ticking on screen. */
function useCountdown(room: RoomController, at: number | undefined): number | null {
  const [, setTick] = useState(0);
  useEffect(() => {
    if (at === undefined) return;
    const t = setInterval(() => setTick((n) => n + 1), 250);
    return () => clearInterval(t);
  }, [at]);
  if (at === undefined) return null;
  return Math.max(0, Math.ceil((at - room.hostNow()) / 1000));
}

/**
 * Strip above the game: which game of how many; in a random tournament the
 * games still to come stay hidden, in multi-game mode they are listed in order.
 */
export function TournamentBar({ t, finale }: { t: Tournament; finale?: boolean }) {
  const hidden = Math.max(0, t.gameIds.length - t.order.length);
  if (t.picked) {
    const current = t.order[t.index];
    return (
      <div class="tourney-bar">
        <span>
          {modeTitle(t)} · Oyun <b>{t.index + 1}</b>/{t.gameIds.length}
          {finale && <b> · 🏁 Büyük final {formatWeight(FINALE_FACTOR)}</b>}
          {t.level !== undefined && <> · {levelLabel(t.level)}</>}
        </span>
        <span class="tourney-steps" aria-hidden="true">
          {t.gameIds.map((id) => (
            <span
              key={id}
              class={`step ${id === current ? 'now' : t.order.includes(id) ? 'done' : ''}`}
              title={findGame(id)?.name}
            >
              {findGame(id)?.icon}
            </span>
          ))}
        </span>
      </div>
    );
  }
  return (
    <div class="tourney-bar">
      <span>
        {modeTitle(t)} · Oyun <b>{t.index + 1}</b>/{t.gameIds.length}
          {finale && <b> · 🏁 Büyük final {formatWeight(FINALE_FACTOR)}</b>}
      </span>
      <span class="tourney-steps" aria-hidden="true">
        {t.order.map((id, i) => (
          <span key={i} class={`step ${i < t.index ? 'done' : i === t.index ? 'now' : ''}`} title={findGame(id)?.name}>
            {findGame(id)?.icon}
          </span>
        ))}
        {Array.from({ length: hidden }, (_, i) => (
          <span key={`h${i}`} class="step" title="Sürpriz">
            ❔
          </span>
        ))}
      </span>
    </div>
  );
}

function StandingsList({
  t,
  state,
  selfId,
  gained,
}: {
  t: Tournament;
  state: RoomState;
  selfId: string;
  gained?: Record<PlayerId, number>;
}) {
  const ids = state.players.filter((p) => !isBot(p.id) && (p.connected || (t.points[p.id] ?? 0) > 0)).map((p) => p.id);
  const wins = (id: string) => gamesWon(t, id);
  let place = 0;
  return (
    <ol class="ranking">
      {standings(t, ids).map((group) => {
        const p0 = place;
        place += group.length;
        return group.map((id) => {
          const p = state.players.find((x) => x.id === id);
          return (
            <li key={id} class={`${id === selfId ? 'me' : ''} ${p?.connected ? '' : 'away'}`}>
              <span class="medal">{MEDALS[p0] ?? `${p0 + 1}.`}</span>
              <span class="dot" style={{ background: colorOf(p?.color) }} />
              <span class="pname">{p?.name ?? '?'}</span>
              {wins(id) > 0 && (
                <small class="muted" title="Kazandığı oyun sayısı. Puan eşitse çok oyun kazanan öne geçer.">
                  🥇{wins(id)}
                </small>
              )}
              {gained && gained[id] !== undefined && <span class="muted">+{gained[id]}</span>}
              <b class="gain">{t.points[id] ?? 0}</b>
            </li>
          );
        });
      })}
    </ol>
  );
}

/** Under a tournament game's results: standings so far and the break countdown. */
export function TournamentBreak({
  room,
  state,
  t,
  isHost,
  gained,
}: {
  room: RoomController;
  state: RoomState;
  t: Tournament;
  isHost: boolean;
  gained?: Record<PlayerId, number>;
}) {
  const left = useCountdown(room, t.nextAt);
  const drawn = t.nextAt !== undefined;
  const next = findGame(t.nextGameId);
  const last = drawn && !next;
  const canSwap = !!next && (t.reserve.length > 0 || t.gameIds.length - t.order.length > 1);
  return (
    <div class="tourney-break">
      <h3>{modeTitle(t)} · puan durumu</h3>
      <StandingsList t={t} state={state} selfId={room.selfId} gained={gained} />
      <p class="next-up">
        {!drawn ? 'Sıradaki oyun çekiliyor…' : last ? 'Final tablosu' : `Sıradaki oyun: ${next!.icon} ${next!.name}`}
        {left !== null && <b> {left} sn</b>}
      </p>
      {next && t.finale && (
        <p class="summary">🏁 Büyük final: son oyunun puanları {formatWeight(FINALE_FACTOR)}. Henüz bitmedi!</p>
      )}
      {!last && next && (
        <div class="next-howto">
          <HowToBody game={next} compact />
          <HowToButton game={next} label="Tüm açıklama" />
        </div>
      )}
      {isHost && (
        <div class="actions">
          <button class="btn primary" type="button" disabled={!drawn} onClick={() => room.nextTournamentGame()}>
            {last ? 'Final tablosunu göster' : 'Hemen başlat'}
          </button>
          {canSwap && (
            <button
              class="btn"
              type="button"
              onClick={() => room.rerollTournamentGame()}
              title={t.picked ? 'Bu oyun atlanır, listedeki sonraki oyuna geçilir' : 'Bu oyun iptal olur, yerine başka bir oyun gelir'}
            >
              {t.picked ? '⏭ Bu oyunu atla' : '🔄 Bu oyunu iptal et'}
            </button>
          )}
          {!last && (
            <button class="btn" type="button" onClick={() => room.endTournament()}>
              {t.picked ? 'Bitir' : 'Turnuvayı bitir'}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/** Final leaderboard with a per-game breakdown. */
export function TournamentFinal({
  room,
  state,
  isHost,
}: {
  room: RoomController;
  state: RoomState;
  isHost: boolean;
}) {
  const t = state.tournament!;
  const ids = state.players.filter((p) => !isBot(p.id) && (p.connected || (t.points[p.id] ?? 0) > 0)).map((p) => p.id);
  const top = standings(t, ids)[0] ?? [];
  const best = t.points[top[0]] ?? 0;
  const iWon = top.includes(room.selfId) && best > 0;
  useTournamentProgress(state, iWon && top.length === 1, room.selfId);
  const winners = top.map((id) => state.players.find((p) => p.id === id)?.name ?? '?').join(', ');
  const played = t.history.length;
  return (
    <div class="card results tourney-final">
      <h2>
        {best === 0
          ? `${t.picked ? 'Oyunlar' : 'Turnuva'} bitti`
          : top.length > 1
            ? `🏆 Zirvede berabere: ${winners}`
            : iWon
              ? `${t.picked ? 'Genel sıralamada birincisin' : 'Turnuvayı kazandın'}! 🏆`
              : `🏆 Şampiyon: ${winners}`}
      </h2>
      <p class="summary">
        {played} oyun oynandı{played < t.gameIds.length ? ` (${t.gameIds.length} oyundan)` : ''}.
      </p>
      <StandingsList t={t} state={state} selfId={room.selfId} />
      {played > 0 && (
        <div class="tourney-table">
          <table>
            <thead>
              <tr>
                <th>Oyuncu</th>
                {t.history.map((h) => (
                  <th key={h.roundId} title={findGame(h.gameId)?.name}>
                    {findGame(h.gameId)?.icon}
                  </th>
                ))}
                <th>Toplam</th>
              </tr>
            </thead>
            <tbody>
              {standings(t, ids)
                .flat()
                .map((id) => (
                  <tr key={id} class={id === room.selfId ? 'me' : ''}>
                    <td>{state.players.find((p) => p.id === id)?.name ?? '?'}</td>
                    {t.history.map((h) => (
                      <td key={h.roundId}>{h.points[id] ?? '-'}</td>
                    ))}
                    <td>
                      <b>{t.points[id] ?? 0}</b>
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      )}
      {isHost ? (
        <div class="actions">
          <button class="btn primary" type="button" onClick={() => room.backToLobby()}>
            Lobiye dön
          </button>
        </div>
      ) : (
        <p class="hint">Oda sahibi lobiye dönünce yeni oyun ya da turnuva seçilebilir.</p>
      )}
      {played > 0 && <ShareButton text={finalText(state, t)} />}
    </div>
  );
}
