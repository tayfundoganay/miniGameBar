import { useEffect, useRef, useState } from 'preact/hooks';
import type { RaceViewProps } from '../../core/types';
import { useKeptRef } from '../kept';
import { burst, disc, drawSparks, emojiFont, useCanvas, type Spark } from '../saha/canvas';
import '../saha/saha.css';
import { CAR_Y, H, LANE, LIVES, STEP, W, crossAt, init, multOf, step, thingAt, toggle, type Drive } from './logic';
import './style.css';

const COLORS = ['#ff4fa3', '#4ab8ff'];
const KEYS: Record<string, 0 | 1> = { ArrowLeft: 0, a: 0, A: 0, ArrowRight: 1, d: 1, D: 1 };
const xOf = (side: number, cross: number) => LANE * (side * 2 + 0.5 + cross);

function car(ctx: CanvasRenderingContext2D, x: number, tilt: number, color: string) {
  ctx.save();
  ctx.translate(x, CAR_Y);
  ctx.rotate(tilt);
  ctx.fillStyle = '#0b0914';
  for (const [wx, wy] of [[-6.4, -6], [4.6, -6], [-6.4, 4], [4.6, 4]]) ctx.fillRect(wx, wy, 1.8, 4.6);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.roundRect(-5.4, -9.5, 10.8, 19, 3.4);
  ctx.fill();
  ctx.fillStyle = '#14101fcc';
  ctx.beginPath();
  ctx.roundRect(-4, -4.6, 8, 4.4, 1.4);
  ctx.roundRect(-3.6, 4, 7.2, 2.6, 1);
  ctx.fill();
  ctx.fillStyle = '#fff6c2';
  ctx.fillRect(-4.4, -9.3, 2.6, 1.3);
  ctx.fillRect(1.8, -9.3, 2.6, 1.3);
  ctx.restore();
}

export function DireksiyonView({ seed, level, running, reportScore, finish }: RaceViewProps) {
  const drive = useKeptRef<Drive>('drive', init());
  const acc = useRef(0);
  const sparks = useRef<Spark[]>([]);
  const shake = useRef(0);
  const live = useRef(running);
  live.current = running;
  const [hud, setHud] = useState({ score: drive.current.score, streak: drive.current.streak, lives: drive.current.lives, dead: drive.current.dead });

  const turn = (side: 0 | 1) => {
    if (live.current) drive.current = toggle(drive.current, side);
  };
  useEffect(() => {
    const dn = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (!(e.key in KEYS) || el?.tagName === 'INPUT' || el?.tagName === 'TEXTAREA') return;
      e.preventDefault();
      if (!e.repeat) turn(KEYS[e.key]);
    };
    window.addEventListener('keydown', dn);
    return () => window.removeEventListener('keydown', dn);
  }, []);

  const canvas = useCanvas(W, H, (ctx, now, dt) => {
    const before = drive.current;
    if (running && !before.dead) {
      acc.current += dt;
      while (acc.current >= STEP) {
        acc.current -= STEP;
        drive.current = step(drive.current, seed, level);
      }
      const d = drive.current;
      if (d.score !== before.score) reportScore(d.score);
      if (d.last.n !== before.last.n) {
        const x = xOf(d.last.side, d.x[d.last.side]);
        if (d.last.kind === 'star') burst(sparks.current, x, CAR_Y - 9, '#ffe14d', 9, 45);
        if (d.last.kind === 'crash') {
          burst(sparks.current, x, CAR_Y - 8, '#ff7a3c', 20, 70);
          shake.current = 1;
        }
        setHud({ score: d.score, streak: d.streak, lives: d.lives, dead: d.dead });
      }
      if (d.dead) finish();
    }
    const d = drive.current;
    shake.current = Math.max(0, shake.current - dt * 2.5);

    ctx.fillStyle = '#1a1530';
    ctx.fillRect(0, 0, W, H);
    ctx.save();
    ctx.translate(Math.sin(now / 15) * shake.current * 2, 0);
    for (const side of [0, 1]) {
      ctx.fillStyle = `${COLORS[side]}14`;
      ctx.fillRect(side * 50, 0, 50, H);
      ctx.fillStyle = '#ffffff30';
      for (let y = (d.z % 16) - 16; y < H; y += 16) ctx.fillRect(side * 50 + 24.6, y, 0.8, 8);
    }
    ctx.fillStyle = '#ffffffb0';
    ctx.fillRect(49.3, 0, 1.4, H);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const side of [0, 1]) {
      // One behind the car as well, so a missed star rolls off the screen.
      for (let i = Math.max(0, d.next[side] - 1); ; i++) {
        const th = thingAt(seed, side, i, level);
        const dist = th.at - d.z;
        if (dist > CAR_Y + 8) break;
        const taken = i < d.next[side] && Math.abs(d.x[side] - th.lane) < 0.55;
        if (taken) continue;
        const cross = crossAt(th, dist);
        const x = xOf(side, cross);
        const y = CAR_Y - dist;
        if (th.star) {
          disc(ctx, x, y, 7.6);
          ctx.fillStyle = '#ffe14d30';
          ctx.fill();
        }
        ctx.fillStyle = '#000';
        ctx.font = emojiFont(11);
        ctx.fillText(th.star ? '⭐' : '🛢️', x, y);
        if (th.swerve && Math.abs(cross - th.lane) > 0.02) {
          const to = th.lane ? 1 : -1;
          const push = Math.sin(now / 90) * 0.8;
          ctx.fillStyle = '#fff';
          ctx.beginPath();
          ctx.moveTo(x + to * (13 + push), y);
          ctx.lineTo(x + to * (9 + push), y - 3.6);
          ctx.lineTo(x + to * (9 + push), y + 3.6);
          ctx.closePath();
          ctx.fill();
        }
      }
      ctx.globalAlpha = d.ghost > 0 && Math.floor(now / 90) % 2 ? 0.35 : 1;
      car(ctx, xOf(side, d.x[side]), (d.lane[side] - d.x[side]) * 0.35, COLORS[side]);
      ctx.globalAlpha = 1;
    }
    drawSparks(ctx, sparks.current, dt, 0.9);
    ctx.restore();
  });

  return (
    <div class="sh dr">
      <div class="hh-score">
        <span>{hud.score}</span> puan · {'❤️'.repeat(hud.lives)}
        {'🖤'.repeat(LIVES - hud.lives)} · <b>×{multOf(hud.streak)}</b>
        {hud.dead && <b class="yl-dead"> · Kaza!</b>}
      </div>
      <div data-fit class="dr-area">
        <canvas
          ref={canvas}
          class="sh-canvas dr-canvas"
          onPointerDown={(e) => {
            e.preventDefault();
            const r = e.currentTarget.getBoundingClientRect();
            turn(e.clientX < r.left + r.width / 2 ? 0 : 1);
          }}
          onContextMenu={(e) => e.preventDefault()}
        />
        {running && hud.score === 0 && hud.lives === LIVES && <div class="kn-tip">Sol yarı: pembe · Sağ yarı: mavi</div>}
      </div>
      <p class="hint">Dokunduğun yarıdaki araba şerit değiştirir (← → / A D). ⭐ topla, 🛢️ varilden kaç, oklu olanlar şerit değiştirir.</p>
    </div>
  );
}
