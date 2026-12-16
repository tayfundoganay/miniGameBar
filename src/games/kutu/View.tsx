import { useState } from 'preact/hooks';
import type { VersusViewProps } from '../../core/types';
import { colorOf } from '../../ui/colors';
import { counts, edgeIndex, isOver, type KutuAction, type KutuState } from './logic';

const S = 64; // distance between dots
const M = 14; // margin

export function KutuView({ state, me, players, send, live }: VersusViewProps<KutuState, KutuAction>) {
  const [hover, setHover] = useState<string | null>(null);
  const over = isOver(state);
  const mySeat = state.seats.indexOf(me);
  const myTurn = live && !over && mySeat === state.turn;
  const player = (seat: number) => players.find((p) => p.id === state.seats[seat]);
  const color = (seat: number) => colorOf(player(seat)?.color);
  const n = counts(state);

  let status: string;
  if (over) status = 'Tüm kutular kapandı';
  else if (myTurn) status = state.lastBoxes.length && state.last ? 'Kutu kapattın, tekrar oyna!' : 'Sıra sende: bir çizgi çiz';
  else if (mySeat < 0) status = `Sıra: ${player(state.turn)?.name ?? '?'} (izliyorsun)`;
  else status = `${player(state.turn)?.name ?? '?'} oynuyor…`;

  const edges: { a: KutuAction; x1: number; y1: number; x2: number; y2: number }[] = [];
  for (let r = 0; r <= state.h; r++)
    for (let c = 0; c < state.w; c++)
      edges.push({ a: { kind: 'h', r, c }, x1: c * S, y1: r * S, x2: (c + 1) * S, y2: r * S });
  for (let r = 0; r < state.h; r++)
    for (let c = 0; c <= state.w; c++)
      edges.push({ a: { kind: 'v', r, c }, x1: c * S, y1: r * S, x2: c * S, y2: (r + 1) * S });

  const width = state.w * S + 2 * M;
  const height = state.h * S + 2 * M;
  const isLast = (a: KutuAction) => state.last?.kind === a.kind && state.last.r === a.r && state.last.c === a.c;

  return (
    <div class="kutu">
      <div class="dortle-seats">
        {state.seats.map((id, seat) => (
          <div key={id} class={`seat ${!over && state.turn === seat ? 'active' : ''}`}>
            <span class="disc mini" style={{ background: color(seat) }} />
            {player(seat)?.name ?? '?'}
            {id === me && <em> (sen)</em>}
            <b class="kutu-count">{n[seat]}</b>
          </div>
        ))}
      </div>
      <p class={`status ${myTurn ? 'mine' : ''}`} aria-live="polite">
        {status}
      </p>
      <svg
        class={`kutu-board ${myTurn ? 'interactive' : ''}`}
        viewBox={`${-M} ${-M} ${width} ${height}`}
        style={{ maxWidth: `${width * 1.25}px` }}
        onMouseLeave={() => setHover(null)}
      >
        {state.boxes.map((owner, i) => {
          if (owner < 0) return null;
          const r = Math.floor(i / state.w);
          const c = i % state.w;
          const fresh = state.lastBoxes.includes(i);
          return (
            <g key={`b${i}`} class={fresh ? 'kutu-fresh' : ''}>
              <rect x={c * S + 4} y={r * S + 4} width={S - 8} height={S - 8} rx={8} fill={color(owner)} opacity={0.5} />
              <text x={c * S + S / 2} y={r * S + S / 2 + 7} text-anchor="middle" class="kutu-initial">
                {(player(owner)?.name ?? '?').slice(0, 1).toLocaleUpperCase('tr-TR')}
              </text>
            </g>
          );
        })}
        {edges.map(({ a, x1, y1, x2, y2 }) => {
          const key = `${a.kind}${a.r}-${a.c}`;
          const owner = (a.kind === 'h' ? state.hEdges : state.vEdges)[edgeIndex(state, a)];
          const free = owner < 0;
          const hovered = free && myTurn && hover === key;
          return (
            <g key={key}>
              <line
                x1={x1}
                y1={y1}
                x2={x2}
                y2={y2}
                class={`kutu-edge ${free ? 'free' : 'drawn'} ${isLast(a) ? 'last' : ''}`}
                stroke={free ? (hovered ? color(mySeat) : undefined) : color(owner)}
              />
              {free && myTurn && (
                <line
                  x1={x1}
                  y1={y1}
                  x2={x2}
                  y2={y2}
                  class="kutu-hit"
                  onMouseEnter={() => setHover(key)}
                  onClick={() => send(a)}
                >
                  <title>Çizgi çiz</title>
                </line>
              )}
            </g>
          );
        })}
        {Array.from({ length: (state.h + 1) * (state.w + 1) }, (_, i) => (
          <circle
            key={`d${i}`}
            cx={(i % (state.w + 1)) * S}
            cy={Math.floor(i / (state.w + 1)) * S}
            r={5}
            class="kutu-dot"
          />
        ))}
      </svg>
    </div>
  );
}
