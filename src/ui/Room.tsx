import { useEffect, useState } from 'preact/hooks';
import type { RoomController, RoomSnapshot } from '../core/room';
import { LEVEL_NAMES, levelFor } from '../core/types';
import { findGame } from '../games/registry';
import { ChatPanel } from './Chat';
import { HowToButton } from './HowTo';
import { Lobby } from './Lobby';
import { PlayerList, PlayerStrip, PresenceToasts } from './PlayerList';
import { RaceRunner } from './RaceRunner';
import { Results } from './Results';
import { TournamentBar, TournamentFinal, TournamentIntro } from './Tournament';
import { inviteLink } from './session';

interface Props {
  room: RoomController;
  code: string;
  transportLabel: string;
  onLeave: () => void;
}

export function Room({ room, code, transportLabel, onLeave }: Props) {
  const [snap, setSnap] = useState<RoomSnapshot>(room.snapshot());
  const [copied, setCopied] = useState(false);
  useEffect(() => room.subscribe(setSnap), [room]);

  const { state, isHost } = snap;
  const phase = state?.phase;
  // A new screen (game, results, lobby) starts at the top, not where the lobby was scrolled to.
  useEffect(() => {
    if (phase) window.scrollTo({ top: 0 });
  }, [phase, state?.round?.id]);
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

  return (
    <div class="room">
      <header class="topbar">
        <button class="logo" type="button" onClick={leave} title="Odadan çık">
          Mini<span>Oyun</span>Bar
        </button>
        <div class="room-code">
          <span class="room-code-label">Oda</span> <b>{code}</b>
          <button class="btn small" type="button" onClick={copy}>
            {copied ? 'Kopyalandı ✓' : '🔗 Davet et'}
          </button>
        </div>
        <div class="topbar-right">
          <span class="conn" title={transportLabel}>
            <span class="conn-label">{transportLabel}</span>
          </span>
          {isHost && state?.phase === 'playing' && !state.tournament && (
            <button class="btn small ghost" type="button" onClick={() => room.backToLobby()}>
              Turu bitir
            </button>
          )}
          {isHost && state?.phase === 'playing' && state.tournament && (
            <button class="btn small ghost" type="button" onClick={() => room.skipTournamentGame()} title="Bu oyun puansız biter">
              Oyunu geç
            </button>
          )}
          {isHost && state?.tournament && state.phase !== 'final' && (
            <button class="btn small ghost" type="button" onClick={() => room.endTournament()}>
              Turnuvayı bitir
            </button>
          )}
          <button class="btn small ghost" type="button" onClick={leave}>
            Çık
          </button>
        </div>
      </header>

      {!state ? (
        <div class="card loading">Odaya bağlanılıyor…</div>
      ) : (
        <div class="room-body">
          <PlayerStrip state={state} selfId={snap.selfId} />
          <PresenceToasts state={state} selfId={snap.selfId} />
          <main class="stage">
            {state.phase === 'lobby' && <Lobby room={room} state={state} isHost={isHost} />}
            {state.phase === 'intro' && state.tournament && (
              <TournamentIntro room={room} state={state} isHost={isHost} />
            )}
            {state.phase === 'final' && state.tournament && (
              <TournamentFinal room={room} state={state} isHost={isHost} />
            )}
            {state.tournament && round?.tournamentGame !== undefined && state.phase !== 'final' && (
              <TournamentBar t={state.tournament} />
            )}
            {(state.phase === 'playing' || state.phase === 'results') && round && game && (
              <>
                <div class="game-title">
                  <span>{game.icon}</span> {game.name}
                  {game.levels && (
                    <span class="level-tag">
                      {'★'.repeat(levelFor(game, round.level) + 1)} {LEVEL_NAMES[levelFor(game, round.level)]}
                    </span>
                  )}
                  <small>Tur {round.id}</small>
                  <HowToButton key={game.id} game={game} autoOpen={game.kind === 'versus' && state.phase === 'playing'} />
                </div>
                {game.kind === 'versus' ? (
                  <game.View
                    state={round.game}
                    me={snap.selfId}
                    players={state.players}
                    participants={round.participants}
                    live={state.phase === 'playing'}
                    now={() => room.hostNow()}
                    secret={snap.secret}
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
            <PlayerList state={state} selfId={snap.selfId} />
            <ChatPanel room={room} state={state} chat={snap.chat} selfId={snap.selfId} />
          </div>
        </div>
      )}
    </div>
  );
}
