import { useEffect, useMemo, useState } from 'preact/hooks';
import type { RoomController } from '../core/room';
import { levelOf, type RoomState } from '../core/roomState';
import { createRng, randomSeed } from '../core/rng';
import {
  TOURNAMENT_MAX_GAMES,
  drawLineup,
  drawLineupForTime,
  estimateGameSec,
  estimateTournamentSec,
  fitsEveryone,
  formatDuration,
  standings,
  type Tournament,
} from '../core/tournament';
import { DIFFICULTIES, type Difficulty, type GameDefinition, type PlayerId } from '../core/types';
import { GAMES, findGame } from '../games/registry';
import { colorOf } from './colors';
import { HowToBody, HowToButton } from './HowTo';
import { DifficultyBadge } from './Lobby';
import { WeightTag } from './Scoring';

const MEDALS = ['🥇', '🥈', '🥉'];
const MIN_GAMES = 2;

type Source = 'rastgele' | 'elle';
type Size = 'sure' | 'adet';

const MIN_MINUTES = 5;
const MAX_MINUTES = 90;

const byName = (a: GameDefinition, b: GameDefinition) => a.name.localeCompare(b.name, 'tr');

/**
 * Host's tournament builder: a random lineup sized by a time budget or a game
 * count (or hand-picked games), a live time estimate, and a ✕ on each game to
 * swap it for another. The play order stays hidden: each game is drawn when
 * its turn comes.
 */
export function TournamentSetup({ room, state }: { room: RoomController; state: RoomState }) {
  const [source, setSource] = useState<Source>('rastgele');
  const [size, setSize] = useState<Size>('sure');
  const [diffs, setDiffs] = useState<Difficulty[]>(['kolay', 'orta', 'zor']);
  const [fitAll, setFitAll] = useState(true);
  const [count, setCount] = useState(5);
  const [minutes, setMinutes] = useState(10);
  const [seed, setSeed] = useState(randomSeed);
  const [picks, setPicks] = useState<string[]>([]);
  const [excluded, setExcluded] = useState<string[]>([]);

  const online = state.players.filter((p) => p.connected).length;
  const level = (g: GameDefinition) => levelOf(state, g);
  const pool = GAMES.filter((g) => diffs.includes(g.difficulty) && (!fitAll || fitsEveryone(g, online)));
  // Shuffle the whole pool once per seed, then drop cancelled games: cancelling
  // one only pulls the next game of the shuffle in, the rest stay put.
  const poolKey = pool.map((g) => g.id).join();
  const candidatesFor = (sd: number) =>
    drawLineup(pool, pool.length, createRng(sd)).filter((g) => !excluded.includes(g.id));
  const shuffled = useMemo(() => drawLineup(pool, pool.length, createRng(seed)), [seed, poolKey]);
  const candidates = shuffled.filter((g) => !excluded.includes(g.id));
  const maxCount = Math.min(candidates.length, TOURNAMENT_MAX_GAMES);
  const shownCount = Math.max(Math.min(count, maxCount), Math.min(MIN_GAMES, maxCount));
  // The slider never goes past what all fitting games together take, so a
  // longer setting always changes something.
  const allSec = estimateTournamentSec(candidates.slice(0, TOURNAMENT_MAX_GAMES), level);
  const maxMinutes = Math.min(MAX_MINUTES, Math.max(MIN_MINUTES, Math.ceil(allSec / 60 / 5) * 5));
  const shownMinutes = Math.min(minutes, maxMinutes);

  const randomLineup = (cands: GameDefinition[]) =>
    size === 'sure' ? drawLineupForTime(cands, shownMinutes * 60, level) : cands.slice(0, shownCount);
  const lineup: GameDefinition[] =
    source === 'elle' ? picks.map((id) => findGame(id)!).filter(Boolean) : randomLineup(candidates);
  const setKey = (gs: GameDefinition[]) => gs.map((g) => g.id).sort().join();
  // Every fitting game is already in: reshuffling can only change the hidden order.
  const allIn = source === 'rastgele' && lineup.length >= candidates.length;
  const [fresh, setFresh] = useState<string[]>([]);
  const reshuffle = () => {
    // Try a few seeds so the button always shows a different set of games.
    const now = setKey(lineup);
    let next = randomSeed();
    for (let i = 0; i < 30 && setKey(randomLineup(candidatesFor(next))) === now; i++) next = randomSeed();
    const added = randomLineup(candidatesFor(next)).filter((g) => !lineup.includes(g));
    setFresh(added.map((g) => g.id));
    setSeed(next);
  };
  const total = estimateTournamentSec(lineup, level);
  const canPlayNow = lineup.filter((g) => online >= g.minPlayers).length;
  const ready = lineup.length >= MIN_GAMES && canPlayNow > 0;
  const reserve = candidates.filter((g) => !lineup.includes(g)).map((g) => g.id);

  const toggleDiff = (d: Difficulty) =>
    setDiffs((cur) => (cur.includes(d) ? (cur.length > 1 ? cur.filter((x) => x !== d) : cur) : [...cur, d]));
  const togglePick = (id: string) =>
    setPicks((cur) =>
      cur.includes(id) ? cur.filter((x) => x !== id) : cur.length >= TOURNAMENT_MAX_GAMES ? cur : [...cur, id],
    );
  const cancel = (id: string) => {
    if (source === 'elle') setPicks((cur) => cur.filter((x) => x !== id));
    else setExcluded((cur) => [...cur, id]);
  };

  return (
    <div class="card tourney-setup">
      <h3>🏆 Turnuva kur</h3>
      <p class="hint">
        Seçilen oyunlar art arda oynanır; hangi oyunun ne zaman geleceği sürpriz, her oyun sırası gelince rastgele
        çekilir. Her oyunda kazanan 10 alır, diğerleri skorlarına göre 1-7 (kıl payı kaybeden 7'ye yakın); bu puan oyunun türüne ve zorluğuna göre çarpanla
        büyür (ör. zor, uzun bir oyun daha değerli). Oyunu izleyen 0 alır.
      </p>

      <div class="seg" role="radiogroup" aria-label="Oyun seçimi">
        <button type="button" role="radio" aria-checked={source === 'rastgele'} class={source === 'rastgele' ? 'on' : ''} onClick={() => setSource('rastgele')}>
          🎲 Rastgele karışık
        </button>
        <button type="button" role="radio" aria-checked={source === 'elle'} class={source === 'elle' ? 'on' : ''} onClick={() => setSource('elle')}>
          ✋ Kendim seçeyim
        </button>
      </div>

      <div class="filter" role="group" aria-label="Zorluk">
        {DIFFICULTIES.map((d) => (
          <button
            type="button"
            key={d.id}
            class={`chip chip-${d.id} ${diffs.includes(d.id) ? 'on' : ''}`}
            aria-pressed={diffs.includes(d.id)}
            onClick={() => toggleDiff(d.id)}
          >
            {d.icon} {d.label}
          </button>
        ))}
        <label class="check">
          <input type="checkbox" checked={fitAll} onChange={(e) => setFitAll((e.target as HTMLInputElement).checked)} />
          Sadece herkesin aynı anda oynayabildiği oyunlar ({online} kişi)
        </label>
      </div>

      {source === 'rastgele' ? (
        maxCount < MIN_GAMES ? (
          <p class="hint">Bu filtrelere uyan yeterli oyun yok. Zorluk ekle, kişi sınırı filtresini kapat ya da iptal ettiklerini geri al.</p>
        ) : (
          <>
            <div class="seg small" role="radiogroup" aria-label="Turnuva uzunluğu">
              <button type="button" role="radio" aria-checked={size === 'sure'} class={size === 'sure' ? 'on' : ''} onClick={() => setSize('sure')}>
                ⏱ Süreye göre
              </button>
              <button type="button" role="radio" aria-checked={size === 'adet'} class={size === 'adet' ? 'on' : ''} onClick={() => setSize('adet')}>
                #️⃣ Oyun sayısına göre
              </button>
            </div>
            <div class="count-row">
              {size === 'sure' ? (
                <>
                  <label for="tourney-len">
                    Süre: <b>~{shownMinutes} dk</b>
                  </label>
                  <input
                    id="tourney-len"
                    type="range"
                    min={MIN_MINUTES}
                    max={maxMinutes}
                    step={5}
                    value={shownMinutes}
                    onInput={(e) => {
                      setFresh([]);
                      setMinutes(Number((e.target as HTMLInputElement).value));
                    }}
                  />
                  <span class="muted">
                    {MIN_MINUTES}-{maxMinutes} dk
                  </span>
                </>
              ) : (
                <>
                  <label for="tourney-count">
                    Oyun sayısı: <b>{shownCount}</b>
                  </label>
                  <input
                    id="tourney-count"
                    type="range"
                    min={MIN_GAMES}
                    max={maxCount}
                    value={shownCount}
                    onInput={(e) => {
                      setFresh([]);
                      setCount(Number((e.target as HTMLInputElement).value));
                    }}
                  />
                  <span class="muted">
                    {MIN_GAMES}-{maxCount}
                  </span>
                </>
              )}
              <button
                type="button"
                class="btn small"
                disabled={allIn}
                title={allIn ? 'Uygun oyunların hepsi zaten turnuvada' : 'Başka oyunlar seç'}
                onClick={reshuffle}
              >
                🎲 Yeniden karıştır
              </button>
            </div>
            {allIn && (
              <p class="hint">
                Seçili filtrelere uyan {candidates.length} oyunun hepsi turnuvada, karıştıracak başka oyun yok. Daha çok
                çeşit için zorluk ekle{fitAll ? ' ya da kişi sınırı filtresini kapat' : ''}.
              </p>
            )}
          </>
        )
      ) : (
        <div class="pick-grid">
          {pool.map((g) => {
            const on = picks.includes(g.id);
            return (
              <button type="button" key={g.id} class={`pick ${on ? 'on' : ''}`} aria-pressed={on} onClick={() => togglePick(g.id)}>
                {on && <span class="pick-n">✓</span>}
                <span>{g.icon}</span> {g.name}
                <small>{formatDuration(estimateGameSec(g, level(g)))}</small>
              </button>
            );
          })}
        </div>
      )}

      <div class="lineup">
        <div class="lineup-head">
          <span>
            Turnuvadaki oyunlar: <b>{lineup.length}</b>
          </span>
          <span class="estimate" title="Oyunlar ve aradaki molalar dahil">
            ⏱ Tahmini süre <b>{lineup.length ? formatDuration(total) : '-'}</b>
          </span>
        </div>
        {lineup.length > 0 ? (
          <>
            <ul class="lineup-set">
              {lineup
                .slice()
                .sort(byName)
                .map((g) => (
                  <li key={g.id} class={`${online < g.minPlayers || online > g.maxPlayers ? 'warn' : ''} ${fresh.includes(g.id) ? 'fresh' : ''}`}>
                    <span>{g.icon}</span> {g.name} <DifficultyBadge game={g} /> <WeightTag game={g} level={level(g)} />
                    {fresh.includes(g.id) && <small class="new-tag">yeni</small>}
                    <small class="muted">{formatDuration(estimateGameSec(g, level(g)))}</small>
                    {online < g.minPlayers && <small class="note">en az {g.minPlayers} kişi, şu an atlanır</small>}
                    {online > g.maxPlayers && <small class="note">en fazla {g.maxPlayers} kişi, şu an atlanır</small>}
                    <button
                      type="button"
                      class="x-btn"
                      title={source === 'elle' ? 'Çıkar' : 'İptal et, yerine başka oyun gelsin'}
                      aria-label={`${g.name} iptal`}
                      onClick={() => cancel(g.id)}
                    >
                      ✕
                    </button>
                  </li>
                ))}
            </ul>
            <p class="hint">
              Sıra gizli: oyunlar burada alfabetik, turnuvada rastgele gelir.
              {source === 'rastgele' && ' İstemediğin oyunu ✕ ile iptal et, yerine başka bir oyun gelir.'}
            </p>
          </>
        ) : (
          <p class="hint">Yukarıdan oyunlara tıklayarak turnuvaya ekle (en az {MIN_GAMES}).</p>
        )}
        {source === 'rastgele' && excluded.length > 0 && (
          <p class="hint cancelled">
            İptal edilenler:{' '}
            {excluded.map((id) => {
              const g = findGame(id);
              return (
                <button type="button" key={id} class="chip" title="Geri al" onClick={() => setExcluded((cur) => cur.filter((x) => x !== id))}>
                  {g?.icon} {g?.name} ↩
                </button>
              );
            })}
          </p>
        )}
      </div>

      <button
        class="btn primary big"
        type="button"
        disabled={!ready}
        onClick={() => room.startTournament(lineup.map((g) => g.id), reserve)}
      >
        Turnuvayı başlat
      </button>
      <p class="hint">Seviyeli oyunlar, tek oyun sekmesinde o oyun için seçili seviyede oynanır (varsayılan Usta).</p>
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

/** Strip above the game: which game of how many; games still to come stay hidden. */
export function TournamentBar({ t }: { t: Tournament }) {
  const hidden = Math.max(0, t.gameIds.length - t.order.length);
  return (
    <div class="tourney-bar">
      <span>
        🏆 Turnuva · Oyun <b>{t.index + 1}</b>/{t.gameIds.length}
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
  const ids = state.players.filter((p) => p.connected || (t.points[p.id] ?? 0) > 0).map((p) => p.id);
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
      <h3>🏆 Turnuva puan durumu</h3>
      <StandingsList t={t} state={state} selfId={room.selfId} gained={gained} />
      <p class="next-up">
        {!drawn ? 'Sıradaki oyun çekiliyor…' : last ? 'Final tablosu' : `Sıradaki oyun: ${next!.icon} ${next!.name}`}
        {left !== null && <b> {left} sn</b>}
      </p>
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
            <button class="btn" type="button" onClick={() => room.rerollTournamentGame()} title="Bu oyun iptal olur, yerine başka bir oyun gelir">
              🔄 Bu oyunu iptal et
            </button>
          )}
          {!last && (
            <button class="btn" type="button" onClick={() => room.endTournament()}>
              Turnuvayı bitir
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
  const ids = state.players.filter((p) => p.connected || (t.points[p.id] ?? 0) > 0).map((p) => p.id);
  const top = standings(t, ids)[0] ?? [];
  const best = t.points[top[0]] ?? 0;
  const iWon = top.includes(room.selfId) && best > 0;
  const winners = top.map((id) => state.players.find((p) => p.id === id)?.name ?? '?').join(', ');
  const played = t.history.length;
  return (
    <div class="card results tourney-final">
      <h2>
        {best === 0
          ? 'Turnuva bitti'
          : top.length > 1
            ? `🏆 Zirvede berabere: ${winners}`
            : iWon
              ? 'Turnuvayı kazandın! 🏆'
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
    </div>
  );
}
