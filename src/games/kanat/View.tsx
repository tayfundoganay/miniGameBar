import { useEffect, useRef, useState } from 'preact/hooks';
import type { RaceViewProps } from '../../core/types';
import { useKeptRef } from '../kept';
import { canvasScale } from '../saha/canvas';
import { BIRD_R, BIRD_X, GAPS, H, LIVES, PIPE_W, STEP, W, gapY, init, pipeX, step, type Bird } from './logic';

interface Colors {
  accent: string;
  ok: string;
}

function draw(ctx: CanvasRenderingContext2D, b: Bird, seed: number, level: number, scale: number, now: number, { accent, ok }: Colors) {
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, '#1b1440');
  sky.addColorStop(1, '#3b2360');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);
  // Distant stars drift slower than the pipes.
  ctx.fillStyle = '#ffffff30';
  for (let s = 0; s < 18; s++) {
    const x = (((s * 37) % W) - (b.dist * 0.2) % W + W) % W;
    ctx.fillRect(x, (s * 53) % (H - 30), 0.6, 0.6);
  }
  const half = (GAPS[level] ?? GAPS[1]) / 2;
  const first = Math.max(0, b.passed - 1);
  for (let i = first; i < first + 4; i++) {
    const x = pipeX(i, b.dist);
    if (x > W) break;
    const c = gapY(seed, i, level);
    ctx.fillStyle = ok;
    ctx.globalAlpha = i < b.passed ? 0.55 : 1;
    ctx.fillRect(x, -2, PIPE_W, c - half + 2);
    ctx.fillRect(x, c + half, PIPE_W, H - (c + half));
    // Lips on the pipe ends.
    ctx.fillRect(x - 1.5, c - half - 5, PIPE_W + 3, 5);
    ctx.fillRect(x - 1.5, c + half, PIPE_W + 3, 5);
    ctx.globalAlpha = 1;
  }
  ctx.fillStyle = accent;
  ctx.fillRect(0, H - 1.5, W, 1.5);
  // Bird: tilts with its speed, blinks while it is a ghost.
  ctx.save();
  ctx.translate(BIRD_X, b.y);
  ctx.rotate(Math.max(-0.5, Math.min(1.1, b.vy / 160)));
  ctx.globalAlpha = b.ghost > 0 ? (Math.floor(now / 120) % 2 ? 0.35 : 0.8) : 1;
  ctx.font = `${BIRD_R * 2.6}px system-ui, "Apple Color Emoji", "Segoe UI Emoji", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.scale(-1, 1); // the emoji faces left; flip it to fly right
  ctx.fillText(b.dead ? '💫' : '🐤', 0, 0);
  ctx.restore();
}

export function KanatView({ seed, level, running, reportScore, finish }: RaceViewProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const bird = useKeptRef<Bird>('bird', init());
  const flaps = useRef(0);
  const [hud, setHud] = useState({ passed: bird.current.passed, lives: bird.current.lives, dead: bird.current.dead, started: bird.current.started });

  const flap = () => {
    if (!running || bird.current.dead) return;
    flaps.current++;
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== 'Space' && e.key !== 'ArrowUp' && e.key !== 'w') return;
      e.preventDefault();
      if (!e.repeat) flapRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const flapRef = useRef(flap);
  flapRef.current = flap;

  useEffect(() => {
    const cv = canvas.current;
    if (!cv) return;
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    let raf = 0;
    let last = performance.now();
    let acc = 0;
    const css = getComputedStyle(cv);
    const colors = { accent: css.getPropertyValue('--accent').trim() || '#ff4fa3', ok: css.getPropertyValue('--ok').trim() || '#3ddc97' };
    const loop = (now: number) => {
      const rect = cv.getBoundingClientRect();
      const px = Math.round(rect.width * canvasScale());
      if (cv.width !== px) {
        cv.width = px;
        cv.height = Math.round((px * H) / W);
      }
      if (running) {
        acc += Math.min(0.1, (now - last) / 1000);
        const before = bird.current;
        while (acc >= STEP) {
          const f = flaps.current > 0;
          if (f) flaps.current--;
          bird.current = step(bird.current, seed, level, f);
          acc -= STEP;
        }
        const b = bird.current;
        if (b.passed !== before.passed) reportScore(b.passed);
        if (b.passed !== before.passed || b.lives !== before.lives || b.dead !== before.dead || b.started !== before.started) {
          setHud({ passed: b.passed, lives: b.lives, dead: b.dead, started: b.started });
        }
        if (b.dead && !before.dead) finish();
      }
      last = now;
      draw(ctx, bird.current, seed, level, cv.width / W, now, colors);
      if (!bird.current.dead || running) raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [running, seed, level]);

  return (
    <div class="kanat">
      <div class="hh-score">
        <span>{hud.passed}</span> boru · {'❤️'.repeat(hud.lives)}
        {'🖤'.repeat(LIVES - hud.lives)}
        {hud.dead && <b class="yl-dead"> · Düştün!</b>}
      </div>
      <div
        data-fit class="kn-area"
        onPointerDown={(e) => {
          e.preventDefault();
          flap();
        }}
      >
        <canvas ref={canvas} class="kn-canvas" />
        {running && !hud.started && <div class="kn-tip">Başlamak için dokun</div>}
      </div>
      <p class="hint">Dokun, tıkla ya da Boşluk’a bas: kuş kanat çırpar. Boşluklardan geç, her boru 1 puan. 3 canın var.</p>
    </div>
  );
}
