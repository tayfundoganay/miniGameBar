import { useEffect, useRef } from 'preact/hooks';
import type { RoomController } from '../core/room';
import type { Round, RoomState } from '../core/roomState';
import type { GameDefinition } from '../core/types';
import { colorOf } from './colors';

const MEDALS = ['🥇', '🥈', '🥉'];

export function Results({
  room,
  state,
  round,
  game,
  isHost,
}: {
  room: RoomController;
  state: RoomState;
  round: Round;
  game: GameDefinition;
  isHost: boolean;
}) {
  const result = round.result!;
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => ref.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), [round.id]);
  const nameOf = (id: string) => state.players.find((p) => p.id === id);
  const iWon = result.ranking[0]?.includes(room.selfId) && result.ranking.length > 1;
  let place = 0;
  return (
    <div class="card results" ref={ref}>
      <h2>{iWon ? 'Tebrikler, kazandın! 🎉' : result.ranking.length === 1 ? 'Berabere!' : 'Tur bitti'}</h2>
      {result.summary && <p class="summary">{result.summary}</p>}
      <ol class="ranking">
        {result.ranking.map((group) => {
          const p0 = place;
          place += group.length;
          return group.map((id) => {
            const p = nameOf(id);
            return (
              <li key={id} class={id === room.selfId ? 'me' : ''}>
                <span class="medal">{MEDALS[p0] ?? `${p0 + 1}.`}</span>
                <span class="dot" style={{ background: colorOf(p?.color) }} />
                <span class="pname">{p?.name ?? '?'}</span>
                {game.kind === 'race' && (
                  <span class="muted">
                    {round.race?.[id]?.score ?? 0} {game.scoreUnit}
                  </span>
                )}
                <b class="gain">+{round.points?.[id] ?? 0}</b>
              </li>
            );
          });
        })}
      </ol>
      {isHost ? (
        <div class="actions">
          <button class="btn primary" type="button" onClick={() => room.start()}>
            Tekrar oyna
          </button>
          <button class="btn" type="button" onClick={() => room.backToLobby()}>
            Başka oyun seç
          </button>
        </div>
      ) : (
        <p class="hint">Oda sahibi bir sonraki oyunu seçiyor…</p>
      )}
    </div>
  );
}
