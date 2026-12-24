import { useEffect, useRef, useState } from 'preact/hooks';
import type { RaceViewProps } from '../../core/types';
import { useKeptRef } from '../kept';
import { burst, disc, drawSparks, emojiFont, useCanvas, worldPoint, type Spark } from '../saha/canvas';
import '../saha/saha.css';
import { DROP_COOLDOWN, DROP_Y, DT, FRUITS, H, LINE, clampX, dropFruit, fruitAt, init, step, type Crate } from './logic';
import './style.css';

function drawFruit(ctx: CanvasRenderingContext2D, k: number, x: number, y: number, a: number, scale = 1) {
  const f = FRUITS[k];
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  disc(ctx, 0, 0, f.r);
  ctx.fillStyle = f.color;
  ctx.fill();
  ctx.lineWidth = Math.max(0.4, f.r * 0.05);
  ctx.strokeStyle = '#0003';
  ctx.stroke();
  ctx.rotate(a);
  ctx.font = emojiFont(f.r * 1.42);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#000';
  ctx.fillText(f.icon, 0, f.r * 0.08);
  ctx.restore();
}

export function MeyveView({ seed, level, running, reportScore, finish }: RaceViewProps) {
  const crate = useKeptRef<Crate>('crate', init(level));
  const w = crate.current.w;
  const count = useKeptRef('count', 0);
  const aim = useRef(w / 2);
  const keys = useRef(0);
  const cooldown = useRef(0);
  const acc = useRef(0);
  const sparks = useRef<Spark[]>([]);
  const popups = useRef<{ x: number; y: number; text: string; life: number; big: boolean }[]>([]);
  const [hud, setHud] = useState({ score: crate.current.score, next: fruitAt(seed, count.current + 1), best: 0, dead: crate.current.dead });

  const release = () => {
    if (!running || crate.current.dead || cooldown.current > 0) return;
    dropFruit(crate.current, fruitAt(seed, count.current), aim.current);
    count.current++;
    cooldown.current = DROP_COOLDOWN;
    setHud((h) => ({ ...h, next: fruitAt(seed, count.current + 1) }));
  };
  const releaseRef = useRef(release);
  releaseRef.current = release;

  useEffect(() => {
    const on = (e: KeyboardEvent, down: boolean) => {
      const d = e.key === 'ArrowLeft' || e.key === 'a' ? -1 : e.key === 'ArrowRight' || e.key === 'd' ? 1 : 0;
      if (d) {
        e.preventDefault();
        if (down) keys.current = d;
        else if (keys.current === d) keys.current = 0;
      } else if (down && !e.repeat && (e.code === 'Space' || e.key === 'ArrowDown')) {
        e.preventDefault();
        releaseRef.current();
      }
    };
    const dn = (e: KeyboardEvent) => on(e, true);
    const up = (e: KeyboardEvent) => on(e, false);
    window.addEventListener('keydown', dn);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', dn);
      window.removeEventListener('keyup', up);
    };
  }, []);

  const canvas = useCanvas(w, H, (ctx, t, dt) => {
    const c = crate.current;
    if (running && !c.dead) {
      aim.current += keys.current * 75 * dt;
      cooldown.current = Math.max(0, cooldown.current - dt);
      acc.current += dt;
      const before = c.score;
      let top = 0;
      while (acc.current >= DT) {
        acc.current -= DT;
        for (const m of step(c)) {
          const kind = FRUITS[Math.min(m.k, FRUITS.length - 1)];
          burst(sparks.current, m.x, m.y, kind.color, 8 + m.k * 2, 40 + m.k * 6);
          popups.current.push({ x: m.x, y: m.y, text: m.chain > 1 ? `+${m.points} ×${m.chain}` : `+${m.points}`, life: 0.9, big: m.chain > 1 || m.k > 5 });
          top = Math.max(top, m.k);
        }
      }
      if (c.score !== before) {
        reportScore(c.score);
        setHud((h) => ({ ...h, score: c.score, best: Math.max(h.best, Math.min(top, FRUITS.length - 1)) }));
      }
      if (c.dead) {
        setHud((h) => ({ ...h, dead: true }));
        finish();
      }
    }
    const k = fruitAt(seed, count.current);
    aim.current = clampX(w, k, aim.current);

    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#fff4dc');
    bg.addColorStop(1, '#ffdca8');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, H);
    ctx.fillStyle = '#c98a4b22';
    for (let y = H - 14; y > LINE; y -= 18) ctx.fillRect(0, y, w, 1);
    const danger = Math.max(0, ...c.fruits.map((f) => f.over));
    ctx.setLineDash([3, 3]);
    ctx.strokeStyle = danger > 0.2 && Math.floor(t / 130) % 2 ? '#ff0033' : '#ff5d7399';
    ctx.lineWidth = danger > 0.2 ? 1.2 : 0.7;
    ctx.beginPath();
    ctx.moveTo(0, LINE);
    ctx.lineTo(w, LINE);
    ctx.stroke();
    ctx.setLineDash([]);
    if (!c.dead) {
      ctx.fillStyle = '#7a4a2033';
      ctx.fillRect(aim.current - 0.25, DROP_Y, 0.5, H);
    }
    for (const f of c.fruits) drawFruit(ctx, f.k, f.x, f.y, f.a, f.grow);
    if (!c.dead) {
      const ready = 1 - cooldown.current / DROP_COOLDOWN;
      if (ready > 0.3) drawFruit(ctx, k, aim.current, DROP_Y, 0, Math.min(1, ready));
    }
    drawSparks(ctx, sparks.current, dt, 0.9);
    for (let i = popups.current.length - 1; i >= 0; i--) {
      const p = popups.current[i];
      p.life -= dt;
      p.y -= 14 * dt;
      if (p.life <= 0) {
        popups.current.splice(i, 1);
        continue;
      }
      ctx.globalAlpha = Math.min(1, p.life * 2.5);
      ctx.font = `800 ${p.big ? 6 : 4.4}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.lineWidth = 1.2;
      ctx.lineJoin = 'round';
      ctx.strokeStyle = '#fff';
      const half = ctx.measureText(p.text).width / 2 + 2;
      const x = Math.max(half, Math.min(w - half, p.x));
      ctx.strokeText(p.text, x, p.y);
      ctx.fillStyle = p.big ? '#d6246e' : '#5a3412';
      ctx.fillText(p.text, x, p.y);
    }
    ctx.globalAlpha = 1;
  });

  const move = (e: PointerEvent) => {
    aim.current = worldPoint(e, e.currentTarget as HTMLElement, w, H)[0];
  };

  return (
    <div class="sh my">
      <div class="hh-score">
        <span>{hud.score}</span> puan · Sıradaki {FRUITS[hud.next].icon}
        {hud.dead && <b class="yl-dead"> · Kasa taştı!</b>}
      </div>
      <canvas
        ref={canvas}
        class="sh-canvas my-canvas"
        style={{ aspectRatio: `${w} / ${H}` }}
        onPointerDown={(e) => {
          e.preventDefault();
          move(e);
        }}
        onPointerMove={move}
        onPointerUp={(e) => {
          move(e);
          release();
        }}
      />
      <div class="my-chain" aria-label="Meyve sırası">
        {FRUITS.map((f, i) => (
          <span key={f.icon} class={i <= hud.best ? 'on' : ''}>
            {f.icon}
          </span>
        ))}
      </div>
      <p class="hint">Kaydır ve bırak (klavyede ← → ve Boşluk). Aynı iki meyve değince büyür, art arda birleşmeler zincir yapar.</p>
    </div>
  );
}
