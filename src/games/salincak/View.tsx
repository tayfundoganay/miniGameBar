import { useEffect, useRef, useState } from 'preact/hooks';
import type { RaceViewProps } from '../../core/types';
import { useKeptRef } from '../kept';
import { burst, capture, disc, drawSparks, emojiFont, useCanvas, type Spark } from '../saha/canvas';
import '../saha/saha.css';
import { H, LEVELS, LIVES, R, STEP, VIEW_X, W, bananaAt, hookAt, init, scoreOf, step, targetHook, type Monkey } from './logic';
import './style.css';

export function SalincakView({ seed, level, running, reportScore, finish }: RaceViewProps) {
  const monkey = useKeptRef<Monkey>('monkey', init());
  const hold = useRef(false);
  const acc = useRef(0);
  const cam = useRef(0);
  const sparks = useRef<Spark[]>([]);
  const trail = useRef<[number, number][]>([]);
  const [hud, setHud] = useState({ score: scoreOf(monkey.current), lives: monkey.current.lives, started: monkey.current.started, dead: monkey.current.dead });
  if (!running) hold.current = false;

  useEffect(() => {
    const isKey = (e: KeyboardEvent) => e.code === 'Space' || e.key === 'ArrowUp' || e.key === 'w';
    const dn = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (!isKey(e) || el?.tagName === 'INPUT' || el?.tagName === 'TEXTAREA') return;
      e.preventDefault();
      hold.current = true;
    };
    const up = (e: KeyboardEvent) => {
      if (isKey(e)) hold.current = false;
    };
    const blur = () => (hold.current = false);
    window.addEventListener('keydown', dn);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', blur);
    return () => {
      window.removeEventListener('keydown', dn);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', blur);
    };
  }, []);

  const canvas = useCanvas(W, H, (ctx, t, dt) => {
    const before = monkey.current;
    if (running && !before.dead) {
      acc.current += dt;
      while (acc.current >= STEP) {
        acc.current -= STEP;
        monkey.current = step(monkey.current, seed, level, hold.current);
      }
      const m = monkey.current;
      if (scoreOf(m) !== scoreOf(before)) reportScore(scoreOf(m));
      if (m.bananas > before.bananas) burst(sparks.current, m.x, m.y, '#ffe066', 12, 45);
      if (m.lives < before.lives) {
        burst(sparks.current, before.x, H - 4, '#dff3ff', 18, 60);
        trail.current = [];
      }
      if (scoreOf(m) !== scoreOf(before) || m.lives !== before.lives || m.dead !== before.dead || m.started !== before.started)
        setHud({ score: scoreOf(m), lives: m.lives, started: m.started, dead: m.dead });
      if (m.dead) finish();
    }
    const m = monkey.current;
    // The camera leads a little when the monkey is fast.
    const want = m.x - VIEW_X + Math.max(-6, Math.min(8, m.vx * 0.06));
    cam.current += (want - cam.current) * Math.min(1, dt * 9);

    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#12343b');
    sky.addColorStop(0.7, '#1f6650');
    sky.addColorStop(1, '#2d8a5f');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H);
    // Tree trunks at two depths.
    for (const [speed, gap, w, color] of [
      [0.25, 34, 7, '#0e2b2f66'],
      [0.5, 53, 11, '#0c252755'],
    ] as const) {
      ctx.fillStyle = color;
      const off = (cam.current * speed) % gap;
      for (let x = -off - w; x < W; x += gap) ctx.fillRect(x, 0, w, H);
    }
    ctx.fillStyle = '#2b86d9';
    ctx.fillRect(0, H - 6, W, 6);
    ctx.fillStyle = '#7cc4ff';
    for (let x = -((cam.current + t / 60) % 14); x < W; x += 14) ctx.fillRect(x, H - 6, 7, 0.9);

    ctx.save();
    ctx.translate(-cam.current, 0);
    const gap = (LEVELS[level] ?? LEVELS[1]).gap;
    const first = Math.max(0, Math.floor((cam.current - VIEW_X - 14) / gap) - 1);
    const target = m.hook >= 0 ? m.hook : targetHook(m, seed, level);
    for (let i = first; i < first + 6; i++) {
      const [x, y] = hookAt(seed, i, level);
      ctx.fillStyle = '#5b3a22';
      ctx.fillRect(x - 0.9, 0, 1.8, y);
      if (i === target) {
        disc(ctx, x, y, 5 + Math.sin(t / 130) * 0.7);
        ctx.strokeStyle = '#ffe27a';
        ctx.lineWidth = 1;
        ctx.stroke();
      }
      disc(ctx, x, y, 2.6);
      ctx.fillStyle = i === target ? '#ffc93c' : '#c9a27a';
      ctx.fill();
      const b = bananaAt(seed, i, level);
      if (b && !m.eaten.includes(i) && b[0] > cam.current - 5) {
        ctx.font = emojiFont(7);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#000';
        ctx.fillText('🍌', b[0], b[1] + Math.sin(t / 300 + i));
      }
    }
    if (running && m.started) {
      trail.current.push([m.x, m.y]);
      if (trail.current.length > 22) trail.current.shift();
    }
    trail.current.forEach(([x, y], i) => {
      ctx.globalAlpha = (i / 22) * 0.3;
      ctx.fillStyle = '#ffe27a';
      disc(ctx, x, y, R * 0.6 * (i / 22));
      ctx.fill();
    });
    ctx.globalAlpha = 1;
    if (m.hook >= 0) {
      const [hx, hy] = hookAt(seed, m.hook, level);
      const snap = LEVELS[level]?.snap ?? 0;
      ctx.strokeStyle = snap && m.held > snap * 0.6 && Math.floor(t / 80) % 2 ? '#ff5d73' : '#f3e3c3';
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.moveTo(hx, hy);
      ctx.lineTo(m.x, m.y);
      ctx.stroke();
    }
    ctx.globalAlpha = m.ghost > 0 && Math.floor(t / 110) % 2 ? 0.4 : 1;
    ctx.translate(m.x, m.y);
    ctx.rotate(m.hook >= 0 ? Math.atan2(m.x - hookAt(seed, m.hook, level)[0], m.y - hookAt(seed, m.hook, level)[1]) * -0.7 : Math.max(-0.5, Math.min(0.7, m.vy / 220)));
    ctx.font = emojiFont(R * 2.7);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#000';
    ctx.fillText(m.dead ? '🙈' : '🐵', 0, 0);
    ctx.restore();
    ctx.save();
    ctx.translate(-cam.current, 0);
    drawSparks(ctx, sparks.current, dt, 0.9);
    ctx.restore();
  });

  return (
    <div class="sh sl">
      <div class="hh-score">
        <span>{hud.score}</span> puan · {'❤️'.repeat(hud.lives)}
        {'🖤'.repeat(LIVES - hud.lives)}
        {hud.dead && <b class="yl-dead"> · Düştün!</b>}
      </div>
      <div data-fit class="sl-area">
        <canvas
          ref={canvas}
          class="sh-canvas sl-canvas"
          onPointerDown={(e) => {
            e.preventDefault();
            capture(e);
            if (running) hold.current = true;
          }}
          onPointerUp={() => (hold.current = false)}
          onPointerCancel={() => (hold.current = false)}
          onContextMenu={(e) => e.preventDefault()}
        />
        {running && !hud.started && <div class="kn-tip">Basılı tut: tutun · Bırak: uç</div>}
      </div>
      <p class="hint">Basılı tutunca sarı halkalı kancaya tutunursun, bırakınca uçarsın. Metre başına 1, muz başına 5 puan.</p>
    </div>
  );
}
