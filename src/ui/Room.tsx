import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { RoomController, RoomSnapshot } from '../core/room';
import { MOVE_WARN_MS, awaited, returnBy, type Round, type RoomState } from '../core/roomState';
import { levelFor, levelLabel, type LiveStream, type VersusGame } from '../core/types';
import { notePlayed } from '../core/played';
import { findGame } from '../games/registry';
import { AccountButton, useAccount } from './Account';
import { ChatPanel } from './Chat';
import { FocusBar, type RoomAction } from './FocusBar';
import { HowToButton } from './HowTo';
import { Logo } from './Logo';
import { Lobby } from './Lobby';
import { PlayerList, PlayerStrip, PresenceToasts } from './PlayerList';
import { RaceRunner } from './RaceRunner';
import { ReactionFloats } from './Reactions';
import { useCues } from './cues';
import { useFitBoard } from './fit';
import { isPhone, usePhone, usePlayingPage, useWakeLock } from './mobile';
import { NewVersion } from './NewVersion';
import { Results } from './Results';
import { ThemePicker } from './ThemePicker';
import { SurvivalBar, SurvivalFinal, SurvivalIntro } from './Survival';
import { TournamentBar, TournamentFinal, TournamentIntro } from './Tournament';
import { InviteDialog } from './Invite';
import { inviteLink } from './session';

interface Props {
  room: RoomController;
  code: string;
  /** Came in with someone's code, rather than opening a new room. */
  byCode: boolean;
  transportLabel: string;
  onLeave: () => void;
  /** The host removed this player. */
  onKicked: () => void;
}

export function Room({ room, code, byCode, transportLabel, onLeave, onKicked }: Props) {
  const [snap, setSnap] = useState<RoomSnapshot>(room.snapshot());
  const [copied, setCopied] = useState(false);
  const [inviting, setInviting] = useState(false);
  useEffect(() => room.subscribe(setSnap), [room]);
  const accountLevel = useAccount().level?.level;
  useEffect(() => room.setLevel(accountLevel), [room, accountLevel]);
  const stream = useMemo<LiveStream>(() => ({ send: (d) => room.sendStream(d), on: (cb) => room.onStream(cb) }), [room]);
  // Phone locked or another app opened: tell the room, so hosting moves on if it takes long.
  useEffect(() => {
    const onVis = () => room.setAway(document.visibilityState === 'hidden');
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [room]);

  const { state, isHost } = snap;
  const kicked = !isHost && !!state?.kicked?.includes(snap.selfId);
  useEffect(() => {
    if (kicked) onKicked();
  }, [kicked]);
  const phase = state?.phase;
  // A new screen (game, results, lobby) starts at the top, not where the lobby was scrolled to.
  useEffect(() => {
    if (!phase) return;
    // Phones: the final board can fill the screen, so go straight to who won.
    const results = phase === 'results' && isPhone() ? document.querySelector('.results') : null;
    if (results) results.scrollIntoView({ block: 'start' });
    else window.scrollTo({ top: 0 });
  }, [phase, state?.round?.id]);
  const playing = phase === 'playing';
  const playedId = playing && state?.round?.participants.includes(snap.selfId) ? state.round.gameId : null;
  useEffect(() => {
    if (playedId) notePlayed(playedId);
  }, [playedId, state?.round?.id]);
  const phone = usePhone();
  usePlayingPage(playing);
  useWakeLock(playing);
  useCues(state, findGame(state?.round?.gameId), snap.selfId);
  const stage = useRef<HTMLElement>(null);
  useFitBoard(stage, playing && phone);
  const copy = async () => {
    const link = inviteLink(code);
    // Phones get the native share sheet (WhatsApp, Messages…); desktops copy the link.
    if (navigator.share && matchMedia('(pointer: coarse)').matches) {
      try {
        await navigator.share({ title: 'Mini Oyun Bar', text: `Oda ${code} – gel, oynayalım!`, url: link });
        return;
      } catch (e) {
        if ((e as Error).name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      prompt('Davet linki:', link);
    }
  };

  // A stray tap on the logo or "Çık" mid-game would drop the player out of the round.
  const leave = () => {
    if (state?.phase === 'playing' && !confirm('Oyun sürüyor. Odadan çıkmak istediğine emin misin?')) return;
    onLeave();
  };

  const round = state?.round ?? null;
  const game = findGame(round?.gameId);

  const hostActions: RoomAction[] = [];
  if (isHost && state) {
    if (playing && !state.tournament) hostActions.push({ label: 'Turu bitir', run: () => room.backToLobby() });
    if (playing && state.tournament) hostActions.push({ label: 'Oyunu geç', title: state.tournament.survival ? 'Bu oyun iptal olur, kimse elenmez' : 'Bu oyun puansız biter', run: () => room.skipTournamentGame() });
    if (state.tournament && state.phase !== 'final')
      hostActions.push({ label: state.tournament.survival ? 'Son Kalan’ı bitir' : state.tournament.picked ? 'Oyunları bitir' : 'Turnuvayı bitir', run: () => room.endTournament() });
  }

  return (
    <div class={`room ${playing && round && game ? 'focused' : ''}`}>
      {playing && round && game && state && (
        <FocusBar room={room} state={state} round={round} game={game} selfId={snap.selfId} actions={hostActions} onLeave={leave} />
      )}
      <header class="topbar">
        <button class="logo" type="button" onClick={leave} title="Odadan çık" aria-label="Mini Oyun Bar, odadan çık">
          <Logo />
        </button>
        <div class="room-code">
          <span class="room-code-label">Oda</span>{' '}
          <button class="code-btn" type="button" title="QR kodu göster" aria-label={`${code}, QR kodu göster`} onClick={() => setInviting(true)}>
            <b>{code}</b>
            <svg viewBox="0 0 14 14" fill="currentColor" aria-hidden="true">
              <path d="M0 0h6v6H0zM2 2v2h2V2zM8 0h6v6H8zM10 2v2h2V2zM0 8h6v6H0zM2 10v2h2v-2zM8 8h2v2H8zM12 8h2v2h-2zM10 10h2v2h-2zM8 12h2v2H8zM12 12h2v2h-2z" fill-rule="evenodd" />
            </svg>
          </button>
          <button class="btn small" type="button" onClick={copy}>
            {copied ? 'Kopyalandı ✓' : '🔗 Davet et'}
          </button>
        </div>
        <div class="topbar-right">
          <span class="conn" title={transportLabel}>
            <span class="conn-label">{transportLabel}</span>
          </span>
          {hostActions.map((a) => (
            <button class="btn small ghost" type="button" key={a.label} title={a.title} onClick={a.run}>
              {a.label}
            </button>
          ))}
          <AccountButton />
          <ThemePicker />
          <button class="btn small ghost" type="button" onClick={leave}>
            Çık
          </button>
        </div>
      </header>

      {inviting && <InviteDialog code={code} copied={copied} onShare={copy} onClose={() => setInviting(false)} />}

      {snap.connection === 'lost' && (
        <div class="conn-lost" role="alert">
          📡 Bağlantı koptu, yeniden bağlanılıyor… Oyun kaldığı yerden devam edecek.
        </div>
      )}
      <NewVersion quiet={!!state && state.phase !== 'lobby'} />
      {state && <WaitBar room={room} state={state} isHost={isHost} />}
      {!state ? (
        <div class="card loading">Odaya bağlanılıyor…</div>
      ) : (
        <div class="room-body">
          <PlayerStrip state={state} selfId={snap.selfId} />
          <PresenceToasts state={state} selfId={snap.selfId} />
          <ReactionFloats state={state} chat={snap.chat} selfId={snap.selfId} />
          <main class="stage" ref={stage}>
            {state.phase === 'lobby' && <Lobby room={room} state={state} isHost={isHost} byCode={byCode} copied={copied} onInvite={copy} onQr={() => setInviting(true)} />}
            {state.phase === 'intro' && state.tournament && (
              state.tournament.survival ? <SurvivalIntro room={room} state={state} isHost={isHost} /> : <TournamentIntro room={room} state={state} isHost={isHost} />
            )}
            {state.phase === 'final' && state.tournament && (
              state.tournament.survival ? <SurvivalFinal room={room} state={state} isHost={isHost} /> : <TournamentFinal room={room} state={state} isHost={isHost} />
            )}
            {state.tournament && round?.tournamentGame !== undefined && state.phase !== 'final' && (
              state.tournament.survival ? <SurvivalBar t={state.tournament} selfId={snap.selfId} /> : <TournamentBar t={state.tournament} finale={!!round.finale} />
            )}
            {(state.phase === 'playing' || state.phase === 'results') && round && game && (
              <>
                <div class="game-title">
                  <span>{game.icon}</span> {game.name}
                  {game.levels && (
                    <span class="level-tag">
                      {levelLabel(levelFor(game, round.level))}
                    </span>
                  )}
                  <small>Tur {round.id}</small>
                  <HowToButton key={game.id} game={game} autoOpen={game.kind === 'versus' && state.phase === 'playing'} />
                </div>
                {game.kind === 'versus' && state.phase === 'playing' && game.waitingOn && round.moveBy !== undefined && (
                  <MoveClock room={room} state={state} round={round} game={game} selfId={snap.selfId} />
                )}
                {game.kind === 'versus' ? (
                  <game.View
                    state={round.game}
                    me={snap.selfId}
                    players={state.players}
                    participants={round.participants}
                    live={state.phase === 'playing'}
                    now={() => room.hostNow()}
                    secret={snap.secret}
                    teams={round.teams}
                    stream={stream}
                    send={(action: unknown) => room.sendAction({ t: 'game', roundId: round.id, action })}
                  />
                ) : (
                  state.phase === 'playing' && (
                    <RaceRunner key={round.id} room={room} state={state} round={round} game={game} />
                  )
                )}
                {state.phase === 'results' && round.result && (
                  <Results room={room} state={state} round={round} game={game} isHost={isHost} />
                )}
              </>
            )}
          </main>
          <div class="side">
            <PlayerList room={room} state={state} selfId={snap.selfId} />
            <ChatPanel room={room} state={state} chat={snap.chat} selfId={snap.selfId} />
          </div>
        </div>
      )}
    </div>
  );
}

/** Someone's connection dropped: how long their seat is kept, and a way for the host to go on without them. */
function WaitBar({ room, state, isHost }: { room: RoomController; state: RoomState; isHost: boolean }) {
  const [, setT] = useState(0);
  const someoneGone = state.players.some((p) => !p.connected && !p.left);
  useEffect(() => {
    if (!someoneGone) return;
    const t = setInterval(() => setT((x) => x + 1), 500);
    return () => clearInterval(t);
  }, [someoneGone]);
  const now = room.hostNow();
  const gone = awaited(state, now).filter((p) => p.id !== room.selfId);
  if (!gone.length) return null;
  const sec = Math.max(0, Math.ceil((Math.max(...gone.map(returnBy)) - now) / 1000));
  return (
    <div class="wait-bar" role="status">
      <span>
        📡 <b>{gone.map((p) => p.name).join(', ')}</b> bağlantısı koptu, dönmesi bekleniyor ({sec} sn)
      </span>
      {isHost && (
        <button class="btn small" type="button" onClick={() => room.stopWaiting()}>
          Beklemeden devam et
        </button>
      )}
    </div>
  );
}

/** Warns when a waited player is about to lose for not moving (games without their own timer). */
function MoveClock({ room, state, round, game, selfId }: { room: RoomController; state: RoomState; round: Round; game: VersusGame; selfId: string }) {
  const [, setT] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setT((x) => x + 1), 500);
    return () => clearInterval(t);
  }, []);
  const left = (round.moveBy ?? 0) - room.hostNow();
  if (left > MOVE_WARN_MS || left <= 0) return null;
  // A dropped player has their own countdown (WaitBar).
  const waiting = game.waitingOn!(round.game).filter((id) => state.players.some((p) => p.id === id && p.connected));
  if (!waiting.length) return null;
  const sec = Math.ceil(left / 1000);
  const mine = waiting.includes(selfId);
  const names = waiting.map((id) => state.players.find((p) => p.id === id)?.name ?? '?').join(', ');
  return (
    <div class={`move-clock ${mine ? 'mine' : ''}`} role="status">
      ⏳ {mine ? `Hamle sırası sende: ${sec} sn içinde oynamazsan kaybedersin.` : `${names} bekleniyor: ${sec} sn içinde oynamazsa kaybeder.`}
    </div>
  );
}
