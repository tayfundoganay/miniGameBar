import type { JSX } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { secondsLeft } from '../../core/ranking';
import type { PlayerId, VersusViewProps } from '../../core/types';
import { colorOf } from '../../ui/colors';
import { DIRS, exitOf, other, shortest, type LabAction, type LabState, type Wall } from './logic';
import { press } from '../arena/kit';
import './style.css';

/** Draws a maze grid: cells, known walls and (optionally) clickable wall slots. */
function Grid({
  n,
  walls,
  dim,
  pos,
  trail,
  color,
  onWall,
}: {
  n: number;
  walls: Wall[];
  dim?: Wall[];
  pos?: number;
  trail?: number[];
  color?: string;
  onWall?: (w: Wall) => void;
}) {
  const set = new Set(walls);
  const faint = new Set(dim ?? []);
  const seen = new Set(trail ?? []);
  const cell = 100 / n;
  const slots: JSX.Element[] = [];
  for (let i = 0; i < n * n; i++) {
    const r = Math.floor(i / n);
    const c = i % n;
    for (const d of [0, 1]) {
      if (d === 0 && c === n - 1) continue;
      if (d === 1 && r === n - 1) continue;
      const w = i * 2 + d;
      const on = set.has(w);
      const x1 = d === 0 ? (c + 1) * cell : c * cell;
      const y1 = d === 0 ? r * cell : (r + 1) * cell;
      const x2 = d === 0 ? (c + 1) * cell : (c + 1) * cell;
      const y2 = d === 0 ? (r + 1) * cell : (r + 1) * cell;
      slots.push(
        <g key={w} class={`lb-slot ${on ? 'on' : faint.has(w) ? 'faint' : ''} ${onWall ? 'edit' : ''}`} onClick={onWall ? () => onWall(w) : undefined}>
          <line x1={x1} y1={y1} x2={x2} y2={y2} class="hit" />
          <line x1={x1} y1={y1} x2={x2} y2={y2} class="wall" />
        </g>,
      );
    }
  }
  return (
    <svg data-fit class="lb-grid" viewBox="-1 -1 102 102">
      <rect x={0} y={0} width={100} height={100} class="lb-floor" />
      {Array.from({ length: n * n }, (_, i) =>
        seen.has(i) ? <rect key={i} x={(i % n) * cell} y={Math.floor(i / n) * cell} width={cell} height={cell} class="lb-seen" style={{ fill: color }} /> : null,
      )}
      <text x={cell / 2} y={cell / 2 + 2} class="lb-mark">
        🚪
      </text>
      <text x={100 - cell / 2} y={100 - cell / 2 + 2} class="lb-mark">
        🏁
      </text>
      {slots}
      <rect x={0} y={0} width={100} height={100} class="lb-edge" />
      {pos !== undefined && <circle cx={(pos % n) * cell + cell / 2} cy={Math.floor(pos / n) * cell + cell / 2} r={cell * 0.3} class="lb-me" style={{ fill: color }} />}
    </svg>
  );
}

export function LabirentView({ state, me, players, send, live, now, secret }: VersusViewProps<LabState, LabAction>) {
  const [, setT] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setT((x) => x + 1), 250);
    return () => clearInterval(t);
  }, []);
  const name = (id: PlayerId) => (id === me ? 'Sen' : (players.find((p) => p.id === id)?.name ?? '?'));
  const color = (id: PlayerId) => colorOf(players.find((p) => p.id === id)?.color);
  const seated = state.seats.includes(me);
  const myWalls = (secret as { walls?: Wall[] } | null)?.walls ?? [];
  const left = secondsLeft(state.phaseEnd, now());
  const rival = seated ? other(state, me) : state.seats[1];
  const runnerId = seated ? me : state.seats[0];
  const mine = state.runners[runnerId];
  const canMove = live && seated && state.phase === 'run' && mine.pos !== exitOf(state.n) && mine.steps < state.maxSteps;
  const short = shortest(state.n, myWalls);

  const moveRef = useRef((_d: number) => {});
  moveRef.current = (d: number) => canMove && send({ t: 'move', d });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const d = DIRS.findIndex((x) => x.key === e.key);
      if (d < 0) return;
      e.preventDefault();
      moveRef.current(d);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const timer = <div class={`kv-timer ${left !== null && left <= 10 && state.phase !== 'over' ? 'low' : ''}`}>{state.phase === 'over' ? '🏁' : (left ?? '…')}</div>;

  if (state.phase === 'build') {
    const ready = state.ready.includes(me);
    return (
      <div class="lb">
        <div class="tz-top">
          <p class="status mine">🧱 Rakibin için gizli bir labirent kur</p>
          {timer}
        </div>
        {seated ? (
          <div class="lb-build">
            <Grid n={state.n} walls={myWalls} onWall={live && !ready ? (w) => send({ t: 'wall', w }) : undefined} color={color(me)} />
            <div class="lb-side">
              <p>
                Duvar: <b>{myWalls.length}</b>/{state.maxWalls}
              </p>
              <p class="muted">Rakibin en kısa yoldan {short} adımda çıkar.</p>
              <button type="button" class="btn primary" disabled={!live || ready} onClick={() => send({ t: 'ready' })}>
                {ready ? '✅ Hazırsın' : 'Labirentim hazır'}
              </button>
              <p class="hint">Çizgilere dokunarak duvar koy ya da kaldır. Çıkışa giden bir yol hep açık kalmalı. Rakibin duvarları göremeyecek, çarptıkça öğrenecek.</p>
              <p class="muted">
                {name(rival)}: {state.counts[rival] ?? 0} duvar {state.ready.includes(rival) ? '✅' : '…'}
              </p>
            </div>
          </div>
        ) : (
          <p class="hint">İzliyorsun: iki oyuncu birbirine labirent kuruyor.</p>
        )}
      </div>
    );
  }

  const theirs = state.runners[rival];
  const over = state.phase === 'over';
  return (
    <div class="lb">
      <div class="tz-top">
        <p class={`status ${canMove ? 'mine' : ''}`}>
          {over ? '🏁 Labirentler açıldı' : mine.pos === exitOf(state.n) ? '🏁 Çıktın! Rakibini bekle.' : 'Ok tuşları ya da düğmelerle ilerle, duvarlar çarpınca görünür'}
        </p>
        {timer}
      </div>
      <div class="lb-run">
        <div class="lb-panel">
          <h4>
            <span class="dot" style={{ background: color(runnerId) }} /> {name(runnerId)} → {name(rival)} labirenti
          </h4>
          <Grid n={state.n} walls={over && state.shown ? state.shown[rival] ?? [] : mine.found} dim={over ? mine.found : undefined} pos={mine.pos} trail={mine.trail} color={color(runnerId)} />
          <p>
            Adım <b>{mine.steps}</b> · çarpma {mine.bumps}
          </p>
          {seated && !over && (
            <div data-fit-end class="lb-pad">
              {[0, 3, 1, 2].map((d) => (
                <button key={d} type="button" class={`btn lb-d${d}`} disabled={!canMove} {...press(() => send({ t: 'move', d }))}>
                  {['⬆', '➡', '⬇', '⬅'][d]}
                </button>
              ))}
            </div>
          )}
        </div>
        <div class="lb-panel small">
          <h4>
            <span class="dot" style={{ background: color(rival) }} /> {name(rival)} senin labirentinde
          </h4>
          <Grid n={state.n} walls={seated ? myWalls : (state.shown?.[runnerId] ?? [])} dim={theirs.found} pos={theirs.pos} trail={theirs.trail} color={color(rival)} />
          <p>
            Adım <b>{theirs.steps}</b> · çarpma {theirs.bumps}
          </p>
        </div>
      </div>
    </div>
  );
}
