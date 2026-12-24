import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { RaceViewProps } from '../../core/types';
import { useKeptRef } from '../kept';
import { burst, capture, drawSparks, useCanvas, type Spark } from '../saha/canvas';
import '../saha/saha.css';
import { LIVES, PR, SECTOR, SIDES, STEP, T, course, init, step, type Whirl } from './logic';
import './style.css';

const HUES = [285, 195, 335, 150, 35, 230];
/** Walls per colour change. */
const STAGE = 20;
const TURN_KEYS: Record<string, number> = { ArrowLeft: -1, a: -1, A: -1, ArrowRight: 1, d: 1, D: 1 };

/** Fills one side of a hexagon ring between two radii. */
function slab(ctx: CanvasRenderingContext2D, side: number, from: number, to: number) {
  const a = side * SECTOR;
  const b = a + SECTOR;
  ctx.beginPath();
  ctx.moveTo(Math.cos(a) * from, Math.sin(a) * from);
  ctx.lineTo(Math.cos(a) * to, Math.sin(a) * to);
  ctx.lineTo(Math.cos(b) * to, Math.sin(b) * to);
  ctx.lineTo(Math.cos(b) * from, Math.sin(b) * from);
  ctx.closePath();
}

export function GirdapView({ seed, level, running, reportScore, finish }: RaceViewProps) {
  const rings = useMemo(() => course(seed, level), [seed, level]);
  const whirl = useKeptRef<Whirl>('whirl', init());
  const acc = useRef(0);
  /** Held keys and fingers, the newest last: that one decides. */
  const held = useRef<{ id: string; dir: number }[]>([]);
  const sparks = useRef<Spark[]>([]);
  const shake = useRef(0);
  const [hud, setHud] = useState({ score: whirl.current.score, lives: whirl.current.lives, dead: whirl.current.dead });

  const down = (id: string, dir: number) => (held.current = [...held.current.filter((h) => h.id !== id), { id, dir }]);
  const up = (id: string) => (held.current = held.current.filter((h) => h.id !== id));

  useEffect(() => {
    const dn = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (!(e.key in TURN_KEYS) || el?.tagName === 'INPUT' || el?.tagName === 'TEXTAREA') return;
      e.preventDefault();
      if (!e.repeat) down(e.code, TURN_KEYS[e.key]);
    };
    const release = (e: KeyboardEvent) => up(e.code);
    const blur = () => (held.current = []);
    window.addEventListener('keydown', dn);
    window.addEventListener('keyup', release);
    window.addEventListener('blur', blur);
    return () => {
      window.removeEventListener('keydown', dn);
      window.removeEventListener('keyup', release);
      window.removeEventListener('blur', blur);
    };
  }, []);

  const canvas = useCanvas(100, 100, (ctx, now, dt) => {
    const before = whirl.current;
    if (running && !before.dead) {
      acc.current += dt;
      const dir = held.current[held.current.length - 1]?.dir ?? 0;
      while (acc.current >= STEP) {
        acc.current -= STEP;
        whirl.current = step(whirl.current, rings, level, dir);
      }
      const w = whirl.current;
      if (w.score !== before.score) reportScore(w.score);
      if (w.lives !== before.lives) {
        shake.current = 1;
        burst(sparks.current, Math.cos(w.a) * PR, Math.sin(w.a) * PR, '#ffffff', 18, 60);
      }
      if (w.score !== before.score || w.lives !== before.lives) setHud({ score: w.score, lives: w.lives, dead: w.dead });
      if (w.dead) finish();
    }
    const w = whirl.current;
    shake.current = Math.max(0, shake.current - dt * 2.5);
    const hue = HUES[Math.floor(w.score / STAGE) % HUES.length];

    ctx.fillStyle = `hsl(${hue} 45% 9%)`;
    ctx.fillRect(0, 0, 100, 100);
    ctx.save();
    ctx.translate(50 + Math.sin(now / 17) * shake.current * 2, 50 + Math.cos(now / 13) * shake.current * 2);
    // The whole picture turns, back and forth. Only for show: it does not change the course.
    ctx.rotate((level + 1) * 0.5 * Math.sin(w.t * 0.5) + w.t * 0.18);
    const beat = 1 + 0.02 * Math.max(0, Math.sin(w.t * 8));
    ctx.scale(beat, beat);
    for (let i = 0; i < SIDES; i++) {
      slab(ctx, i, 0, 90);
      ctx.fillStyle = i % 2 ? `hsl(${hue} 45% 13%)` : `hsl(${hue} 45% 18%)`;
      ctx.fill();
    }
    for (let i = w.next; i < rings.length; i++) {
      const from = PR + rings[i].at - w.z;
      if (from > 80) break;
      rings[i].shut.forEach((shut, side) => {
        if (!shut) return;
        slab(ctx, side, Math.max(9, from), Math.max(9, from + T));
        ctx.fillStyle = `hsl(${hue} 95% ${i === w.next ? 66 : 54}%)`;
        ctx.fill();
        // A thin stroke of the same colour closes the seam between two sides.
        ctx.strokeStyle = ctx.fillStyle;
        ctx.lineWidth = 0.25;
        ctx.stroke();
      });
    }
    ctx.beginPath();
    for (let i = 0; i < SIDES; i++) ctx.lineTo(Math.cos(i * SECTOR) * 8, Math.sin(i * SECTOR) * 8);
    ctx.closePath();
    ctx.fillStyle = `hsl(${hue} 45% 12%)`;
    ctx.fill();
    ctx.strokeStyle = `hsl(${hue} 95% 66%)`;
    ctx.lineWidth = 0.9;
    ctx.stroke();

    ctx.save();
    ctx.rotate(w.a);
    ctx.globalAlpha = w.ghost > 0 && Math.floor(now / 90) % 2 ? 0.3 : 1;
    ctx.beginPath();
    ctx.moveTo(PR + 0.4, 0);
    ctx.lineTo(PR - 3.2, -2.1);
    ctx.lineTo(PR - 3.2, 2.1);
    ctx.closePath();
    ctx.fillStyle = '#fff';
    ctx.fill();
    ctx.restore();
    drawSparks(ctx, sparks.current, dt, 0.9);
    ctx.restore();
  });

  return (
    <div class="sh gd">
      <div class="hh-score">
        <span>{hud.score}</span> duvar · {'❤️'.repeat(hud.lives)}
        {'🖤'.repeat(LIVES - hud.lives)}
        {hud.dead && <b class="yl-dead"> · Girdap seni yuttu!</b>}
      </div>
      <div data-fit class="gd-area">
        <canvas
          ref={canvas}
          class="sh-canvas gd-canvas"
          onPointerDown={(e) => {
            e.preventDefault();
            capture(e);
            const r = e.currentTarget.getBoundingClientRect();
            down(`p${e.pointerId}`, e.clientX < r.left + r.width / 2 ? -1 : 1);
          }}
          onPointerUp={(e) => up(`p${e.pointerId}`)}
          onPointerCancel={(e) => up(`p${e.pointerId}`)}
          onContextMenu={(e) => e.preventDefault()}
        />
        {running && hud.score === 0 && hud.lives === LIVES && <div class="kn-tip">◀ Sola bas · Sağa bas ▶</div>}
      </div>
      <p class="hint">Sola ya da sağa basılı tutup dön (← → / A D). Duvar gelmeden açık kenara geç.</p>
    </div>
  );
}
