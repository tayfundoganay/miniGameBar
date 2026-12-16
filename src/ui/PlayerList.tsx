import type { RoomState } from '../core/roomState';
import { colorOf } from './colors';

export function PlayerList({ state, selfId }: { state: RoomState; selfId: string }) {
  const players = state.players
    .slice()
    .sort((a, b) => (state.scores[b.id] ?? 0) - (state.scores[a.id] ?? 0) || a.joinedAt - b.joinedAt);
  const visible = players.filter((p) => p.connected || (state.scores[p.id] ?? 0) > 0);
  return (
    <aside class="card players">
      <h3>Skor tablosu</h3>
      <ol>
        {visible.map((p) => (
          <li key={p.id} class={p.connected ? '' : 'away'}>
            <span class="dot" style={{ background: colorOf(p.color) }} />
            <span class="pname">
              {p.name}
              {p.id === selfId && <em> (sen)</em>}
              {p.id === state.hostId && <span title="Oda sahibi"> 👑</span>}
              {!p.connected && <small> ayrıldı</small>}
            </span>
            <b>{state.scores[p.id] ?? 0}</b>
          </li>
        ))}
      </ol>
      <p class="hint">Her turda geçtiğin her oyuncu için 1 puan.</p>
    </aside>
  );
}
