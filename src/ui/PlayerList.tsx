import type { RoomState } from '../core/roomState';
import { colorOf } from './colors';

export function PlayerList({ state, selfId }: { state: RoomState; selfId: string }) {
  const t = state.tournament;
  const scoreOf = (id: string) => (t ? t.points[id] ?? 0 : state.scores[id] ?? 0);
  const players = state.players.slice().sort((a, b) => scoreOf(b.id) - scoreOf(a.id) || a.joinedAt - b.joinedAt);
  const visible = players.filter((p) => p.connected || scoreOf(p.id) > 0);
  return (
    <aside class="card players">
      <h3>{t ? '🏆 Turnuva puanı' : 'Skor tablosu'}</h3>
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
            <b>{scoreOf(p.id)}</b>
          </li>
        ))}
      </ol>
      <p class="hint">
        {t ? 'Her oyunda 1. olan 10, sonuncu 1 puan alır.' : 'Her turda geçtiğin her oyuncu için 1 puan.'}
      </p>
    </aside>
  );
}
