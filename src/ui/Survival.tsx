import { humansOnline } from '../core/bots';
import { useEffect, useState } from 'preact/hooks';
import type { RoomController } from '../core/room';
import { survivalProblem, type RoomState } from '../core/roomState';
import {
  INTRO_FLIP_MS,
  INTRO_LEAD_MS,
  TOURNAMENT_BREAK_MS,
  estimateTournamentSec,
  formatDuration,
  survivalLevel,
  survivalPool,
  survivalStandings,
  type Tournament,
} from '../core/tournament';
import { NIGHTMARE, levelFor, levelLabel, type PlayerId } from '../core/types';
import { findGame } from '../games/registry';
import { useActiveGames } from '../net/gameSwitch';
import { useTournamentProgress } from './Account';
import { colorOf } from './colors';
import { HowToBody, HowToButton } from './HowTo';
import { finalText } from '../core/shareText';
import { ShareButton } from './Share';

/** Son Kalan: races back to back, and the last player of each one is out. */

const MEDALS = ['🥇', '🥈', '🥉'];

const nameOf = (state: RoomState, id: PlayerId) => state.players.find((p) => p.id === id)?.name ?? '?';

/** Players who went out in the game that just ended. */
const justOut = (t: Tournament): PlayerId[] => t.survival!.out.filter((o) => o.round === t.index).map((o) => o.id);

/** Title of a round's results for this player, or undefined for the usual one. */
export function survivalHeadline(t: Tournament, me: PlayerId): string | undefined {
  const s = t.survival!;
  const lost = justOut(t);
  if (lost.includes(me)) return 'Elendin 🪓';
  if (s.alive.length === 1) return s.alive[0] === me ? 'Son kalan sensin! 🏆' : 'Son Kalan belli oldu!';
  if (!lost.length) return 'Berabere, kimse elenmedi!';
  return s.alive.includes(me) ? 'Turu geçtin! 🎉' : 'Tur bitti';
}

function useTick(ms: number) {
  const [, setTick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setTick((n) => n + 1), ms);
    return () => clearInterval(id);
  }, [ms]);
}

const secondsTo = (room: RoomController, at: number | undefined) => (at === undefined ? null : Math.max(0, Math.ceil((at - room.hostNow()) / 1000)));

function People({ state, ids, selfId, out = [], fresh = [] }: { state: RoomState; ids: PlayerId[]; selfId: PlayerId; out?: PlayerId[]; fresh?: PlayerId[] }) {
  return (
    <ul class="sk-people">
      {ids.map((id) => (
        <li key={id} class={`sk-person ${id === selfId ? 'me' : ''} ${out.includes(id) ? 'out' : ''} ${fresh.includes(id) ? 'new-out' : ''}`}>
          <span class="dot" style={{ background: colorOf(state.players.find((p) => p.id === id)?.color) }} />
          {nameOf(state, id)}
        </li>
      ))}
    </ul>
  );
}

export function SurvivalSetup({ room, state }: { room: RoomController; state: RoomState }) {
  const pool = survivalPool(useActiveGames());
  const online = humansOnline(state).length;
  const problem = survivalProblem(state);
  // A typical run: one race fewer than there are players.
  const avg = pool.length ? estimateTournamentSec(pool, (g) => levelFor(g, 2)) / pool.length : 0;
  const duels = pool.filter((g) => levelFor(g, NIGHTMARE) === NIGHTMARE);
  return (
    <div class="card tourney-setup">
      <h3>🪓 Son Kalan</h3>
      <p class="hint">
        Rastgele rekor yarışları arka arkaya oynanır. Her yarışta sonuncu olan elenir, son kalan kazanır. Son sırada
        berabere kalanlar birlikte elenir; herkes berabereyse kimse elenmez.
      </p>
      <ul class="sk-steps">
        <li>
          <b>{levelLabel(1)}</b>
          <small>İlk turlar</small>
        </li>
        <li>
          <b>{levelLabel(2)}</b>
          <small>Yarısı elenince</small>
        </li>
        <li>
          <b>{levelLabel(NIGHTMARE)}</b>
          <small>Son iki kişi: {duels.map((g) => `${g.icon} ${g.name}`).join(', ') || 'Efsane seviyesinde'}</small>
        </li>
      </ul>
      {!problem && pool.length > 0 && (
        <div class="tourney-total" title="Yarışlar ve aradaki molalar dahil">
          <span class="tourney-total-icon" aria-hidden="true">
            ⏱
          </span>
          <span>
            En çok {online - 1} tur
            <b>{formatDuration(avg * (online - 1))}</b>
          </span>
          <small class="muted">
            {online} oyuncu · {pool.length} yarıştan rastgele 🎁
          </small>
        </div>
      )}
      {problem && <p class="hint">{problem}</p>}
      {!problem && !pool.length && <p class="hint">Açık olan oyunlar arasında uygun rekor yarışı yok.</p>}
      <button class="btn primary big" type="button" disabled={!!problem || !pool.length} onClick={() => room.startSurvival(pool.map((g) => g.id))}>
        🪓 Son Kalan’ı başlat
      </button>
    </div>
  );
}

export function SurvivalIntro({ room, state, isHost }: { room: RoomController; state: RoomState; isHost: boolean }) {
  useTick(200);
  const t = state.tournament!;
  const s = t.survival!;
  const shown = Math.max(0, Math.min(s.start.length, Math.floor((room.hostNow() - t.startedAt - INTRO_LEAD_MS) / INTRO_FLIP_MS) + 1));
  return (
    <div class="card tourney-intro">
      <div class="intro-glow" aria-hidden="true" />
      <p class="intro-kicker">Mini Oyun Bar sunar</p>
      <h2 class="intro-title">🪓 Son Kalan başlıyor!</h2>
      <p class="intro-meta">
        <span>
          <b>{s.start.length}</b> oyuncu, <b>1</b> kazanan
        </span>
      </p>
      <People state={state} ids={s.start.slice(0, shown)} selfId={room.selfId} />
      <p class="intro-foot">
        Her yarışta sonuncu elenir. İlk yarış <b class="intro-count">{secondsTo(room, t.nextAt) ?? 0}</b> sn sonra!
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

/** Strip above the game: how many are left and how hard it is by now. */
export function SurvivalBar({ t, selfId }: { t: Tournament; selfId: PlayerId }) {
  const s = t.survival!;
  const inGame = s.alive.includes(selfId);
  return (
    <div class="tourney-bar">
      <span>
        🪓 Son Kalan · Tur <b>{t.index + 1}</b> · <b>{s.alive.length}</b>/{s.start.length} oyuncu kaldı
      </span>
      <span class="muted">{inGame ? 'Sonuncu olma!' : 'İzliyorsun'}</span>
    </div>
  );
}

export function SurvivalBreak({ room, state, t, isHost }: { room: RoomController; state: RoomState; t: Tournament; isHost: boolean }) {
  useTick(250);
  const s = t.survival!;
  const lost = justOut(t);
  const drawn = t.nextAt !== undefined;
  const next = findGame(t.nextGameId);
  const last = drawn && !next;
  const level = next ? levelFor(next, t.level ?? survivalLevel(s.start.length, s.alive.length)) : 0;
  const left = secondsTo(room, t.nextAt);
  return (
    <div class="tourney-break">
      <h3>
        🪓 {lost.length ? `Elenen: ${lost.map((id) => nameOf(state, id)).join(', ')}` : 'Kimse elenmedi'} · {s.alive.length} oyuncu kaldı
      </h3>
      <People state={state} ids={s.start} selfId={room.selfId} out={s.out.map((o) => o.id)} fresh={lost} />
      <p class="next-up">
        {!drawn ? 'Sıradaki yarış çekiliyor…' : last ? 'Final tablosu' : `${s.alive.length === 2 ? 'Son düello' : 'Sıradaki yarış'}: ${next!.icon} ${next!.name}`}
        {!last && next?.levels && ` · ${levelLabel(level)}`}
        {left !== null && <b> {left} sn</b>}
      </p>
      {next && (
        <div class="next-howto">
          {level === NIGHTMARE && <p class="sk-twist">💀 {next.levels![NIGHTMARE]}</p>}
          <HowToBody game={next} compact />
          <HowToButton game={next} label="Tüm açıklama" />
        </div>
      )}
      {isHost && (
        <div class="actions">
          <button class="btn primary" type="button" disabled={!drawn} onClick={() => room.nextTournamentGame()}>
            {last ? 'Final tablosunu göster' : 'Hemen başlat'}
          </button>
          {next && t.gameIds.length > 1 && (
            <button class="btn" type="button" onClick={() => room.rerollTournamentGame()} title={`Yerine başka bir yarış gelir, mola ${TOURNAMENT_BREAK_MS / 1000} sn’den yeniden başlar`}>
              🔄 Bu yarışı değiştir
            </button>
          )}
          {!last && (
            <button class="btn" type="button" onClick={() => room.endTournament()}>
              Bitir
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export function SurvivalFinal({ room, state, isHost }: { room: RoomController; state: RoomState; isHost: boolean }) {
  const t = state.tournament!;
  const s = t.survival!;
  const top = s.alive;
  const iWon = top.length === 1 && top[0] === room.selfId;
  useTournamentProgress(state, iWon, room.selfId);
  let place = 0;
  return (
    <div class="card results tourney-final">
      <h2>
        {iWon
          ? 'Son kalan sensin! 🏆'
          : top.length === 1
            ? `🏆 Son kalan: ${nameOf(state, top[0])}`
            : top.length
              ? `🤝 Ayakta kalanlar: ${top.map((id) => nameOf(state, id)).join(', ')}`
              : 'Son Kalan bitti'}
      </h2>
      <p class="summary">
        {s.start.length} oyuncu, {t.history.length} yarış.
      </p>
      <ol class="ranking">
        {survivalStandings(s).map((group) => {
          const p0 = place;
          place += group.length;
          return group.map((id) => {
            const out = s.out.find((o) => o.id === id);
            const p = state.players.find((x) => x.id === id);
            // A half step means the player left after that round instead of losing it.
            const how = !out ? 'ayakta kaldı' : Number.isInteger(out.round) ? `${out.round + 1}. turda elendi` : 'odadan ayrıldı';
            return (
              <li key={id} class={id === room.selfId ? 'me' : ''}>
                <span class="medal">{MEDALS[p0] ?? `${p0 + 1}.`}</span>
                <span class="dot" style={{ background: colorOf(p?.color) }} />
                <span class="pname">{p?.name ?? '?'}</span>
                <span class="muted">{how}</span>
              </li>
            );
          });
        })}
      </ol>
      {isHost ? (
        <div class="actions">
          <button class="btn primary" type="button" onClick={() => room.backToLobby()}>
            Lobiye dön
          </button>
        </div>
      ) : (
        <p class="hint">Oda sahibi lobiye dönünce yeni oyun seçilebilir.</p>
      )}
      {t.history.length > 0 && <ShareButton text={finalText(state, t)} />}
    </div>
  );
}
