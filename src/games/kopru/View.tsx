import { useState } from 'preact/hooks';
import type { VersusViewProps } from '../../core/types';
import { colorOf } from '../../ui/colors';
import { useAim } from '../aim';
import { canSwap, type KopruAction, type KopruState } from './logic';
import './style.css';

const R = 20; // hex radius
const W = Math.sqrt(3) * R; // hex width
const M = 26; // margin for the edge bands

function hexPoints(cx: number, cy: number, r: number): string {
  return Array.from({ length: 6 }, (_, k) => {
    const a = (Math.PI / 180) * (60 * k - 30);
    return `${(cx + r * Math.cos(a)).toFixed(1)},${(cy + r * Math.sin(a)).toFixed(1)}`;
  }).join(' ');
}

export function KopruView({ state, me, players, send, live }: VersusViewProps<KopruState, KopruAction>) {
  const [hover, setHover] = useState<number | null>(null);
  const { n } = state;
  const mySeat = state.seats.indexOf(me);
  const myTurn = live && state.winner === null && mySeat === state.turn;
  const player = (seat: number) => players.find((p) => p.id === state.seats[seat]);
  const nameOf = (seat: number) => player(seat)?.name ?? '?';
  const colorFor = (seat: number) => colorOf(player(seat)?.color);
  const onPath = new Set(state.path ?? []);
  const aim = useAim(myTurn, state.moves, (cell) => send({ cell }));
  const swapOk = myTurn && canSwap(state, mySeat);

  const pos = (i: number) => {
    const r = Math.floor(i / n);
    const c = i % n;
    return { x: M + W / 2 + c * W + (r * W) / 2, y: M + R + r * 1.5 * R };
  };
  const width = 2 * M + W * n + (W * (n - 1)) / 2;
  const height = 2 * M + R * 2 + (n - 1) * 1.5 * R;

  // Edge bands: seat 0 owns top and bottom, seat 1 owns left and right.
  const tl = pos(0);
  const tr = pos(n - 1);
  const bl = pos((n - 1) * n);
  const br = pos(n * n - 1);
  const off = R + 7;

  let status: string;
  if (state.winner !== null) status = state.seats[state.winner] === me ? 'Köprü tamam, kazandın! 🎉' : `${nameOf(state.winner)} köprüyü kurdu`;
  else if (swapOk) status = 'Sıra sende: bir taş koy ya da rakibin açılış taşını takasla al';
  else if (myTurn) status = mySeat === 0 ? 'Sıra sende: üst ve alt kenarı birleştir' : 'Sıra sende: sol ve sağ kenarı birleştir';
  else if (mySeat < 0) status = `Sıra: ${nameOf(state.turn)} (izliyorsun)`;
  else status = `${nameOf(state.turn)} düşünüyor…`;

  return (
    <div class="kopru">
      <div class="dortle-seats">
        {[0, 1].map((seat) => (
          <div key={seat} class={`seat ${state.winner === null && state.turn === seat ? 'active' : ''}`}>
            <span class="kp-swatch" style={{ background: colorFor(seat) }} />
            {nameOf(seat)}
            {state.seats[seat] === me && <em> (sen)</em>}
            <small class="kp-dir">{seat === 0 ? '↕ üst-alt' : '↔ sol-sağ'}</small>
          </div>
        ))}
      </div>
      <p class={`status ${myTurn ? 'mine' : ''}`} aria-live="polite">
        {status}
      </p>
      <svg data-fit class="kp-board" viewBox={`0 0 ${width.toFixed(0)} ${height.toFixed(0)}`} style={{ maxWidth: `${Math.round(width * 1.15)}px` }} onMouseLeave={() => setHover(null)}>
        <line class="kp-edge" x1={tl.x - W / 2} y1={tl.y - off} x2={tr.x + W / 2} y2={tr.y - off} stroke={colorFor(0)} />
        <line class="kp-edge" x1={bl.x - W / 2} y1={bl.y + off} x2={br.x + W / 2} y2={br.y + off} stroke={colorFor(0)} />
        <line class="kp-edge" x1={tl.x - W / 2 - 6} y1={tl.y - R / 2} x2={bl.x - W / 2 - 6} y2={bl.y + R / 2} stroke={colorFor(1)} />
        <line class="kp-edge" x1={tr.x + W / 2 + 6} y1={tr.y - R / 2} x2={br.x + W / 2 + 6} y2={br.y + R / 2} stroke={colorFor(1)} />
        {state.board.map((v, i) => {
          const { x, y } = pos(i);
          const empty = v < 0;
          const playable = myTurn && empty;
          return (
            <g
              key={i}
              class={`kp-cell ${playable ? 'playable' : ''} ${onPath.has(i) ? 'path' : ''}`}
              onMouseEnter={() => setHover(i)}
              onClick={() => playable && aim.tap(i)}
            >
              <polygon points={hexPoints(x, y, R - 1)} class="kp-hex" />
              {!empty && (
                <circle key={`${i}-${v}`} cx={x} cy={y} r={R * 0.68} fill={colorFor(v)} class={`kp-stone ${i === state.last ? 'last' : ''}`} />
              )}
              {aim.aimed === i && <circle cx={x} cy={y} r={R * 0.68} fill={colorFor(mySeat)} class="kp-aimed" pointer-events="none" />}
              {playable && hover === i && aim.aimed === null && <circle cx={x} cy={y} r={R * 0.6} fill={colorFor(mySeat)} opacity={0.4} pointer-events="none" />}
            </g>
          );
        })}
      </svg>
      {live && mySeat >= 0 && aim.button}
      {swapOk && (
        <button type="button" class="btn" onClick={() => send({ swap: true })}>
          🔄 Açılış taşını takasla al
        </button>
      )}
      {state.swapped && state.moves <= 3 && <p class="hint">{nameOf(1)} açılış taşını takasla aldı.</p>}
      <p class="hint">Taşlar altıgenin altı komşusuyla bağlanır. Beraberlik yoktur: tahta dolmadan biri mutlaka köprüyü kurar.</p>
    </div>
  );
}
