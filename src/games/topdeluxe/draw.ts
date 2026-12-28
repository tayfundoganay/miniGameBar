import { TEAMS } from '../../core/teams';
import { disc, emojiFont } from '../saha/canvas';
import type { ModeId } from './modes';
import { CELL, COLS, H, HOLE_R, PORTAL_R, SEA, W, topAt, type Cannon } from './physics';

/** All canvas drawing of Top Savaşı Deluxe that does not depend on the turn. World y points up; `sy` flips it. */

export const sy = (y: number) => H - y;

interface Look {
  sky: [string, string];
  /** Faces of ground cubes. */
  ground: string[];
  /** Top layer, and how many cubes deep it is. */
  cap: string[];
  capDepth: number;
  /** The solid side of a block, to the lower right. */
  side: string;
}

const LOOKS: Record<ModeId, Look> = {
  tepeler: { sky: ['#6fb7ea', '#cdeafa'], ground: ['#9a6b43', '#a27249', '#92643d'], cap: ['#6cc05a', '#76cb63'], capDepth: 2, side: '#4d3420' },
  adalar: { sky: ['#4fb3dc', '#d6f3f5'], ground: ['#d9b36c', '#e0bb76', '#d1aa61'], cap: ['#62bd68', '#6cc872'], capDepth: 1, side: '#8a6a35' },
  kale: { sky: ['#e58f6a', '#f8d9a0'], ground: ['#7d6a52', '#86735a', '#75624b'], cap: ['#8fae58', '#98b862'], capDepth: 1, side: '#443828' },
  yanardag: { sky: ['#3b2231', '#a8483a'], ground: ['#5b4a55', '#63515d', '#53434d'], cap: ['#7a5f63', '#84686c'], capDepth: 1, side: '#2a1f28' },
  buzul: { sky: ['#5d8fc4', '#d7ecf9'], ground: ['#8fc1e3', '#9accea', '#86b8db'], cap: ['#f2faff', '#ffffff'], capDepth: 2, side: '#4a7ba3' },
  magara: { sky: ['#1a1430', '#2c2350'], ground: ['#5a4a7d', '#625287', '#524374'], cap: ['#7a66a6', '#836fb0'], capDepth: 1, side: '#2b2145' },
  portal: { sky: ['#1f3f52', '#4f9c94'], ground: ['#4d7a6d', '#558476', '#467064'], cap: ['#a2d977', '#acdf83'], capDepth: 1, side: '#24423a' },
  uzay: { sky: ['#0b0a1f', '#241c4d'], ground: ['#8a86a8', '#9490b2', '#807c9e'], cap: ['#b9b5d2', '#c3bfdb'], capDepth: 1, side: '#46426a' },
};
const ROCK = ['#59616f', '#626a79'];
const BRICK = ['#c9785a', '#d38464', '#bd6e51'];

/** The same "random" number for a cube on every frame. */
const grain = (c: number, r: number) => (Math.imul(c * 73 + 11, 0x9e3779b1) ^ Math.imul(r * 151 + 5, 0x85ebca6b)) >>> 0;

export function drawSky(ctx: CanvasRenderingContext2D, mode: ModeId) {
  const look = LOOKS[mode];
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, look.sky[0]);
  g.addColorStop(1, look.sky[1]);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  if (mode === 'uzay' || mode === 'yanardag') {
    for (let i = 0; i < 70; i++) {
      const n = grain(i, 3);
      ctx.globalAlpha = 0.3 + (n % 7) / 10;
      ctx.fillStyle = mode === 'uzay' ? '#ffffff' : '#ff9d5c';
      const s = 0.4 + (n % 3) * 0.3;
      ctx.fillRect(n % W, (n >>> 8) % H, s, s);
    }
    ctx.globalAlpha = 1;
  } else if (mode === 'magara') {
    for (let i = 0; i < 26; i++) {
      const n = grain(i, 9);
      ctx.globalAlpha = 0.35;
      ctx.fillStyle = ['#7fe3ff', '#ff9ff0', '#b4ff9f'][n % 3];
      ctx.fillRect(n % W, 25 + ((n >>> 8) % 50), 1.2, 1.2);
    }
    ctx.globalAlpha = 1;
  } else {
    // Block clouds.
    ctx.fillStyle = '#ffffff66';
    for (let i = 0; i < 5; i++) {
      const n = grain(i, 17);
      const x = (n % 40) + i * 40 - 10;
      const y = 6 + ((n >>> 7) % 22);
      ctx.fillRect(x, y, 16, 4);
      ctx.fillRect(x + 4, y - 3, 8, 3);
    }
  }
}

/** Every cube of the map. The view keeps the result as a picture until the map changes. */
export function drawBlocks(ctx: CanvasRenderingContext2D, mode: ModeId, cols: string[]) {
  const look = LOOKS[mode];
  const has = (c: number, r: number) => (cols[c]?.[r] ?? '.') !== '.';
  // Solid sides first: only the free edges stay visible under the faces.
  ctx.fillStyle = look.side;
  for (let c = 0; c < COLS; c++)
    for (let r = 0; r < cols[c].length; r++) if (has(c, r) && (!has(c + 1, r) || !has(c, r - 1) || !has(c + 1, r - 1))) ctx.fillRect(c * CELL + 0.8, sy((r + 1) * CELL) + 0.8, CELL, CELL);
  for (let c = 0; c < COLS; c++) {
    for (let r = 0; r < cols[c].length; r++) {
      const cell = cols[c][r];
      if (cell === '.') continue;
      const n = grain(c, r);
      let face: string;
      if (cell === 'r') face = ROCK[n % ROCK.length];
      else if (cell === 'b') face = BRICK[n % BRICK.length];
      else {
        let cap = false;
        for (let k = 1; k <= look.capDepth; k++) if (!has(c, r + k)) cap = true;
        // The roof of the cave has no top: its lowest cubes shine instead.
        if (mode === 'magara' && !has(c, r - 1) && r > 0) cap = true;
        if (mode === 'magara' && r === cols[c].length - 1 && r > 40) cap = false;
        const list = cap ? look.cap : look.ground;
        face = list[n % list.length];
      }
      const x = c * CELL;
      const y = sy((r + 1) * CELL);
      ctx.fillStyle = face;
      // A hair wider than the cube, or gaps show between neighbours.
      ctx.fillRect(x, y, CELL + 0.06, CELL + 0.06);
      if (!has(c, r + 1)) {
        ctx.fillStyle = '#ffffff40';
        ctx.fillRect(x, y, CELL + 0.06, 0.45);
      }
      if (cell !== 'd') {
        ctx.fillStyle = '#0000002e';
        ctx.fillRect(x, y + CELL - 0.3, CELL, 0.3);
        ctx.fillRect(x + (r % 2 ? 0 : 1), y, 0.3, CELL);
      }
    }
  }
  if (mode === 'magara')
    for (let c = 3; c < COLS; c += 9) {
      // Crystals on the cave floor.
      const top = cols[c].indexOf('.');
      if (top < 1) continue;
      ctx.fillStyle = ['#7fe3ff', '#ff9ff0', '#b4ff9f'][grain(c, 1) % 3];
      ctx.fillRect(c * CELL + 0.4, sy(top * CELL + 1.6), 1.2, 1.6);
    }
}

export function drawSea(ctx: CanvasRenderingContext2D, t: number) {
  ctx.fillStyle = '#1f86c8b0';
  ctx.fillRect(0, sy(SEA), W, SEA);
  ctx.fillStyle = '#ffffff80';
  for (let x = 0; x < W; x += 8) ctx.fillRect(x + Math.sin(t / 900 + x) * 1.5, sy(SEA) + (x % 16 ? 0 : 0.8), 4, 0.6);
}

export function drawVolcano(ctx: CanvasRenderingContext2D, cols: string[], t: number, angry: boolean) {
  const top = topAt(cols, W / 2);
  ctx.fillStyle = Math.sin(t / 200) > 0 ? '#ff8a2a' : '#ffb02e';
  ctx.fillRect(W / 2 - 4, sy(top) - 0.6, 8, 1.6);
  for (let i = 0; i < (angry ? 9 : 4); i++) {
    const k = (t / 1600 + i / (angry ? 9 : 4)) % 1;
    ctx.globalAlpha = (1 - k) * 0.6;
    ctx.fillStyle = angry && i % 2 ? '#ff7a2a' : '#8d7f88';
    const s = 2 + k * 5;
    ctx.fillRect(W / 2 - s / 2 + Math.sin(i * 2.4 + t / 900) * 5 * k, sy(top) - 4 - k * 26, s, s);
  }
  ctx.globalAlpha = 1;
}

export function drawMarks(ctx: CanvasRenderingContext2D, cols: string[], marks: number[], t: number) {
  for (const x of marks) {
    const y = sy(topAt(cols, x));
    ctx.fillStyle = `rgba(255, 90, 40, ${0.18 + 0.1 * Math.sin(t / 180)})`;
    ctx.fillRect(x - 5, 0, 10, y);
    ctx.font = emojiFont(6);
    ctx.fillText('⚠️', x, y - 17);
  }
}

export function drawPortals(ctx: CanvasRenderingContext2D, portals: [number, number][], t: number) {
  portals.forEach(([x, y], i) => {
    ctx.save();
    ctx.translate(x, sy(y));
    ctx.rotate((i ? -1 : 1) * (t / 1100));
    ctx.fillStyle = i ? '#35c8ff44' : '#ff9d2e44';
    ctx.fillRect(-PORTAL_R * 0.75, -PORTAL_R * 0.75, PORTAL_R * 1.5, PORTAL_R * 1.5);
    ctx.fillStyle = i ? '#35c8ff' : '#ff9d2e';
    for (let k = 0; k < 8; k++) {
      ctx.rotate(Math.PI / 4);
      ctx.fillRect(PORTAL_R - 1.3, -1.3, 2.4, 2.6);
    }
    ctx.restore();
  });
}

export function drawHole(ctx: CanvasRenderingContext2D, [x, y]: [number, number], t: number) {
  ctx.save();
  ctx.translate(x, sy(y));
  for (let ring = 3; ring > 0; ring--) {
    ctx.save();
    ctx.rotate(t / (500 + ring * 350));
    ctx.fillStyle = ['#ffd34d', '#c06bff', '#5a4bd6'][ring - 1];
    ctx.globalAlpha = 0.8 - ring * 0.17;
    for (let k = 0; k < 6 + ring * 2; k++) {
      ctx.rotate((Math.PI * 2) / (6 + ring * 2));
      ctx.fillRect(HOLE_R + ring * 2.2, -0.7, 1.4, 1.4);
    }
    ctx.restore();
  }
  disc(ctx, 0, 0, HOLE_R + 0.8);
  ctx.fillStyle = '#000';
  ctx.fill();
  ctx.strokeStyle = '#ffd34d';
  ctx.lineWidth = 0.6;
  ctx.stroke();
  ctx.restore();
}

export function drawCrate(ctx: CanvasRenderingContext2D, x: number, y: number, icon: string) {
  const top = sy(y) - 6;
  ctx.fillStyle = '#6b4520';
  ctx.fillRect(x - 3 + 0.8, top + 0.8, 6, 6);
  ctx.fillStyle = '#d39a4f';
  ctx.fillRect(x - 3, top, 6, 6);
  ctx.fillStyle = '#efbd74';
  ctx.fillRect(x - 3, top, 6, 0.8);
  ctx.font = emojiFont(4.2);
  ctx.fillText(icon, x, top + 3.3);
}

/** A cannon made of blocks in its team's color. */
export function drawCannon(ctx: CanvasRenderingContext2D, c: Cannon, angle: number, o: { me: boolean; turn: boolean; t: number }) {
  const color = TEAMS[c.team].color;
  const y = sy(c.y);
  const dir = c.team === 0 ? 1 : -1;
  ctx.save();
  ctx.translate(c.x, y - 3);
  ctx.save();
  ctx.scale(dir, 1);
  ctx.rotate((-angle * Math.PI) / 180);
  ctx.fillStyle = '#1b1d26';
  ctx.fillRect(0, -1.1, 6.4, 2.6);
  ctx.fillStyle = '#4b5163';
  ctx.fillRect(0, -1.3, 6.2, 2.1);
  ctx.fillStyle = color;
  ctx.fillRect(4.9, -1.6, 1.5, 2.8);
  ctx.restore();
  ctx.fillStyle = `color-mix(in srgb, ${color} 55%, #000)`;
  ctx.fillRect(-2.9, -1.4, 6.4, 4.4);
  ctx.fillStyle = color;
  ctx.fillRect(-3.4, -1.9, 6.2, 4);
  ctx.fillStyle = '#ffffff66';
  ctx.fillRect(-3.4, -1.9, 6.2, 0.7);
  ctx.fillStyle = '#1b1d26';
  ctx.fillRect(-3.2, 1.5, 2.1, 1.5);
  ctx.fillRect(0.6, 1.5, 2.1, 1.5);
  if (o.me) {
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 0.5;
    ctx.strokeRect(-3.9, -2.4, 7.4, 5.4);
  }
  ctx.restore();
  if (o.turn) {
    const top = y - 21 + Math.sin(o.t / 220) * 0.9;
    ctx.fillStyle = '#ffcf5e';
    ctx.beginPath();
    ctx.moveTo(c.x - 2.4, top);
    ctx.lineTo(c.x + 2.4, top);
    ctx.lineTo(c.x, top + 2.8);
    ctx.fill();
  }
}

export function drawHealth(ctx: CanvasRenderingContext2D, c: Cannon, hp: number, name: string, o: { mine: boolean; up: boolean }) {
  const y = sy(c.y);
  const share = hp / c.max;
  ctx.fillStyle = '#000a';
  ctx.fillRect(c.x - 5.3, y - 10.3, 10.6, 2.1);
  ctx.fillStyle = share > 0.5 ? '#3ddc97' : share > 0.25 ? '#ffc93c' : '#ff5d73';
  ctx.fillRect(c.x - 5, y - 10, 10 * share, 1.5);
  ctx.font = `700 ${emojiFont(4.4)}`;
  ctx.lineWidth = 1;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#000b';
  ctx.fillStyle = o.mine ? '#ffcf5e' : '#fff';
  const ty = y - (o.up ? 17.4 : 13);
  ctx.strokeText(name, c.x, ty);
  ctx.fillText(name, c.x, ty);
}
