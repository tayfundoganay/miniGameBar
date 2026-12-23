import { useEffect, useRef, useState } from 'preact/hooks';
import type { RaceViewProps } from '../../core/types';
import { burst, capture, disc, drawSparks, emojiFont, useCanvas, type Spark } from '../../games/saha/canvas';
import '../../games/saha/saha.css';
import { STEP, init, netSize, step, type Fishing } from './logic';

const W = 100;
const H = 120;
const TOP = 14;
const LEN = 100;
const X = 44;
const ICONS = ['🐟', '🐠', '🐡', '🦐', '🦑', '🦞', '🐙', '🦈'];
const yOf = (p: number) => TOP + (1 - p) * LEN;

export function BalikView({ seed, level, running, reportScore }: RaceViewProps) {
  const game = useRef<Fishing>(init());
  const acc = useRef(0);
  const hold = useRef(false);
  const sparks = useRef<Spark[]>([]);
  const [hud, setHud] = useState({ score: 0, caught: 0, last: null as Fishing['last'], n: 0 });

  useEffect(() => {
    const key = (down: boolean) => (e: KeyboardEvent) => {
      if (e.code !== 'Space' && e.key !== 'ArrowUp' && e.key !== 'w') return;
      e.preventDefault();
      hold.current = down;
    };
    const dn = key(true);
    const up = key(false);
    const off = () => (hold.current = false);
    window.addEventListener('keydown', dn);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', off);
    return () => {
      window.removeEventListener('keydown', dn);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', off);
    };
  }, []);

  const canvas = useCanvas(W, H, (ctx, now, dt) => {
    if (running) {
      acc.current += dt;
      const before = game.current;
      while (acc.current >= STEP) {
        acc.current -= STEP;
        game.current = step(game.current, seed, level, hold.current);
      }
      const f = game.current;
      if (f.n !== before.n) {
        if (f.last !== 'lost') burst(sparks.current, X, yOf(before.fish), f.last === 'perfect' ? '#ffd76e' : '#8fe3ff', 18, 45);
        if (f.score !== before.score) reportScore(f.score);
        setHud({ score: f.score, caught: f.caught, last: f.last, n: f.n });
      }
    }
    const f = game.current;
    const size = netSize(level);
    const biting = f.t >= 0;
    const on = biting && Math.abs(f.fish - f.net) <= size / 2;

    const sea = ctx.createLinearGradient(0, 0, 0, H);
    sea.addColorStop(0, '#2b7f9e');
    sea.addColorStop(0.15, '#1a5c82');
    sea.addColorStop(1, '#0a1d3c');
    ctx.fillStyle = sea;
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#ffffff14';
    for (let i = 0; i < 9; i++) {
      disc(ctx, (i * 37) % W, H - ((now / (60 + i * 9) + i * 31) % H), 0.7 + (i % 3) * 0.5);
      ctx.fill();
    }
    // Water channel with the net in it.
    ctx.fillStyle = '#04102488';
    ctx.beginPath();
    ctx.roundRect(X - 13, TOP - 2, 26, LEN + 4, 6);
    ctx.fill();
    ctx.fillStyle = on ? '#3ddc9766' : '#ffffff2e';
    ctx.strokeStyle = on ? '#6dffc0' : '#ffffff99';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.roundRect(X - 12, yOf(f.net + size / 2), 24, size * LEN, 5);
    ctx.fill();
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (biting) {
      ctx.strokeStyle = '#ffffff66';
      ctx.lineWidth = 0.4;
      ctx.beginPath();
      ctx.moveTo(X, 0);
      ctx.lineTo(X, yOf(f.fish));
      ctx.stroke();
      ctx.save();
      ctx.translate(X + (on ? 0 : Math.sin(now / 25) * 0.9), yOf(f.fish));
      ctx.rotate(Math.sin(now / 160) * 0.18);
      ctx.font = emojiFont(12);
      ctx.fillStyle = '#fff';
      ctx.fillText(ICONS[(seed + f.n) % ICONS.length], 0, 0);
      ctx.restore();
    } else {
      ctx.font = '700 6px system-ui, sans-serif';
      ctx.fillStyle = f.last === 'lost' ? '#ff9aa9' : f.last ? '#ffd76e' : '#ffffffcc';
      const text = { lost: 'Misina koptu!', perfect: 'Kusursuz! +2', caught: 'Yakaladın! +1' };
      ctx.fillText(f.last ? text[f.last] : 'Olta atılıyor…', X, 7);
    }
    // Line strength.
    const bar = LEN * f.line;
    ctx.fillStyle = '#04102499';
    ctx.beginPath();
    ctx.roundRect(74, TOP, 8, LEN, 4);
    ctx.fill();
    ctx.fillStyle = `hsl(${f.line * 130} 85% 58%)`;
    ctx.beginPath();
    ctx.roundRect(74, TOP + LEN - bar, 8, bar, 4);
    ctx.fill();
    ctx.font = emojiFont(6);
    ctx.fillStyle = '#fff';
    ctx.fillText('🎣', 78, 7);
    drawSparks(ctx, sparks.current, dt, 1);
  });

  return (
    <div class="sh">
      <div class="hh-score">
        <span>{hud.score}</span> puan · {hud.caught} balık
      </div>
      <div data-fit class="dz-canvas-area" style={{ aspectRatio: `${W} / ${H}` }}>
        <canvas
          ref={canvas}
          class="sh-canvas dz-canvas"
          onPointerDown={(e) => {
            e.preventDefault();
            capture(e);
            hold.current = true;
          }}
          onPointerUp={() => (hold.current = false)}
          onPointerCancel={() => (hold.current = false)}
          onContextMenu={(e) => e.preventDefault()}
        />
        {running && hud.n === 0 && <div class="dz-tip">Basılı tut: ağ yükselir · Bırak: iner</div>}
      </div>
      <p class="hint">Ağı balığın üstünde tut (Boşluk da olur). Bar dolunca balık senin, boşalınca misina kopar. Ağdan hiç kaçırmazsan 2 puan.</p>
    </div>
  );
}
