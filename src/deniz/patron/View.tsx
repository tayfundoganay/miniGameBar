import { useEffect, useRef, useState } from 'preact/hooks';
import type { RaceViewProps } from '../../core/types';
import { burst, capture, disc, drawSparks, emojiFont, useCanvas, worldPoint, type Spark } from '../../games/saha/canvas';
import '../../games/saha/saha.css';
import { REGIONS } from '../texts';
import { BOSS_R, BOSS_Y, COLUMN, H, SHIP_Y, STEP, W, gust, init, isStriking, phaseOf, scoreOf, step, warnShare, type Fight } from './logic';

const KEYS: Record<string, number> = { ArrowLeft: -1, a: -1, A: -1, ArrowRight: 1, d: 1, D: 1 };
const SEA = [
  ['#123a5c', '#0b2140'],
  ['#3b2050', '#140d33'],
  ['#3a4a72', '#131a38'],
];

/** Strike column, what stands in it, and the shots. */
const LOOK = [
  { strike: '#ff5d73', icon: '🦀', shot: '#8fe3ff' },
  { strike: '#c86bff', icon: '🐙', shot: '#d49bff' },
  { strike: '#ffe66e', icon: '⚡', shot: '#bfe9ff' },
];

interface Props extends RaceViewProps {
  hull: number;
  /** Lost fights against this boss so far; it gets weaker. */
  fails: number;
  region: number;
}

export function PatronView({ seed, region, hull, fails, running, reportScore, finish }: Props) {
  const fight = useRef<Fight>(init(hull, region, fails));
  const acc = useRef(0);
  const to = useRef(W / 2);
  const keys = useRef(new Set<number>());
  const sparks = useRef<Spark[]>([]);
  const shake = useRef(0);
  const [hud, setHud] = useState({ hull, phase: 0, power: false, over: '' as '' | 'won' | 'lost' });
  const boss = REGIONS[region - 1].boss;
  const look = LOOK[region - 1];

  useEffect(() => {
    const dn = (e: KeyboardEvent) => {
      if (!(e.key in KEYS)) return;
      e.preventDefault();
      keys.current.add(KEYS[e.key]);
    };
    const up = (e: KeyboardEvent) => {
      if (!(e.key in KEYS)) return;
      keys.current.delete(KEYS[e.key]);
      to.current = fight.current.x;
    };
    const blur = () => keys.current.clear();
    window.addEventListener('keydown', dn);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', blur);
    return () => {
      window.removeEventListener('keydown', dn);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', blur);
    };
  }, []);

  const canvas = useCanvas(W, H, (ctx, now, dt) => {
    if (running && !hud.over) {
      acc.current += dt;
      const before = fight.current;
      while (acc.current >= STEP) {
        acc.current -= STEP;
        const dir = [...keys.current].reduce((a, b) => a + b, 0);
        if (keys.current.size) to.current = fight.current.x + dir * 20;
        fight.current = step(fight.current, seed, region, to.current);
      }
      const f = fight.current;
      const phase = phaseOf(f);
      if (f.hull !== before.hull) {
        shake.current = 1;
        burst(sparks.current, f.x, SHIP_Y, '#ff9aa9', 16, 50);
        navigator.vibrate?.(60);
      }
      if (f.hp !== before.hp) {
        burst(sparks.current, f.boss, BOSS_Y + BOSS_R * 0.7, '#ffd76e', 4, 30);
        reportScore(scoreOf(f));
      }
      const over = f.hp <= 0 ? 'won' : f.hull <= 0 ? 'lost' : '';
      if (over === 'won') for (let i = 0; i < 4; i++) burst(sparks.current, f.boss + (i - 1.5) * 8, BOSS_Y, ['#ffd76e', '#ff9aa9', '#8fe3ff', '#ffffff'][i], 20, 70);
      if (f.hull !== hud.hull || phase !== hud.phase || f.power > 0 !== hud.power || over) setHud({ hull: f.hull, phase, power: f.power > 0, over });
      if (over) finish();
    }
    const f = fight.current;
    shake.current = Math.max(0, shake.current - dt * 3);
    ctx.save();
    ctx.translate(Math.sin(now / 15) * shake.current * 1.5, 0);
    const sea = ctx.createLinearGradient(0, 0, 0, H);
    sea.addColorStop(0, SEA[region - 1][0]);
    sea.addColorStop(1, SEA[region - 1][1]);
    ctx.fillStyle = sea;
    ctx.fillRect(-3, 0, W + 6, H);
    ctx.strokeStyle = '#ffffff12';
    ctx.lineWidth = 0.7;
    for (let y = 0; y < 9; y++) {
      const yy = ((y * 16 + now / 90) % (H + 10)) - 5;
      ctx.beginPath();
      for (let x = -4; x <= W + 4; x += 4) ctx.lineTo(x, yy + Math.sin(x / 7 + y * 2) * 1.3);
      ctx.stroke();
    }
    const wind = gust(f.t, seed, region);
    if (wind.dir && f.hp > 0) {
      // Streaks show where it blows; before that, only the arrows blink.
      ctx.strokeStyle = wind.on ? '#ffffff55' : '#ffffff20';
      ctx.lineWidth = 0.8;
      for (let i = 0; i < 12; i++) {
        const x = ((((i * 37 + (wind.dir * now) / (wind.on ? 9 : 30)) % 130) + 130) % 130) - 15;
        const y = 44 + ((i * 29) % 82);
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + 13, y);
        ctx.stroke();
      }
      ctx.font = '800 9px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = wind.on || Math.floor(now / 130) % 2 ? '#ffffffd0' : '#ffffff50';
      ctx.fillText(wind.dir > 0 ? '»»»' : '«««', wind.dir > 0 ? 88 : 12, 46);
    }
    for (const s of f.strikes) {
      const left = s.x - COLUMN / 2;
      if (isStriking(s)) {
        ctx.fillStyle = look.strike;
        ctx.fillRect(left, 0, COLUMN, H);
        ctx.font = emojiFont(COLUMN * 0.95);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        for (let y = 50; y < H; y += 24) ctx.fillText(look.icon, s.x, y);
      } else {
        const w = warnShare(s);
        ctx.fillStyle = `rgba(255, 93, 115, ${0.12 + 0.3 * w})`;
        ctx.fillRect(left, 0, COLUMN, H);
        ctx.fillRect(left, H * (1 - w), COLUMN, H * w);
        ctx.font = '800 9px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = Math.floor(now / 110) % 2 ? '#fff' : '#ff9aa9';
        ctx.fillText('!', s.x, SHIP_Y - 14);
      }
    }
    // Boss
    if (f.hp > 0) {
      ctx.save();
      ctx.translate(f.boss, BOSS_Y + Math.sin(now / 300) * 1.2);
      if (f.flash > 0) {
        ctx.fillStyle = '#ffffff40';
        disc(ctx, 0, 0, BOSS_R + 2);
        ctx.fill();
        ctx.scale(1.06, 0.95);
      }
      ctx.rotate(Math.sin(now / 420) * 0.08);
      ctx.font = emojiFont(BOSS_R * 2);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#fff';
      ctx.fillText(boss.icon, 0, 0);
      ctx.restore();
    }
    // Health, with a mark between phases.
    ctx.fillStyle = '#0007';
    ctx.fillRect(6, 4, W - 12, 3.4);
    ctx.fillStyle = ['#ffd76e', '#ff9d5c', '#ff5d73'][phaseOf(f)];
    ctx.fillRect(6, 4, (W - 12) * (f.hp / (f.phaseHp * 3)), 3.4);
    ctx.fillStyle = '#fff';
    for (const k of [1, 2]) ctx.fillRect(6 + ((W - 12) * k) / 3 - 0.3, 3.4, 0.6, 4.6);

    ctx.fillStyle = '#ffe9b0';
    for (const b of f.balls) {
      disc(ctx, b.x, b.y, 1.2);
      ctx.fill();
    }
    for (const s of f.shots) {
      ctx.fillStyle = look.shot;
      disc(ctx, s.x, s.y, 2.6);
      ctx.fill();
      ctx.fillStyle = '#ffffffb0';
      disc(ctx, s.x - 0.8, s.y - 0.8, 0.8);
      ctx.fill();
    }
    if (f.crate) {
      ctx.font = emojiFont(9);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#ffd76e55';
      disc(ctx, f.crate.x, f.crate.y, 7 + Math.sin(now / 120));
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.fillText('📦', f.crate.x, f.crate.y);
    }
    // Ship, seen from behind.
    if (f.hull > 0) {
      ctx.save();
      ctx.translate(f.x, SHIP_Y + Math.sin(now / 260) * 0.6);
      ctx.globalAlpha = f.safe > 0 && Math.floor(now / 90) % 2 ? 0.35 : 1;
      if (f.power > 0) {
        ctx.strokeStyle = '#ffd76e';
        ctx.lineWidth = 0.6;
        disc(ctx, 0, -2, 9);
        ctx.stroke();
      }
      ctx.fillStyle = '#f6efe0';
      ctx.beginPath();
      ctx.moveTo(0, -11);
      ctx.quadraticCurveTo(6.5, -6, 5, -1);
      ctx.lineTo(-5, -1);
      ctx.quadraticCurveTo(-6.5, -6, 0, -11);
      ctx.fill();
      ctx.fillStyle = '#a5623a';
      ctx.beginPath();
      ctx.moveTo(-6.5, -0.5);
      ctx.lineTo(6.5, -0.5);
      ctx.lineTo(4.4, 5);
      ctx.lineTo(-4.4, 5);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#ffc93c';
      ctx.fillRect(-6.5, -0.5, 13, 1);
      ctx.restore();
    }
    drawSparks(ctx, sparks.current, dt, 0.9);
    if (f.calm > 0 && f.hp > 0) {
      ctx.globalAlpha = Math.min(1, f.calm);
      ctx.font = '800 8px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ffd76e';
      ctx.fillText(phaseOf(f) === 1 ? '2. aşama!' : 'Son aşama!', W / 2, 62);
    }
    ctx.restore();
  });

  const steer = (e: PointerEvent) => {
    const el = e.currentTarget as HTMLElement;
    to.current = worldPoint(e, el, W, H)[0];
  };

  return (
    <div class="sh">
      <div class="hh-score">
        {'❤️'.repeat(hud.hull)}
        {'🖤'.repeat(Math.max(0, hull - hud.hull))} · Aşama {hud.phase + 1}/3{hud.power && ' · ⚡'}
      </div>
      <div data-fit class="dz-canvas-area" style={{ aspectRatio: `${W} / ${H}` }}>
        <canvas
          ref={canvas}
          class="sh-canvas dz-canvas"
          onPointerDown={(e) => {
            e.preventDefault();
            capture(e);
            steer(e);
          }}
          onPointerMove={(e) => (e.pointerType === 'mouse' || e.buttons > 0) && steer(e)}
          onContextMenu={(e) => e.preventDefault()}
        />
      </div>
      <p class="hint">Gemin kendi ateş eder, sen sadece sürersin: parmağını kaydır, fareyi gezdir ya da ← → kullan. Kızaran sütundan kaç, 📦 sandığı kap: ⚡ üçlü top verir.{region === 3 && ' Rüzgâr toplarını büker, oklara bak.'}</p>
    </div>
  );
}
