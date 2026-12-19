import { useEffect, useRef, useState } from 'preact/hooks';
import { TEAMS, teamOf } from '../../core/teams';
import type { PlayerId, VersusViewProps } from '../../core/types';
import { TeamRoster, TeamScore } from '../../ui/TeamBits';
import { Figure, strokePath } from '../gozkarari/Figure';
import { H, NAMES, PROMPTS, W, answer, isDraw, type Pt } from '../gozkarari/logic';
import { BONUS, currentTask, mvp, opensAt, taskList, type GozSavasAction, type GozSavasState } from './logic';
import '../gozkarari/style.css';
import './style.css';

export function GozSavasiView({ state, me, players, send, live, now }: VersusViewProps<GozSavasState, GozSavasAction>) {
  const [, setT] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setT((x) => x + 1), 150);
    return () => clearInterval(id);
  }, []);
  const [mine, setMine] = useState<{ i: number; tap?: Pt; stroke?: Pt[] } | null>(null);
  const [stroke, setStroke] = useState<Pt[] | null>(null);
  const svg = useRef<SVGSVGElement>(null);

  const t = now();
  const s = state;
  const task = currentTask(s);
  const myTeam = teamOf(s.teams, me);
  const playing = live && myTeam >= 0 && !s.gone.includes(me) && s.phase === 'aim';
  const sent = s.answered.includes(me) || mine?.i === s.index;
  const flashOn = s.phase === 'aim' && task.kind === 'flash' && t >= s.phaseStart && t < opensAt(s);
  const countdown = s.phase === 'aim' && s.phaseStart > t ? Math.ceil((s.phaseStart - t) / 1000) : 0;
  const remaining = s.phaseEnd ? Math.max(0, Math.ceil((s.phaseEnd - t) / 1000)) : null;
  const can = playing && !sent && !countdown && t >= opensAt(s);
  const name = (id: PlayerId) => (id === me ? 'Sen' : (players.find((p) => p.id === id)?.name ?? '?'));
  const color = (id: PlayerId) => TEAMS[teamOf(s.teams, id)]?.color ?? '#888';
  const reveal = s.phase === 'reveal' ? s.last : null;
  const shownTask = reveal ? taskList(s)[reveal.index] : task;

  const toBoard = (e: PointerEvent): Pt => {
    const r = svg.current!.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * W, y: ((e.clientY - r.top) / r.height) * H };
  };
  const onDown = (e: PointerEvent) => {
    e.preventDefault();
    if (!can || !svg.current) return;
    const p = toBoard(e);
    if (isDraw(task.kind)) {
      (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
      setStroke([p]);
      return;
    }
    setMine({ i: s.index, tap: p });
    send({ t: 'tap', i: s.index, p });
  };
  const onMove = (e: PointerEvent) => {
    if (!stroke || !can) return;
    const p = toBoard(e);
    const last = stroke[stroke.length - 1];
    if (Math.hypot(p.x - last.x, p.y - last.y) > 0.6) setStroke([...stroke, p]);
  };
  const onUp = () => {
    if (!stroke) return;
    const done = stroke;
    setStroke(null);
    if (!can) return;
    setMine({ i: s.index, stroke: done });
    send({ t: 'draw', i: s.index, s: done.slice(-600) });
  };

  const right = reveal && answer(shownTask);
  const myLocal = mine?.i === s.index && s.phase === 'aim' ? mine : null;
  const count = (k: number) => s.teams[k].filter((p) => !s.gone.includes(p));
  const m = s.phase === 'over' ? mvp(s) : null;

  return (
    <div class="gozkarari gozsavasi">
      <div class="gs-top">
        <TeamScore teams={s.teams} score={s.score} me={me} label="puan" />
        <span class="gk-info">
          <span>
            Görev <b>{Math.min(s.index + 1, s.count)}</b>/{s.count}
          </span>
          {s.phase === 'aim' && <span class={`gs-timer ${remaining !== null && remaining <= 5 ? 'low' : ''}`}>⏱ {remaining ?? '…'}</span>}
        </span>
      </div>
      <p class="gk-prompt">
        {s.phase === 'over'
          ? 'Bitti!'
          : reveal
            ? `Açılış: ${NAMES[shownTask.kind]}`
            : countdown
              ? `Hazırlan… ${countdown}`
              : flashOn
                ? 'İyi bak…'
                : PROMPTS[task.kind]}
      </p>

      {s.phase !== 'over' && (
        <svg
          ref={svg}
          class={`gk-board ${playing && isDraw(task.kind) ? 'draw' : ''}`}
          viewBox={`0 0 ${W} ${H}`}
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={onUp}
        >
          {!countdown && <Figure t={shownTask} flashOn={flashOn} />}
          {reveal && shownTask.kind === 'straight' && (
            <line x1={shownTask.a.x} y1={shownTask.a.y} x2={shownTask.b.x} y2={shownTask.b.y} class="gk-ideal" />
          )}
          {reveal &&
            Object.entries(reveal.picks).map(([id, p]) =>
              p.stroke ? (
                <path key={id} d={strokePath(p.stroke)} fill="none" class="gs-stroke" style={{ stroke: color(id) }} />
              ) : p.tap ? (
                <circle key={id} cx={p.tap.x} cy={p.tap.y} r={id === me ? 1.2 : 0.9} class="gs-tap" style={{ fill: color(id) }} />
              ) : null,
            )}
          {reveal?.marks.map((mk, k) =>
            mk ? (
              <g key={k} class="gs-mark" style={{ '--tc': TEAMS[k].color } as any}>
                <circle cx={mk.x} cy={mk.y} r={2.6} />
                <text x={mk.x} y={mk.y + 1.2} text-anchor="middle">
                  {k === 0 ? 'K' : 'M'}
                </text>
              </g>
            ) : null,
          )}
          {right && <circle cx={right.x} cy={right.y} r={1.4} class="gk-right" />}
          {stroke && <path d={strokePath(stroke)} class="gk-stroke" fill="none" />}
          {myLocal?.stroke && <path d={strokePath(myLocal.stroke)} class="gk-stroke" fill="none" />}
          {myLocal?.tap && <circle cx={myLocal.tap.x} cy={myLocal.tap.y} r={1.2} class="gk-tap" />}
        </svg>
      )}

      {s.phase === 'aim' && (
        <p class="gs-status">
          {[0, 1].map((k) => (
            <span key={k} style={{ color: TEAMS[k].color }}>
              {TEAMS[k].icon} {count(k).filter((p) => s.answered.includes(p)).length}/{count(k).length} hazır
            </span>
          ))}
          {sent && playing && <span>✅ Cevabın gizlice gitti, açılışı bekle.</span>}
          {myTeam < 0 && <span>İzliyorsun.</span>}
        </p>
      )}

      {reveal && (
        <div class="gs-reveal">
          {[0, 1].map((k) => (
            <span key={k} class="gs-gain" style={{ '--tc': TEAMS[k].color } as any}>
              {TEAMS[k].icon} {isDraw(shownTask.kind) ? 'ortalama' : 'takım işareti'} <b>+{reveal.teamPts[k]}</b>
              {reveal.gained[k] > reveal.teamPts[k] && <em> 🎯 +{BONUS}</em>}
            </span>
          ))}
          {reveal.best.length > 0 && (
            <span class="gs-best">
              🎯 Keskin göz: {reveal.best.map(name).join(', ')} ({reveal.picks[reveal.best[0]]?.pts})
            </span>
          )}
        </div>
      )}

      <div class="gk-history">
        {taskList(s).map((x, i) => {
          const h = s.history[i];
          return (
            <span key={i} class={`gk-chip gs-chip ${h ? (h[0] > h[1] ? 'red' : h[1] > h[0] ? 'blue' : 'tie') : ''}`} title={NAMES[x.kind]}>
              {h ? `${h[0]}-${h[1]}` : '·'}
            </span>
          );
        })}
      </div>

      {s.phase === 'over' && m && (
        <p class="gk-sum">
          🏅 MVP: <b style={{ color: color(m) }}>{name(m)}</b> · {s.bonus[m] ?? 0} keskin göz, {s.total[m] ?? 0} kişisel puan
        </p>
      )}
      <TeamRoster teams={s.teams} players={players} me={me} gone={s.gone} />
      {s.phase !== 'over' && (
        <p class="hint">Takımın dokunduğu yerlerin ortası takım işareti olur. Turun en isabetlisi takımına +{BONUS} kazandırır.</p>
      )}
    </div>
  );
}
