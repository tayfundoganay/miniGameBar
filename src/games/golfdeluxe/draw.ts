import { arrow, disc, emojiFont } from '../saha/canvas';
import { H, W, type DeluxeCourse, type Point, type Rect, type ThemeId } from './courses';
import { BOX_R, HOLE_R, HUB_R, MILL_THICK, PORTAL_R, WELL_CORE, armsAt, holeAt, sway } from './physics';

/** All canvas drawing of Mini Golf Deluxe that does not depend on the players. */

interface Theme {
  name: string;
  ground: [string, string];
  /** Small ground details and their colors. */
  specks: string[];
  water: [string, string];
  wall: [string, string, string];
  sand: [string, string];
}

export const THEMES: Record<ThemeId, Theme> = {
  bahce: { name: '🌷 Bahçe', ground: ['#2f9e5b', '#38ad66'], specks: ['#ffd84d', '#ff8fc0', '#ffffff', '#258049'], water: ['#2b86d9', '#ffffff66'], wall: ['#b27a50', '#d39a6b', '#6d452b'], sand: ['#e9cf8d', '#c9a95d'] },
  col: { name: '🏜️ Çöl', ground: ['#d99a4e', '#e2a75c'], specks: ['#b97a35', '#f3cd8f', '#7d9a45'], water: ['#1fa3a8', '#ffffff66'], wall: ['#a4532f', '#cc7446', '#66301a'], sand: ['#f6e0a6', '#d2b06a'] },
  buz: { name: '❄️ Buzul', ground: ['#a9cfe4', '#b8daeb'], specks: ['#ffffff', '#8fbdd8'], water: ['#175a94', '#bfe6ff66'], wall: ['#4f86b3', '#86b9de', '#2b5579'], sand: ['#f4f9fc', '#c9dce8'] },
  lav: { name: '🌋 Yanardağ', ground: ['#4a3a44', '#53424d'], specks: ['#352831', '#6b5562', '#8a4a3a'], water: ['#e8501e', '#ffd34d99'], wall: ['#2b2230', '#5a4a63', '#120d15'], sand: ['#8a7a72', '#6d5f58'] },
  uzay: { name: '🪐 Uzay', ground: ['#241c4d', '#2a2158'], specks: ['#ffffff', '#b9a8ff', '#7fd8ff', '#ffe9a8'], water: ['#07040f', '#8a6bff66'], wall: ['#5b57a8', '#8d88e0', '#2c2963'], sand: ['#6b5f9e', '#51467e'] },
};

const PORTAL_COLORS = ['#ff9d2e', '#35c8ff', '#7dff6b'];

function block(ctx: CanvasRenderingContext2D, [x, y, w, h]: Rect, [face, light, dark]: Theme['wall']) {
  ctx.fillStyle = '#0004';
  ctx.beginPath();
  ctx.roundRect(x + 1, y + 1.8, w, h, 1);
  ctx.fill();
  ctx.fillStyle = dark;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 1);
  ctx.fill();
  ctx.fillStyle = face;
  ctx.beginPath();
  ctx.roundRect(x, y, w, Math.max(1, h - 1.3), 1);
  ctx.fill();
  ctx.fillStyle = light;
  ctx.fillRect(x + 0.6, y + 0.4, Math.max(0, w - 1.2), Math.min(1, h / 3));
}

/** Everything that never moves; the view keeps it as a picture. */
export function drawStatic(ctx: CanvasRenderingContext2D, c: DeluxeCourse) {
  const th = THEMES[c.theme];
  ctx.fillStyle = th.ground[0];
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = th.ground[1];
  if (c.theme !== 'uzay') for (let y = 0; y < 14; y++) for (let x = y % 2; x < 10; x += 2) ctx.fillRect(x * 10, y * 10, 10, 10);
  // Specks at fixed pseudo-random places.
  for (let i = 0; i < 90; i++) {
    const x = (i * 61.8 + 7) % W;
    const y = (i * 37.7 + (i % 7) * 11) % H;
    ctx.fillStyle = th.specks[i % th.specks.length];
    ctx.globalAlpha = 0.55;
    if (c.theme === 'bahce' && i % 4 < 3) {
      for (let k = 0; k < 4; k++) disc(ctx, x + [0.6, -0.6, 0, 0][k], y + [0, 0, 0.6, -0.6][k], 0.45), ctx.fill();
    } else {
      disc(ctx, x, y, c.theme === 'uzay' ? 0.2 + (i % 5) * 0.09 : 0.35 + (i % 3) * 0.2);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
  for (const r of c.ice ?? []) {
    ctx.fillStyle = c.theme === 'buz' ? '#e3f6ff' : '#cfefff';
    ctx.beginPath();
    ctx.roundRect(...r, 4);
    ctx.fill();
    ctx.save();
    ctx.clip();
    ctx.strokeStyle = '#8ecbea88';
    ctx.lineWidth = 1.2;
    for (let i = -r[3]; i < r[2]; i += 13) {
      ctx.beginPath();
      ctx.moveTo(r[0] + i, r[1] + r[3]);
      ctx.lineTo(r[0] + i + r[3] * 0.6, r[1]);
      ctx.stroke();
    }
    ctx.restore();
  }
  for (const [x, y, w, h] of c.sand ?? []) {
    ctx.fillStyle = th.sand[0];
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 3);
    ctx.fill();
    ctx.fillStyle = th.sand[1];
    for (let i = 0; i < (w * h) / 30; i++) ctx.fillRect(x + 2 + ((i * 37) % (w - 4)), y + 2 + ((i * 23) % (h - 4)), 0.7, 0.7);
  }
  for (const [x, y, w, h] of c.water ?? []) {
    ctx.fillStyle = '#0005';
    ctx.beginPath();
    ctx.roundRect(x - 0.8, y - 0.8, w + 1.6, h + 1.6, 2.5);
    ctx.fill();
    ctx.fillStyle = th.water[0];
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 2);
    ctx.fill();
  }
  for (const { r } of c.boost ?? []) {
    ctx.fillStyle = '#0005';
    ctx.beginPath();
    ctx.roundRect(...r, 2);
    ctx.fill();
  }
  for (const { r, d } of c.ramps ?? []) {
    const [x, y, w, h] = r;
    const g = ctx.createLinearGradient(x + w / 2 - (d[0] * w) / 2, y + h / 2 - (d[1] * h) / 2, x + w / 2 + (d[0] * w) / 2, y + h / 2 + (d[1] * h) / 2);
    g.addColorStop(0, '#7a4a12');
    g.addColorStop(1, '#ffc94d');
    ctx.fillStyle = '#0004';
    ctx.fillRect(x + 1, y + 1.5, w, h);
    ctx.fillStyle = g;
    ctx.fillRect(x, y, w, h);
    for (const k of [-1, 0, 1]) arrow(ctx, x + w / 2 + k * w * 0.28 - d[0] * 2.5, y + h / 2 - d[1] * 2.5, d[0] * 5, d[1] * 5, '#fff', 0.9);
  }
  // Tee mat.
  ctx.fillStyle = '#0003';
  ctx.beginPath();
  ctx.roundRect(c.start[0] - 6, c.start[1] - 4, 12, 8, 2);
  ctx.fill();
  if (c.roam) {
    ctx.strokeStyle = '#0004';
    ctx.lineWidth = HOLE_R * 2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(...c.hole);
    ctx.lineTo(c.hole[0] + c.roam.d[0], c.hole[1] + c.roam.d[1]);
    ctx.stroke();
    ctx.lineCap = 'butt';
  }
  for (const r of c.walls ?? []) block(ctx, r, th.wall);
  for (const [x, y, r] of c.bumps ?? []) {
    disc(ctx, x + 0.8, y + 1.5, r);
    ctx.fillStyle = '#0004';
    ctx.fill();
    for (const [k, color] of [[1, '#d92f86'], [0.82, '#ff62b0'], [0.45, '#ffd0e6']] as const) {
      disc(ctx, x, y, r * k);
      ctx.fillStyle = color;
      ctx.fill();
    }
  }
}

/** Moving parts below the balls. `t` is the hole's clock in seconds. */
export function drawMoving(ctx: CanvasRenderingContext2D, c: DeluxeCourse, t: number, gemOn: (i: number) => boolean, boxOn: (i: number) => boolean) {
  const th = THEMES[c.theme];
  for (const [x, y, w, h] of c.water ?? []) {
    ctx.strokeStyle = th.water[1];
    ctx.lineWidth = 0.7;
    for (let i = 4; i < h - 2; i += 7) {
      const s = Math.sin(t * 1.4 + i) * w * 0.09;
      ctx.beginPath();
      ctx.moveTo(x + w * 0.3 + s, y + i);
      ctx.quadraticCurveTo(x + w * 0.5 + s, y + i - 1.6, x + w * 0.68 + s, y + i);
      ctx.stroke();
    }
  }
  for (const { r, d } of c.boost ?? []) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(...r);
    ctx.clip();
    const shift = (((t * 25) % 10) + 10) % 10;
    const n = Math.ceil((Math.abs(d[0]) ? r[2] : r[3]) / 10) + 1;
    const cx = r[0] + r[2] / 2;
    const cy = r[1] + r[3] / 2;
    for (let i = -n; i <= n; i++) arrow(ctx, cx + d[0] * (i * 10 + shift), cy + d[1] * (i * 10 + shift), d[0] * 6, d[1] * 6, '#ffe27a', 1.3);
    ctx.restore();
  }
  for (const [x, y, reach] of c.wells ?? []) {
    const g = ctx.createRadialGradient(x, y, WELL_CORE, x, y, reach);
    g.addColorStop(0, '#000000f0');
    g.addColorStop(0.35, '#7a35d855');
    g.addColorStop(1, '#7a35d800');
    ctx.fillStyle = g;
    disc(ctx, x, y, reach);
    ctx.fill();
    ctx.lineWidth = 0.8;
    for (let k = 0; k < 3; k++) {
      ctx.strokeStyle = ['#ffb65c', '#d98bff', '#8fd0ff'][k];
      ctx.globalAlpha = 0.6;
      ctx.beginPath();
      for (let i = 0; i <= 22; i++) {
        const a = t * 1.6 + (k * Math.PI * 2) / 3 - i * 0.16;
        const r = WELL_CORE + (reach * 0.62 * i) / 22;
        ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
      }
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    disc(ctx, x, y, WELL_CORE);
    ctx.fillStyle = '#000';
    ctx.fill();
    ctx.strokeStyle = '#ffcf8a';
    ctx.stroke();
  }
  (c.portals ?? []).forEach((pair, i) => {
    const color = PORTAL_COLORS[i % PORTAL_COLORS.length];
    for (const [x, y] of pair) {
      disc(ctx, x, y, PORTAL_R);
      ctx.fillStyle = '#0a0618';
      ctx.fill();
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.lineWidth = 0.8;
      for (let k = 0; k < 3; k++) {
        const a = -t * 3 + (k * Math.PI * 2) / 3;
        ctx.beginPath();
        ctx.arc(x, y, PORTAL_R * 0.58, a, a + 1.3);
        ctx.stroke();
      }
    }
  });
  const [hx, hy] = holeAt(c, t);
  disc(ctx, hx, hy, HOLE_R + 0.5);
  ctx.fillStyle = '#fff9';
  ctx.fill();
  disc(ctx, hx, hy, HOLE_R);
  ctx.fillStyle = '#0a0f12';
  ctx.fill();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  c.gems.forEach(([x, y], i) => {
    if (!gemOn(i)) return;
    ctx.font = emojiFont(6.4);
    ctx.fillStyle = '#fff';
    ctx.fillText('💎', x, y + Math.sin(t * 3 + i * 2) * 0.7);
  });
  c.boxes.forEach(([x, y], i) => {
    if (!boxOn(i)) return;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.sin(t * 2 + i) * 0.14);
    const s = BOX_R * 0.72;
    ctx.fillStyle = '#0004';
    ctx.fillRect(-s + 0.8, -s + 1.4, s * 2, s * 2);
    ctx.fillStyle = '#ffb52e';
    ctx.beginPath();
    ctx.roundRect(-s, -s, s * 2, s * 2, 1.4);
    ctx.fill();
    ctx.strokeStyle = '#fff3c4';
    ctx.lineWidth = 0.7;
    ctx.stroke();
    ctx.fillStyle = '#5a3200';
    ctx.font = '900 6.4px system-ui, sans-serif';
    ctx.fillText('?', 0, 0.5);
    ctx.restore();
  });
  for (const s of c.sliders ?? []) {
    const [p] = sway(t, s.period);
    // Rail, so everyone sees where the block will go.
    ctx.strokeStyle = '#fff3';
    ctx.lineWidth = 0.8;
    ctx.setLineDash([2, 2]);
    ctx.beginPath();
    ctx.moveTo(s.r[0] + s.r[2] / 2, s.r[1] + s.r[3] / 2);
    ctx.lineTo(s.r[0] + s.r[2] / 2 + s.d[0], s.r[1] + s.r[3] / 2 + s.d[1]);
    ctx.stroke();
    ctx.setLineDash([]);
    block(ctx, [s.r[0] + s.d[0] * p, s.r[1] + s.d[1] * p, s.r[2], s.r[3]], ['#e2483d', '#ff8a7a', '#8d1f18']);
  }
  for (const m of c.mills ?? []) {
    const arms = armsAt(m, t);
    ctx.lineCap = 'round';
    for (const [color, w, off] of [['#0004', MILL_THICK * 2, 1.4], ['#f5efe2', MILL_THICK * 2, 0], ['#e2483d', MILL_THICK * 0.8, 0]] as const) {
      ctx.strokeStyle = color;
      ctx.lineWidth = w;
      for (const [dx, dy] of arms) {
        ctx.beginPath();
        ctx.moveTo(m.x + off * 0.6, m.y + off);
        ctx.lineTo(m.x + dx * m.len + off * 0.6, m.y + dy * m.len + off);
        ctx.stroke();
      }
    }
    ctx.lineCap = 'butt';
    disc(ctx, m.x, m.y, HUB_R);
    ctx.fillStyle = '#ffd34d';
    ctx.fill();
    ctx.strokeStyle = '#8a5a00';
    ctx.lineWidth = 0.6;
    ctx.stroke();
  }
}

export function drawFlag(ctx: CanvasRenderingContext2D, [x, y]: Point, t: number, golden: boolean) {
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x, y - 15);
  ctx.stroke();
  ctx.fillStyle = golden ? '#ffd34d' : '#ff5d73';
  ctx.beginPath();
  ctx.moveTo(x, y - 15);
  ctx.lineTo(x + 9, y - 12 + Math.sin(t * 4) * 0.7);
  ctx.lineTo(x, y - 9.4);
  ctx.fill();
}

/** One ball at height `z` (0-1), with its shadow. */
export function drawBall(ctx: CanvasRenderingContext2D, x: number, y: number, z: number, o: { r: number; color: string; skin: string; mine: boolean; ghost: boolean; spin: number }) {
  const r = o.r * (1 + z * 0.8);
  disc(ctx, x + 0.5 + z * 3, y + 0.9 + z * 6, o.r);
  ctx.fillStyle = '#0005';
  ctx.fill();
  const alpha = ctx.globalAlpha;
  if (o.ghost) ctx.globalAlpha = alpha * 0.5;
  disc(ctx, x, y, r);
  ctx.fillStyle = o.color;
  ctx.fill();
  if (o.skin) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(o.spin);
    ctx.font = emojiFont(r * 1.7);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fff';
    ctx.fillText(o.skin, 0, r * 0.12);
    ctx.restore();
  } else {
    disc(ctx, x - r * 0.3, y - r * 0.35, r * 0.28);
    ctx.fillStyle = '#ffffffb0';
    ctx.fill();
  }
  disc(ctx, x, y, r);
  ctx.lineWidth = o.mine ? 0.9 : 0.5;
  ctx.strokeStyle = o.skin ? o.color : o.mine ? '#fff' : '#0008';
  ctx.stroke();
  if (o.mine && o.skin) {
    disc(ctx, x, y, r + 0.6);
    ctx.lineWidth = 0.5;
    ctx.strokeStyle = '#fff';
    ctx.stroke();
  }
  ctx.globalAlpha = alpha;
}

/** Thick fog with a small clear spot around the ball. */
export function drawFog(ctx: CanvasRenderingContext2D, x: number, y: number, t: number) {
  const g = ctx.createRadialGradient(x, y, 12, x, y, 30);
  g.addColorStop(0, '#c9d3de00');
  g.addColorStop(1, '#c9d3def5');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#ffffff30';
  for (let i = 0; i < 9; i++) {
    const cx = ((i * 41 + t * (3 + (i % 3))) % 140) - 20;
    const cy = (i * 17) % H;
    if (Math.hypot(cx - x, cy - y) > 34) disc(ctx, cx, cy, 12 + (i % 4) * 3), ctx.fill();
  }
}

