import { useEffect, useRef, useState } from 'preact/hooks';
import type { PlayerId, VersusViewProps } from '../../core/types';
import { colorOf } from '../../ui/colors';
import '../arena/kit.css';
import { arrow, burst, capture, clampVec, disc, drawSparks, emojiFont, useCanvas, usePhoneFocus, worldPoint, type Spark } from '../saha/canvas';
import '../saha/saha.css';
import { H, W, type Course } from './courses';
import { BALL_R, FPS, HOLE_R, MAX_STROKES, MAX_V, currentCourse, finished, pathMs, simulate, type GolfAction, type GolfState, type Path } from './logic';
import './style.css';

/** Pulling back this far gives full power. */
const PULL = 55;

interface Roll {
  key: string;
  start: number;
  path: Path;
  done: boolean;
}

function drawCourse(ctx: CanvasRenderingContext2D, c: Course, t: number) {
  ctx.fillStyle = '#2f9e5b';
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#37ab65';
  for (let y = 0; y < H; y += 20) ctx.fillRect(0, y, W, 10);
  for (const [x, y, w, h] of c.sand ?? []) {
    ctx.fillStyle = '#e9cf8d';
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 3);
    ctx.fill();
    ctx.fillStyle = '#c9a95d';
    for (let i = 0; i < (w * h) / 40; i++) ctx.fillRect(x + 2 + ((i * 37) % (w - 4)), y + 2 + ((i * 23) % (h - 4)), 0.7, 0.7);
  }
  for (const [x, y, w, h] of c.water ?? []) {
    ctx.fillStyle = '#2b86d9';
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 2);
    ctx.fill();
    ctx.strokeStyle = '#ffffff55';
    ctx.lineWidth = 0.6;
    for (let i = 5; i < h - 2; i += 7) {
      const s = (Math.sin(t / 700 + i) * w) / 12;
      ctx.beginPath();
      ctx.moveTo(x + w * 0.3 + s, y + i);
      ctx.lineTo(x + w * 0.65 + s, y + i);
      ctx.stroke();
    }
  }
  for (const { r, d } of c.boost ?? []) {
    ctx.fillStyle = '#1f7d46';
    ctx.fillRect(...r);
    ctx.save();
    ctx.beginPath();
    ctx.rect(...r);
    ctx.clip();
    const shift = (t / 40) % 12;
    for (let x = r[0] - 12; x < r[0] + r[2] + 12; x += 12)
      for (let y = r[1] - 12; y < r[1] + r[3] + 12; y += 12) arrow(ctx, x + 6 + d[0] * (shift - 3), y + 6 + d[1] * (shift - 3), d[0] * 6, d[1] * 6, '#ffe27a', 1);
    ctx.restore();
  }
  // Hole and flag.
  disc(ctx, c.hole[0], c.hole[1], HOLE_R);
  ctx.fillStyle = '#10261a';
  ctx.fill();
  for (const [x, y, w, h] of c.walls ?? []) {
    ctx.fillStyle = '#0003';
    ctx.fillRect(x + 1, y + 1.5, w, h);
    ctx.fillStyle = '#8a5a3a';
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = '#b27a50';
    ctx.fillRect(x, y, w, Math.min(1.6, h));
  }
  for (const [x, y, r] of c.bumps ?? []) {
    disc(ctx, x, y, r);
    ctx.fillStyle = '#ff4fa3';
    ctx.fill();
    disc(ctx, x, y, r * 0.55);
    ctx.fillStyle = '#ffd0e6';
    ctx.fill();
  }
}

function drawFlag(ctx: CanvasRenderingContext2D, [x, y]: [number, number], t: number) {
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x, y - 14);
  ctx.stroke();
  ctx.fillStyle = '#ff5d73';
  ctx.beginPath();
  ctx.moveTo(x, y - 14);
  ctx.lineTo(x + 8, y - 11.5 + Math.sin(t / 250) * 0.6);
  ctx.lineTo(x, y - 9);
  ctx.fill();
}

export function GolfView({ state, me, players, send, live, now }: VersusViewProps<GolfState, GolfAction>) {
  const root = usePhoneFocus();
  const [, setT] = useState(0);
  const redraw = () => setT((x) => x + 1);
  useEffect(() => {
    const t = setInterval(redraw, 250);
    return () => clearInterval(t);
  }, []);
  const color = (id: PlayerId) => colorOf(players.find((p) => p.id === id)?.color);
  const name = (id: PlayerId) => (id === me ? 'Sen' : (players.find((p) => p.id === id)?.name ?? '?'));

  const course = currentCourse(state);
  const ball = state.balls[me];
  const seated = !!ball && !state.gone.includes(me);
  const rolls = useRef<Record<PlayerId, Roll>>({});
  const drag = useRef<{ from: [number, number]; v: [number, number] } | null>(null);
  const sparks = useRef<Spark[]>([]);

  // Start the roll of every new shot; my own already started when I let go.
  for (const p of state.players) {
    const b = state.balls[p];
    if (!b?.shots) continue;
    const key = `${state.hole}:${b.shots}`;
    const old = rolls.current[p];
    if (old?.key === key) continue;
    // My screen may be one shot ahead of the host for a moment.
    if (p === me && old && !old.done && old.key === `${state.hole}:${b.shots + 1}`) continue;
    const path = simulate(course, b.from, b.v);
    const late = now() > b.restAt + 300;
    rolls.current[p] = { key, start: performance.now(), path, done: late };
  }
  const myRoll = rolls.current[me];
  const pending = !!myRoll && ball && myRoll.key === `${state.hole}:${ball.shots + 1}`;
  const rolling = !!myRoll && myRoll.key.startsWith(`${state.hole}:`) && !myRoll.done;
  const canShoot = live && state.phase === 'play' && seated && !finished(ball) && !rolling && !pending;
  if (!canShoot) drag.current = null;

  // The host refused a shot (e.g. the bell rang first): put the ball back.
  useEffect(() => {
    if (!pending) return;
    const t = setTimeout(() => {
      delete rolls.current[me];
      redraw();
    }, pathMs(myRoll!.path) + 4_000);
    return () => clearTimeout(t);
  }, [pending, myRoll?.key]);

  const canvas = useCanvas(W, H, (ctx, t, dt) => {
    drawCourse(ctx, course, t);
    const order = state.players.filter((p) => !state.gone.includes(p) && p !== me);
    if (seated) order.push(me);
    let flagUp = true;
    for (const p of order) {
      const b = state.balls[p];
      const roll = rolls.current[p];
      let x = b.x;
      let y = b.y;
      let hidden = b.in;
      if (roll && roll.key.startsWith(`${state.hole}:`) && (!roll.done || (p === me && pending))) {
        const f = ((t - roll.start) / 1000) * FPS;
        const n = roll.path.frames.length - 1;
        const i = Math.max(0, Math.min(n, Math.floor(f)));
        const q = roll.path.frames[Math.min(n, i + 1)];
        const k = Math.max(0, Math.min(1, f - i));
        x = roll.path.frames[i][0] + (q[0] - roll.path.frames[i][0]) * k;
        y = roll.path.frames[i][1] + (q[1] - roll.path.frames[i][1]) * k;
        hidden = false;
        if (Math.hypot(x - course.hole[0], y - course.hole[1]) < 14) flagUp = false;
        if (f >= n && !roll.done) {
          if (roll.path.in) burst(sparks.current, x, y, color(p), 18, 55);
          if (roll.path.water) burst(sparks.current, x, y, '#dff3ff', 14, 45);
          roll.done = true;
          redraw();
        }
        if (roll.done && roll.path.in) hidden = true;
        if (roll.done && roll.path.water) [x, y] = roll.path.frames[0];
      }
      if (hidden) continue;
      const mine = p === me;
      ctx.globalAlpha = mine ? 1 : 0.65;
      disc(ctx, x + 0.5, y + 0.9, BALL_R);
      ctx.fillStyle = '#0005';
      ctx.fill();
      disc(ctx, x, y, BALL_R);
      ctx.fillStyle = color(p);
      ctx.fill();
      ctx.lineWidth = mine ? 0.9 : 0.4;
      ctx.strokeStyle = mine ? '#fff' : '#0008';
      ctx.stroke();
      // At the tee all balls lie on one spot: names would only pile up.
      if (!mine && b.shots > 0) {
        ctx.font = '600 3.6px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#fff';
        ctx.fillText(name(p).slice(0, 10), x, y - 3.6);
      }
      ctx.globalAlpha = 1;
      if (mine && canShoot) {
        const d = drag.current;
        const power = d ? Math.hypot(d.v[0], d.v[1]) / MAX_V : 0;
        if (d && power > 0.03) {
          const hue = 130 - power * 130;
          arrow(ctx, x, y, (d.v[0] / MAX_V) * 42, (d.v[1] / MAX_V) * 42, `hsl(${hue} 90% 60%)`, 1.8);
        } else {
          disc(ctx, x, y, BALL_R + 2 + Math.sin(t / 200) * 0.7);
          ctx.strokeStyle = '#fff';
          ctx.lineWidth = 0.6;
          ctx.stroke();
        }
      }
    }
    if (flagUp) drawFlag(ctx, course.hole, t);
    drawSparks(ctx, sparks.current, dt, 0.8);
    if (state.phase !== 'play') {
      ctx.fillStyle = '#0e1a14cc';
      ctx.fillRect(0, 0, W, H);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#fff';
      ctx.font = '800 7px system-ui, sans-serif';
      ctx.fillText(`${state.hole + 1}. delik bitti`, W / 2, 22);
      const ranked = state.players.filter((p) => !state.gone.includes(p)).sort((a, b) => (state.gained[b] ?? 0) - (state.gained[a] ?? 0));
      ranked.forEach((p, i) => {
        const y = 40 + i * 11;
        const n = state.cards[p][state.hole] ?? 0;
        ctx.textAlign = 'left';
        disc(ctx, 11, y, 2.4);
        ctx.fillStyle = color(p);
        ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.font = '700 5px system-ui, sans-serif';
        ctx.fillText(name(p).slice(0, 12), 16, y);
        ctx.font = emojiFont(4.6);
        ctx.fillText(n === 1 ? '🤩 tek!' : n ? `${n} vuruş` : 'olmadı', 53, y);
        ctx.textAlign = 'right';
        ctx.font = '800 5.4px system-ui, sans-serif';
        ctx.fillText(`+${state.gained[p] ?? 0}${state.first === p ? '⚡' : ''}`, 93, y);
      });
    }
  });

  const onDown = (e: PointerEvent) => {
    if (!canShoot) return;
    e.preventDefault();
    capture(e);
    drag.current = { from: worldPoint(e, e.currentTarget as HTMLElement, W, H), v: [0, 0] };
  };
  const onMove = (e: PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const [x, y] = worldPoint(e, e.currentTarget as HTMLElement, W, H);
    d.v = clampVec(((d.from[0] - x) / PULL) * MAX_V, ((d.from[1] - y) / PULL) * MAX_V, MAX_V);
  };
  const onUp = () => {
    const d = drag.current;
    drag.current = null;
    if (!d || !canShoot || Math.hypot(d.v[0], d.v[1]) < MAX_V * 0.05) return;
    const n = ball.shots + 1;
    rolls.current[me] = { key: `${state.hole}:${n}`, start: performance.now(), path: simulate(course, [ball.x, ball.y], d.v), done: false };
    send({ t: 'shot', h: state.hole, n, v: d.v });
    redraw();
  };

  const left = state.phaseEnd ? Math.max(0, Math.ceil((state.phaseEnd - now()) / 1000)) : null;
  let status: string;
  if (state.phase === 'over') status = 'Parkur bitti!';
  else if (state.phase === 'score') status = `Sıradaki delik ${left ?? ''} sn sonra`;
  else if (!seated) status = 'İzliyorsun';
  else if (canShoot) status = ball.shots ? 'Vuruş sırası sende' : `${course.name}: geri çek ve bırak!`;
  else if (rolling || pending) status = '…';
  else if (ball.in) status = `⛳ ${ball.strokes} vuruşta soktun! Diğerleri oynuyor`;
  else status = 'Vuruş hakkın bitti. Diğerleri oynuyor';

  return (
    <div class="sh gf" ref={root}>
      <div class="ar-head">
        <div class={`ar-timer ${state.phase === 'play' && left !== null && left <= 10 ? 'low' : ''}`}>
          ⛳ {state.hole + 1}/{state.courses.length} · ⏱ {left ?? '…'}
        </div>
        <div class="ar-scores">
          {state.players
            .slice()
            .sort((a, b) => state.points[b] - state.points[a])
            .map((p) => (
              <span key={p} class={`ar-score ${p === me ? 'me' : ''} ${state.gone.includes(p) ? 'gone' : ''}`} style={{ '--pc': color(p) } as any}>
                <span class="ar-chip" /> {name(p)} <b>{state.points[p]}</b>
              </span>
            ))}
        </div>
      </div>
      <p class={`status ${canShoot ? 'mine' : ''}`}>{status}</p>
      <canvas ref={canvas} class="sh-canvas gf-canvas" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={() => (drag.current = null)} />
      <p class="hint">
        {seated && state.phase === 'play' && `Vuruş: ${ball.strokes}/${MAX_STROKES} · Par ${course.par}. `}
        Az vuruş çok puan, ilk sokan +1. Suya düşmek 1 ceza vuruşu.
      </p>
    </div>
  );
}
