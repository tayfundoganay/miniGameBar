import { MAX_BOTS, botsIn, humansOnline, isBot } from '../core/bots';
import { ScoringGuide } from './Scoring';
import { useEffect, useRef, useState } from 'preact/hooks';
import { playerStatus, presenceEvents, presenceText, type PresenceEvent } from '../core/presence';
import type { RoomController } from '../core/room';
import type { RoomState } from '../core/roomState';
import type { Player } from '../core/types';
import { colorOf } from './colors';
import { LevelBadge } from './Account';
import { useSound } from './sound';

function useScore(state: RoomState) {
  const t = state.tournament;
  return (id: string) => (t ? t.points[id] ?? 0 : state.scores[id] ?? 0);
}

function sortPlayers(state: RoomState, scoreOf: (id: string) => number): Player[] {
  // Computer players sit out tournaments.
  return state.players.filter((p) => !state.tournament || !isBot(p.id)).sort((a, b) => scoreOf(b.id) - scoreOf(a.id) || a.joinedAt - b.joinedAt);
}

/** Without the 🤖 behind it, where the avatar already shows one. */
const botName = (p: Player) => p.name.replace(' 🤖', '');

function initial(name: string): string {
  return (name.trim()[0] ?? '?').toLocaleUpperCase('tr');
}

/** Full player panel: who is in the room, what they are doing and their score. */
export function PlayerList({ room, state, selfId }: { room: RoomController; state: RoomState; selfId: string }) {
  const t = state.tournament;
  const scoreOf = useScore(state);
  const players = sortPlayers(state, scoreOf);
  const online = players.filter((p) => p.connected);
  const people = humansOnline(state).length;
  const gone = players.filter((p) => !p.connected);
  const canAddBot = state.hostId === selfId && state.phase !== 'playing' && !t && botsIn(state).length < MAX_BOTS;
  return (
    <aside class="card players" id="oyuncular" aria-label="Odadaki oyuncular">
      <h3 class="players-head">
        <span>👥 Odadakiler</span>
        <span class="online-count" title="Şu an bağlı oyuncu sayısı">
          {people} çevrimiçi
        </span>
      </h3>
      <ol>
        {online.map((p, i) => (
          <Row key={p.id} room={room} p={p} rank={i + 1} state={state} selfId={selfId} score={scoreOf(p.id)} />
        ))}
      </ol>
      {canAddBot && (
        <button type="button" class="btn small bot-add" onClick={() => room.addBot()}>
          🤖 Bilgisayar ekle
        </button>
      )}
      {people < 2 && state.phase === 'lobby' && (
        <p class="hint invite-hint">Arkadaşlarını çağırmak için üstteki <b>Davet et</b> düğmesiyle linki paylaş.</p>
      )}
      {gone.length > 0 && (
        <>
          <h4 class="players-sub">Ayrılanlar · {gone.length}</h4>
          <ol class="gone">
            {gone.map((p) => (
              <Row key={p.id} room={room} p={p} state={state} selfId={selfId} score={scoreOf(p.id)} />
            ))}
          </ol>
        </>
      )}
      <p class="hint">
        {t?.survival ? '🪓 Son Kalan: sıralamayı puan değil, ne kadar dayandığın belirler.' : t ? (t.picked ? '🎯 Çoklu oyun puanı gösteriliyor.' : '🏆 Turnuva puanı gösteriliyor.') : 'Puan: oyundaki başarın (1-10) × oyunun çarpanı.'}
      </p>
      <ScoringGuide />
      <SoundSwitch />
    </aside>
  );
}

function SoundSwitch() {
  const [on, set] = useSound();
  return (
    <button type="button" class="btn small ghost sound-btn" aria-pressed={on} onClick={() => set(!on)}>
      {on ? '🔊 Sesler açık' : '🔇 Sesler kapalı'}
    </button>
  );
}

function Row({ room, p, rank, state, selfId, score }: { room: RoomController; p: Player; rank?: number; state: RoomState; selfId: string; score: number }) {
  const st = playerStatus(state, p.id);
  const me = p.id === selfId;
  const tally = state.tally?.[p.id];
  const [open, setOpen] = useState(false);
  const bot = isBot(p.id);
  const manage = state.hostId === selfId && !me && !bot;
  const kicked = !!state.kicked?.includes(p.id);
  // Handing over in the middle of a game would deal hidden cards again.
  const canCrown = state.phase === 'lobby' || state.phase === 'results' || state.phase === 'final';
  return (
    <li class={`${p.connected ? '' : 'away'} ${me ? 'me' : ''}`}>
      {rank !== undefined && <span class="rank">{rank}</span>}
      <span class="avatar" style={{ background: colorOf(p.color) }} aria-hidden="true">
        {bot ? '🤖' : initial(p.name)}
      </span>
      <span class="pinfo">
        <span class="pname">
          {p.id === state.hostId && <span title="Oda sahibi">👑 </span>}
          {bot ? botName(p) : p.name}
          {me && <em> (sen)</em>}
          <LevelBadge level={p.lvl} />
        </span>
        <span class={`pstatus st-${st.kind}`}>{st.label}</span>
        {tally && !state.tournament && (
          <small class="muted" title="Bu odada: oynadığı oyun, kazandığı oyun, oyun başına ortalama puan">
            {tally.played} oyun · 🥇 {tally.won} · ort. {(tally.points / tally.played).toFixed(1).replace('.', ',')}
          </small>
        )}
      </span>
      <b class="pscore" title="Puan">
        {score}
      </b>
      {bot && state.hostId === selfId && state.phase !== 'playing' && (
        <button type="button" class="host-btn" aria-label={`${botName(p)}: bilgisayar oyuncusunu çıkar`} onClick={() => room.removeBot(p.id)}>
          ✕
        </button>
      )}
      {manage && p.connected && (
        <button type="button" class="host-btn" aria-expanded={open} aria-label={`${p.name} için seçenekler`} onClick={() => setOpen(!open)}>
          ⋯
        </button>
      )}
      {manage && kicked && (
        <button type="button" class="btn small ghost" onClick={() => room.unkick(p.id)}>
          Geri al
        </button>
      )}
      {manage && open && p.connected && (
        <span class="host-actions">
          <button
            type="button"
            class="btn small"
            disabled={!canCrown}
            title={canCrown ? undefined : 'Oyun sürerken devredilemez'}
            onClick={() => {
              setOpen(false);
              room.makeHost(p.id);
            }}
          >
            👑 Oda sahibi yap
          </button>
          <button type="button" class="btn small ghost" onClick={() => confirm(`${p.name} odadan çıkarılsın mı?`) && room.kick(p.id)}>
            Odadan çıkar
          </button>
        </span>
      )}
    </li>
  );
}

/** Compact always-visible row of players for narrow screens, where the panel sits below the game. */
export function PlayerStrip({ state, selfId }: { state: RoomState; selfId: string }) {
  const scoreOf = useScore(state);
  const online = sortPlayers(state, scoreOf).filter((p) => p.connected);
  const go = () => document.getElementById('oyuncular')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  return (
    <button type="button" class="player-strip" onClick={go} title="Oyuncu listesine git">
      <span class="strip-count">👥 {humansOnline(state).length}</span>
      {online.map((p) => {
        const st = playerStatus(state, p.id);
        return (
          <span key={p.id} class={`strip-chip st-${st.kind} ${p.id === selfId ? 'me' : ''}`} title={`${p.name} · ${st.label}`}>
            <span class="avatar sm" style={{ background: colorOf(p.color) }}>
              {isBot(p.id) ? '🤖' : initial(p.name)}
            </span>
            <span class="strip-name">
              {p.id === state.hostId && '👑'}
              {p.id === selfId ? 'Sen' : isBot(p.id) ? botName(p) : p.name}
            </span>
            <b>{scoreOf(p.id)}</b>
          </span>
        );
      })}
    </button>
  );
}

interface Toast extends PresenceEvent {
  key: number;
}

/** Short notices when someone joins, leaves, comes back or becomes host. */
export function PresenceToasts({ state, selfId }: { state: RoomState; selfId: string }) {
  const prev = useRef<RoomState | null>(null);
  const seq = useRef(0);
  const [toasts, setToasts] = useState<Toast[]>([]);
  useEffect(() => {
    const before = prev.current;
    prev.current = state;
    if (!before) return;
    const events = presenceEvents(before, state).filter((e) => {
      // The wait bar already says it when their seat in a running round is being kept.
      if (e.kind === 'lost' && playerStatus(state, e.id).kind === 'away') return false;
      return e.kind === 'host' || e.id !== selfId;
    });
    if (!events.length) return;
    const added = events.map((e) => ({ ...e, key: ++seq.current }));
    setToasts((t) => [...t, ...added].slice(-4));
    const keys = new Set(added.map((a) => a.key));
    setTimeout(() => setToasts((t) => t.filter((x) => !keys.has(x.key))), 4000);
  }, [state.players, state.hostId]);
  if (!toasts.length) return null;
  return (
    <div class="toasts" role="status" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.key} class={`toast toast-${t.kind}`}>
          <span class="avatar sm" style={{ background: colorOf(t.color) }}>
            {initial(t.name)}
          </span>
          {presenceText(t, selfId)}
        </div>
      ))}
    </div>
  );
}
