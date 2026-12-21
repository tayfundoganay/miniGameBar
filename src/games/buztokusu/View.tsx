import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { PlayerId, VersusViewProps } from '../../core/types';
import { colorOf } from '../../ui/colors';
import '../arena/kit.css';
import { arrow, burst, capture, clampVec, disc, drawSparks, emojiFont, useCanvas, usePhoneFocus, worldPoint, type Spark } from '../saha/canvas';
import '../saha/saha.css';
import { FPS, MAX_V, MELT_MS, PIECE_R, R0, SHOW_MS, alive, nextRadius, reach, slideOf, type BuzAction, type BuzState, type Shots } from './logic';
import './style.css';

const VIEW = 2 * (R0 + 10);
const MID = VIEW / 2;
/** Pulling back this far gives full power. */
const PULL = 60;

export function BuzView({ state, me, players, send, live, now, secret }: VersusViewProps<BuzState, BuzAction>) {
  const root = usePhoneFocus();
  const [, setT] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setT((x) => x + 1), 250);
    return () => clearInterval(t);
  }, []);
  const color = (id: PlayerId) => colorOf(players.find((p) => p.id === id)?.color);
  const name = (id: PlayerId) => (id === me ? 'Sen' : (players.find((p) => p.id === id)?.name ?? '?'));

  const isAlive = alive(state).includes(me);
  const ready = state.ready.includes(me);
  const canAim = live && state.phase === 'aim' && isAlive && !ready;

  // My aims this turn: what I just drew wins over what the host remembers.
  const [aims, setAims] = useState<{ turn: number; shots: Shots }>({ turn: state.turn, shots: {} });
  const mine: Shots = { ...((secret as Shots | null) ?? {}), ...(aims.turn === state.turn ? aims.shots : {}) };
  const drag = useRef<{ id: number; from: [number, number]; v: [number, number] } | null>(null);
  if (!canAim) drag.current = null;

  const slide = useMemo(() => (state.phase === 'move' ? slideOf(state) : null), [state.phase, state.turn]);
  const play = useRef({ turn: -1, start: 0, hit: 0, fall: 0 });
  const sparks = useRef<Spark[]>([]);
  const shake = useRef(0);

  const canvas = useCanvas(VIEW, VIEW, (ctx, t, dt) => {
    if (slide && play.current.turn !== state.turn) {
      // Start from the host's clock, but never skip the arrows completely.
      play.current = { turn: state.turn, start: t - Math.max(0, Math.min(400, now() - state.moveAt)), hit: 0, fall: 0 };
    }
    const at = slide ? t - play.current.start : 0;
    const showing = !!slide && at < SHOW_MS;
    const exact = slide ? Math.max(0, ((at - SHOW_MS) / 1000) * FPS) : 0;
    const lastFrame = slide ? slide.frames.length - 1 : 0;
    const f = Math.min(lastFrame, exact);
    const melt = slide ? Math.max(0, Math.min(1, ((exact - lastFrame) / FPS) * (1000 / (MELT_MS * 0.6)))) : 0;
    const next = nextRadius(state);
    const radius = state.phase === 'over' ? state.radius : state.radius + (next - state.radius) * melt;

    // Sea, then the ice.
    const sea = ctx.createRadialGradient(MID, MID, 20, MID, MID, MID * 1.3);
    sea.addColorStop(0, '#1b6fa8');
    sea.addColorStop(1, '#08243d');
    ctx.fillStyle = sea;
    ctx.fillRect(0, 0, VIEW, VIEW);
    shake.current = Math.max(0, shake.current - dt * 8);
    ctx.translate(MID + (Math.random() - 0.5) * shake.current, MID + (Math.random() - 0.5) * shake.current);
    ctx.strokeStyle = '#ffffff22';
    ctx.lineWidth = 1;
    for (let i = 1; i <= 2; i++) {
      disc(ctx, 0, 0, radius + i * 4 + Math.sin(t / 600 + i) * 1.2);
      ctx.stroke();
    }
    disc(ctx, 0, 3, radius);
    ctx.fillStyle = '#7fb6d6';
    ctx.fill();
    disc(ctx, 0, 0, radius);
    const ice = ctx.createRadialGradient(-20, -30, 10, 0, 0, radius);
    ice.addColorStop(0, '#ffffff');
    ice.addColorStop(1, '#cbe9f8');
    ctx.fillStyle = ice;
    ctx.fill();
    if (state.phase !== 'over' && next < radius) {
      disc(ctx, 0, 0, next);
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = '#ff5d73';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.setLineDash([]);
    }
    for (const b of state.bumpers) {
      disc(ctx, b.x, b.y, b.r);
      ctx.fillStyle = '#ff4fa3';
      ctx.fill();
      disc(ctx, b.x, b.y, b.r * 0.6);
      ctx.fillStyle = '#ffd0e6';
      ctx.fill();
    }

    if (slide) {
      while (play.current.hit < slide.hits.length && slide.hits[play.current.hit].frame <= f) {
        const h = slide.hits[play.current.hit++];
        if (h.power > 12) {
          burst(sparks.current, h.x, h.y, '#5bb8e8', 6, 20 + h.power * 0.4);
          shake.current = Math.min(5, shake.current + h.power / 45);
        }
      }
    }

    // Arrows: mine while aiming, everyone's just before the slide.
    const shots = showing ? (state.shots ?? {}) : state.phase === 'aim' ? mine : {};
    for (const p of state.pieces) {
      const d = drag.current;
      const v = d?.id === p.id ? d.v : shots[p.id];
      if (!v) continue;
      const speed = Math.hypot(v[0], v[1]);
      if (speed < 1) continue;
      const k = reach(speed) / speed;
      arrow(ctx, p.x, p.y, v[0] * k, v[1] * k, d?.id === p.id ? '#ff4fa3' : showing ? color(p.by) : '#1d1a2699', 2);
    }

    state.pieces.forEach((p, i) => {
      let [x, y] = [p.x, p.y];
      let size = 1;
      if (slide) {
        const a = slide.frames[Math.floor(f)][i];
        const b = slide.frames[Math.min(lastFrame, Math.floor(f) + 1)][i];
        const k = f - Math.floor(f);
        x = a[0] + (b[0] - a[0]) * k;
        y = a[1] + (b[1] - a[1]) * k;
        const fall = slide.falls.find((q) => q.id === p.id);
        if (fall) {
          const since = fall.melted ? melt * 1.4 - 0.4 : (exact - fall.frame) / (FPS * 0.5);
          if (since > 0) size = Math.max(0, 1 - since);
        }
      }
      if (size <= 0) return;
      const c = color(p.by);
      ctx.globalAlpha = size;
      disc(ctx, x, y + 1.4, PIECE_R * size);
      ctx.fillStyle = '#00000040';
      ctx.fill();
      disc(ctx, x, y, PIECE_R * size);
      ctx.fillStyle = c;
      ctx.fill();
      ctx.lineWidth = p.by === me ? 1.6 : 0.8;
      ctx.strokeStyle = p.by === me ? '#1d1a26' : '#0006';
      ctx.stroke();
      ctx.font = emojiFont(PIECE_R * 1.25 * size);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#000';
      ctx.fillText('🐧', x, y + 0.4);
      ctx.globalAlpha = 1;
      // Aim me: my penguins without an arrow pulse.
      if (canAim && p.by === me && !shots[p.id] && drag.current?.id !== p.id) {
        disc(ctx, x, y, PIECE_R + 2 + Math.sin(t / 200) * 1);
        ctx.strokeStyle = '#ff4fa3';
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    });
    if (slide) {
      const landed = slide.falls.filter((q) => (q.melted ? melt > 0.6 : q.frame + FPS * 0.35 <= exact)).length;
      while (play.current.fall < landed) {
        const q = slide.falls[play.current.fall++];
        const i = state.pieces.findIndex((p) => p.id === q.id);
        const [x, y] = slide.frames[Math.min(lastFrame, q.frame)][i];
        burst(sparks.current, x, y, '#e6f7ff', 14, 45);
      }
    }
    drawSparks(ctx, sparks.current, dt, 1.2);
  });

  const point = (e: PointerEvent): [number, number] => {
    const [x, y] = worldPoint(e, e.currentTarget as HTMLElement, VIEW, VIEW);
    return [x - MID, y - MID];
  };
  const onDown = (e: PointerEvent) => {
    if (!canAim) return;
    e.preventDefault();
    const [x, y] = point(e);
    const near = state.pieces
      .filter((p) => p.by === me)
      .map((p) => ({ p, d: Math.hypot(p.x - x, p.y - y) }))
      .sort((a, b) => a.d - b.d)[0];
    if (!near || near.d > PIECE_R * 2.4) return;
    capture(e);
    drag.current = { id: near.p.id, from: [x, y], v: [0, 0] };
  };
  const onMove = (e: PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const [x, y] = point(e);
    d.v = clampVec(((d.from[0] - x) / PULL) * MAX_V, ((d.from[1] - y) / PULL) * MAX_V, MAX_V);
  };
  const onUp = () => {
    const d = drag.current;
    drag.current = null;
    if (!d || !canAim) return;
    // A tiny pull means "stay here".
    const v: [number, number] = Math.hypot(d.v[0], d.v[1]) < 10 ? [0, 0] : d.v;
    setAims({ turn: state.turn, shots: { ...(aims.turn === state.turn ? aims.shots : {}), [d.id]: v } });
    send({ t: 'aim', n: state.turn, p: d.id, v });
  };

  const left = state.phaseEnd ? Math.max(0, Math.ceil((state.phaseEnd - now()) / 1000)) : null;
  const waiting = alive(state).filter((p) => !state.ready.includes(p));
  const toAim = state.pieces.filter((p) => p.by === me && !mine[p.id]).length;
  let status: string;
  if (state.phase === 'over') status = 'Oyun bitti!';
  else if (state.phase === 'move') status = '💥 Kayıyorlar!';
  else if (!isAlive) status = state.order.includes(me) ? '💦 Penguenlerin denizde. Kalanları izle' : 'İzliyorsun';
  else if (ready) status = `Hazırsın. ${waiting.map(name).join(', ')} bekleniyor…`;
  else if (toAim) status = `Penguenini geri çek ve bırak (${toAim} kaldı)`;
  else status = 'Hepsi nişanlandı. Hazır mısın?';

  return (
    <div class="sh tokus" ref={root}>
      <div class="ar-head">
        <div class={`ar-timer ${state.phase === 'aim' && left !== null && left <= 5 ? 'low' : ''}`}>
          {state.phase === 'over' ? '🏁' : `${state.turn}. tur · ⏱ ${state.phase === 'aim' ? (left ?? '…') : '…'}`}
        </div>
        <div class="ar-scores">
          {state.order.map((p) => {
            const n = state.pieces.filter((x) => x.by === p).length;
            return (
              <span key={p} class={`ar-score ${p === me ? 'me' : ''} ${!n || state.gone.includes(p) ? 'gone' : ''}`} style={{ '--pc': color(p) } as any}>
                <span class="ar-chip" /> {name(p)} <b>{n ? '🐧'.repeat(n) : '💦'}</b>
                {state.kos[p] > 0 && <small class="muted">{state.kos[p]}💥</small>}
                {state.phase === 'aim' && state.ready.includes(p) && ' ✔'}
              </span>
            );
          })}
        </div>
      </div>
      <p class={`status ${canAim ? 'mine' : ''}`} aria-live="polite">
        {status}
      </p>
      <canvas ref={canvas} class="sh-canvas tokus-canvas" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={() => (drag.current = null)} />
      <div class="sh-actions">
        {canAim && (
          <button type="button" class="btn primary" onClick={() => send({ t: 'ready', n: state.turn })}>
            Hazırım
          </button>
        )}
      </div>
      <p class="hint">Kesikli çizginin dışındaki buz bu tur eriyor. Nişan almadığın penguen yerinde durur.</p>
    </div>
  );
}
