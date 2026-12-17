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
import { TournamentBar, TournamentFinal } from './Tournament';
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
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(inviteLink(code));
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      prompt('Davet linki:', inviteLink(code));
    }
  };

  const round = state?.round ?? null;
  const game = findGame(round?.gameId);

  return (
    <div class="room">
      <header class="topbar">
        <button class="logo" type="button" onClick={onLeave} title="Odadan çık">
          Mini<span>Oyun</span>Bar
        </button>
        <div class="room-code">
          Oda <b>{code}</b>
          <button class="btn small" type="button" onClick={copy}>
            {copied ? 'Kopyalandı ✓' : 'Davet linki'}
          </button>
        </div>
        <div class="topbar-right">
          <span class="conn">{transportLabel}</span>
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
          <button class="btn small ghost" type="button" onClick={onLeave}>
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
