import { useEffect, useRef, useState } from 'preact/hooks';
import { TEAMS } from '../../core/teams';
import type { PlayerId, VersusViewProps } from '../../core/types';
import { TeamScore } from '../../ui/TeamBits';
import { FLY_MS, H, HP, W, alive, fly, groundAt, hpPct, teamHp, type TopAction, type TopState } from './logic';
import './style.css';

const sy = (y: number) => H - y;

function groundPath(ground: number[]): string {
  return `M0,${H} ` + ground.map((h, x) => `L${x},${sy(h).toFixed(1)}`).join(' ') + ` L${W},${H} Z`;
}

export function TopView({ state, me, players, send, live, now }: VersusViewProps<TopState, TopAction>) {
  const [, setT] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setT((x) => x + 1), 250);
    return () => clearInterval(t);
  }, []);
  const [angle, setAngle] = useState(45);
  const [power, setPower] = useState(60);
  // Flight animation: progress 0-1 of the latest shot, played once per shot.
  const [prog, setProg] = useState(1);
  const shown = useRef(0);
  useEffect(() => {
    const shot = state.last;
    if (!shot || shot.id === shown.current) return;
    shown.current = shot.id;
    const dur = Math.min(FLY_MS - 400, 300 + shot.path.length * 18);
    const start = performance.now();
    let raf = 0;
    const loop = () => {
      const p = Math.min(1, (performance.now() - start) / dur);
      setProg(p);
      if (p < 1) raf = requestAnimationFrame(loop);
    };
    setProg(0);
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [state.last?.id]);

  const name = (id: PlayerId | null) => (id === me ? 'Sen' : (players.find((p) => p.id === id)?.name ?? '?'));
  const myTurn = live && state.phase === 'aim' && state.turn === me && alive(state, me);
  const remaining = state.phaseEnd && state.phase === 'aim' ? Math.max(0, Math.ceil((state.phaseEnd - now()) / 1000)) : null;
  const shot = state.last;
  const flying = shot && prog < 1;
  const preview = myTurn ? fly(state, me, angle, power, state.wind, 26).path : [];
  const shotPts = shot ? shot.path.slice(0, Math.max(1, Math.ceil(shot.path.length * prog))) : [];
  const head = shotPts[shotPts.length - 1];
  // Until the shell lands, show the field and health as they were before the shot.
  const ground = flying && shot ? shot.before : state.ground;
  const hpOf = (p: PlayerId) => state.cannons[p].hp + (flying && shot ? (shot.damage[p] ?? 0) : 0);
  const teamHpShown = (t: number) => (flying && shot ? teamHp(state, t) + state.teams[t].reduce((n, p) => n + (shot.damage[p] ?? 0), 0) : teamHp(state, t));
  const round = Math.min(state.maxTurns, state.turns + 1);
  const windText = state.wind === 0 ? 'Rüzgâr yok' : `Rüzgâr ${state.wind > 0 ? '→' : '←'} ${Math.abs(state.wind)}`;

  const onKey = (e: KeyboardEvent) => {
    if (!myTurn) return;
    if (e.key === 'ArrowLeft') setAngle((a) => Math.min(85, a + 1));
    else if (e.key === 'ArrowRight') setAngle((a) => Math.max(5, a - 1));
    else if (e.key === 'ArrowUp') setPower((p) => Math.min(100, p + 1));
    else if (e.key === 'ArrowDown') setPower((p) => Math.max(10, p - 1));
    else if (e.key === ' ' || e.key === 'Enter') send({ t: 'fire', angle, power });
    else return;
    e.preventDefault();
  };
  useEffect(() => {
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  return (
    <div class="topsavas">
      <div class="tp-head">
        <TeamScore teams={state.teams} score={[0, 1].map((t) => Math.ceil(hpPct(teamHpShown(t), state.teams[t].length))) as [number, number]} me={me} label="% can" />
        <span class="tp-info">
          Atış {round}/{state.maxTurns} · <b class="tp-wind">{windText}</b>
          {remaining !== null && <b class={remaining <= 5 ? 'low' : ''}> · ⏱ {remaining}</b>}
        </span>
      </div>
      <p class={`status ${myTurn ? 'mine' : ''}`} aria-live="polite">
        {state.phase === 'over'
          ? 'Savaş bitti!'
          : flying
            ? `${name(shot!.by)} ateş etti!`
            : myTurn
              ? 'Sıra sende: açıyı ve gücü ayarla, ateş!'
              : state.turn
                ? `${name(state.turn)} nişan alıyor…`
                : ''}
      </p>

      <svg data-fit class="tp-field" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid meet" role="img" aria-label="Savaş alanı">
        <defs>
          <linearGradient id="tp-sky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stop-color="#1b1640" />
            <stop offset="1" stop-color="#3a2f6b" />
          </linearGradient>
          <linearGradient id="tp-dirt" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stop-color="#5fbf6a" />
            <stop offset="0.08" stop-color="#3e8a4a" />
            <stop offset="0.12" stop-color="#6b4b2e" />
            <stop offset="1" stop-color="#3b2716" />
          </linearGradient>
        </defs>
        <rect x="0" y="0" width={W} height={H} fill="url(#tp-sky)" />
        <path d={groundPath(ground)} fill="url(#tp-dirt)" />
        {preview.length > 1 && (
          <polyline class="tp-preview" points={preview.map(([x, y]) => `${x},${sy(y)}`).join(' ')} />
        )}
        {Object.entries(state.cannons).map(([p, c]) => {
          const hp = hpOf(p);
          if (hp <= 0 || state.gone.includes(p)) {
            const gy = sy(groundAt(ground, c.x));
            return (
              <text key={p} x={c.x} y={gy - 1} class="tp-wreck" text-anchor="middle">
                💥
              </text>
            );
          }
          const gy = sy(groundAt(ground, c.x));
          const dir = c.team === 0 ? 1 : -1;
          const a = ((p === me && myTurn ? angle : shot?.by === p ? shot.angle : 45) * Math.PI) / 180;
          const color = TEAMS[c.team].color;
          return (
            <g key={p} class={`tp-cannon ${state.turn === p ? 'turn' : ''} ${p === me ? 'me' : ''}`}>
              <line x1={c.x} y1={gy - 2.5} x2={c.x + dir * Math.cos(a) * 5} y2={gy - 2.5 - Math.sin(a) * 5} stroke={color} stroke-width="1.6" stroke-linecap="round" />
              <ellipse cx={c.x} cy={gy - 1.4} rx="3" ry="2" fill={color} stroke="#0008" stroke-width="0.4" />
              <rect x={c.x - 4} y={gy - 9} width="8" height="1.2" rx="0.6" fill="#0007" />
              <rect x={c.x - 4} y={gy - 9} width={(8 * hp) / HP} height="1.2" rx="0.6" fill={hp > 50 ? '#3ddc97' : hp > 25 ? '#ffc93c' : '#ff5d73'} />
              <text x={c.x} y={gy - 10.5} text-anchor="middle" class="tp-name">
                {name(p)}
              </text>
              {shot && !flying && shot.damage[p] && (
                <text x={c.x} y={gy - 15} text-anchor="middle" class="tp-dmg">
                  -{shot.damage[p]}
                </text>
              )}
            </g>
          );
        })}
        {flying && head && (
          <>
            <polyline class="tp-trail" points={shotPts.map(([x, y]) => `${x},${sy(y)}`).join(' ')} />
            <circle cx={head[0]} cy={sy(head[1])} r="1.3" fill="#fff" />
          </>
        )}
        {shot && !flying && shot.hit && state.phase === 'fly' && <circle class="tp-boom" cx={shot.hit[0]} cy={sy(shot.hit[1])} r="10" />}
      </svg>

      {myTurn && (
        <div class="tp-controls">
          <label>
            <span>
              Açı <b>{angle}°</b>
            </span>
            <input type="range" min={5} max={85} value={angle} onInput={(e) => setAngle(Number((e.target as HTMLInputElement).value))} />
          </label>
          <label>
            <span>
              Güç <b>{power}</b>
            </span>
            <input type="range" min={10} max={100} value={power} onInput={(e) => setPower(Number((e.target as HTMLInputElement).value))} />
          </label>
          <button type="button" class="btn primary tp-fire" onClick={() => send({ t: 'fire', angle, power })}>
            💥 Ateş!
          </button>
          <small class="muted">Bilgisayarda: ← → açı, ↑ ↓ güç, boşluk ateş. Kesikli çizgi yolun başını gösterir; rüzgârı hesaba kat.</small>
        </div>
      )}
    </div>
  );
}
