import { useEffect, useMemo, useState } from 'preact/hooks';
import type { RoomController } from '../core/room';
import { levelOf, type RoomState } from '../core/roomState';
import { createRng, randomSeed } from '../core/rng';
import {
  TOURNAMENT_MAX_GAMES,
  drawLineup,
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

const MEDALS = ['🥇', '🥈', '🥉'];
const MIN_GAMES = 2;

type Source = 'rastgele' | 'elle';

/** Host's tournament builder: random or hand-picked lineup, a slider for the count and a time estimate. */
export function TournamentSetup({ room, state }: { room: RoomController; state: RoomState }) {
  const [source, setSource] = useState<Source>('rastgele');
  const [diffs, setDiffs] = useState<Difficulty[]>(['kolay', 'orta', 'zor']);
  const [fitAll, setFitAll] = useState(true);
  const [count, setCount] = useState(5);
  const [seed, setSeed] = useState(randomSeed);
  const [picks, setPicks] = useState<string[]>([]);

  const online = state.players.filter((p) => p.connected).length;
  const pool = GAMES.filter((g) => diffs.includes(g.difficulty) && (!fitAll || fitsEveryone(g, online)));
  const maxCount = Math.min(pool.length, TOURNAMENT_MAX_GAMES);
  const shownCount = Math.max(Math.min(count, maxCount), Math.min(MIN_GAMES, maxCount));

  const lineup = useMemo<GameDefinition[]>(() => {
    if (source === 'elle') return picks.map((id) => findGame(id)!).filter(Boolean);
    return drawLineup(pool, shownCount, createRng(seed));
    // pool is derived from diffs/fitAll/online
  }, [source, picks, seed, shownCount, diffs.join(), fitAll, online]);

  const level = (g: GameDefinition) => levelOf(state, g);
  const total = estimateTournamentSec(lineup, level);
  const canPlayNow = lineup.filter((g) => online >= g.minPlayers).length;
  const ready = lineup.length >= MIN_GAMES && canPlayNow > 0;

  const toggleDiff = (d: Difficulty) =>
    setDiffs((cur) => (cur.includes(d) ? (cur.length > 1 ? cur.filter((x) => x !== d) : cur) : [...cur, d]));
  const togglePick = (id: string) =>
    setPicks((cur) =>
      cur.includes(id) ? cur.filter((x) => x !== id) : cur.length >= TOURNAMENT_MAX_GAMES ? cur : [...cur, id],
    );

  return (
    <div class="card tourney-setup">
      <h3>🏆 Turnuva kur</h3>
      <p class="hint">
        Seçilen oyunlar art arda oynanır. Her oyunda 1. olan 10 puan, sonuncu 1 puan alır (arası eşit dağılır),
        oyunu izleyen 0 alır. En çok puanı toplayan turnuvayı kazanır.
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
          <p class="hint">Bu filtrelere uyan yeterli oyun yok. Zorluk ekle ya da kişi sınırı filtresini kapat.</p>
        ) : (
          <div class="count-row">
            <label for="tourney-count">
              Oyun sayısı: <b>{shownCount}</b>
            </label>
            <input
              id="tourney-count"
              type="range"
              min={MIN_GAMES}
              max={maxCount}
              value={shownCount}
              onInput={(e) => setCount(Number((e.target as HTMLInputElement).value))}
            />
            <span class="muted">
              {MIN_GAMES}-{maxCount}
            </span>
            <button type="button" class="btn small" onClick={() => setSeed(randomSeed())}>
              🎲 Yeniden karıştır
            </button>
          </div>
        )
      ) : (
        <div class="pick-grid">
          {pool.map((g) => {
            const n = picks.indexOf(g.id);
            return (
              <button type="button" key={g.id} class={`pick ${n >= 0 ? 'on' : ''}`} onClick={() => togglePick(g.id)}>
                {n >= 0 && <span class="pick-n">{n + 1}</span>}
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
            Sıra: <b>{lineup.length}</b> oyun
          </span>
          <span class="estimate" title="Oyunlar ve aradaki molalar dahil">
            ⏱ Tahmini süre <b>{lineup.length ? formatDuration(total) : '-'}</b>
          </span>
        </div>
        {lineup.length > 0 ? (
          <ol>
            {lineup.map((g) => (
              <li key={g.id} class={online < g.minPlayers ? 'warn' : ''}>
                <span>{g.icon}</span> {g.name} <DifficultyBadge game={g} />
                <small class="muted">{formatDuration(estimateGameSec(g, level(g)))}</small>
                {online < g.minPlayers && <small class="note">en az {g.minPlayers} kişi, şu an atlanır</small>}
                {online > g.maxPlayers && <small class="note">{g.maxPlayers} kişilik, sırayla oturulur</small>}
              </li>
            ))}
          </ol>
        ) : (
          <p class="hint">Yukarıdan oyunlara tıklayarak sırayı oluştur (en az {MIN_GAMES}).</p>
        )}
      </div>

      <button
        class="btn primary big"
        type="button"
        disabled={!ready}
        onClick={() => room.startTournament(lineup.map((g) => g.id))}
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

/** Strip above the game: which game of how many, and what comes next. */
export function TournamentBar({ t }: { t: Tournament }) {
  const next = findGame(t.gameIds[t.index + 1]);
  return (
    <div class="tourney-bar">
      <span>
        🏆 Turnuva · Oyun <b>{t.index + 1}</b>/{t.gameIds.length}
      </span>
      <span class="tourney-steps" aria-hidden="true">
        {t.gameIds.map((id, i) => (
          <span key={i} class={`step ${i < t.index ? 'done' : i === t.index ? 'now' : ''}`} title={findGame(id)?.name}>
            {findGame(id)?.icon}
          </span>
        ))}
      </span>
      {next && <small class="muted">Sıradaki: {next.name}</small>}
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
  const last = t.index >= t.gameIds.length - 1;
  const next = findGame(t.gameIds[t.index + 1]);
  return (
    <div class="tourney-break">
      <h3>🏆 Turnuva puan durumu</h3>
      <StandingsList t={t} state={state} selfId={room.selfId} gained={gained} />
      <p class="next-up">
        {last ? 'Final tablosu' : `Sıradaki oyun: ${next?.icon ?? ''} ${next?.name ?? ''}`}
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
          <button class="btn primary" type="button" onClick={() => room.nextTournamentGame()}>
            {last ? 'Final tablosunu göster' : 'Hemen başlat'}
          </button>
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
