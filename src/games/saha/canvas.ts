import { useEffect, useRef } from 'preact/hooks';

/** Shared canvas helpers for the physics games (Buz Tokuşu, Mini Golf, Meyve Kasası, Salıncak). */

/** Emoji-capable font for canvas text. */
export const emojiFont = (px: number) => `${px}px system-ui, "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif`;

/**
 * Canvas that always shows a `w` × `h` world, sharp on every screen. `frame`
 * runs once per animation frame with world coordinates already set up, the
 * time (performance.now) and the seconds since the last frame (at most 0.1).
 */
export function useCanvas(w: number, h: number, frame: (ctx: CanvasRenderingContext2D, now: number, dt: number) => void) {
  const ref = useRef<HTMLCanvasElement>(null);
  const fn = useRef(frame);
  fn.current = frame;
  useEffect(() => {
    const cv = ref.current;
    const ctx = cv?.getContext('2d');
    if (!cv || !ctx) return;
    let raf = 0;
    let last = performance.now();
    const loop = (now: number) => {
      const px = Math.round(cv.clientWidth * (window.devicePixelRatio || 1));
      if (px > 0) {
        if (cv.width !== px) {
          cv.width = px;
          cv.height = Math.round((px * h) / w);
        }
        ctx.setTransform(px / w, 0, 0, px / w, 0, 0);
        ctx.globalAlpha = 1;
        fn.current(ctx, now, Math.min(0.1, Math.max(0, (now - last) / 1000)));
      }
      last = now;
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [w, h]);
  return ref;
}

/** Pointer position in world units. */
export function worldPoint(e: PointerEvent, el: HTMLElement, w: number, h: number): [number, number] {
  const r = el.getBoundingClientRect();
  return [((e.clientX - r.left) / r.width) * w, ((e.clientY - r.top) / r.height) * h];
}

/** Keeps getting pointer events when the finger leaves the canvas. */
export function capture(e: PointerEvent) {
  try {
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  } catch {
    // The pointer is already gone; the drag simply ends.
  }
}

/** Shortens a vector to `max`. Only uses exactly rounded math, so every device agrees. */
export function clampVec(x: number, y: number, max: number): [number, number] {
  const len = Math.sqrt(x * x + y * y);
  return len > max ? [(x / len) * max, (y / len) * max] : [x, y];
}

export function disc(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  ctx.beginPath();
  ctx.arc(x, y, Math.max(0, r), 0, Math.PI * 2);
}

export function arrow(ctx: CanvasRenderingContext2D, x: number, y: number, dx: number, dy: number, color: string, width: number) {
  const len = Math.hypot(dx, dy);
  if (len < 1) return;
  const ux = dx / len;
  const uy = dy / len;
  const head = Math.min(len, width * 3);
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + dx - ux * head, y + dy - uy * head);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x + dx, y + dy);
  ctx.lineTo(x + dx - ux * head - uy * head * 0.6, y + dy - uy * head + ux * head * 0.6);
  ctx.lineTo(x + dx - ux * head + uy * head * 0.6, y + dy - uy * head - ux * head * 0.6);
  ctx.closePath();
  ctx.fill();
}

/** Little particles for hits, merges and splashes. */
export interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  color: string;
}

export function burst(list: Spark[], x: number, y: number, color: string, n = 10, speed = 50) {
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + Math.random() * 0.5;
    const v = speed * (0.4 + Math.random() * 0.6);
    list.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0.5, color });
  }
}

export function drawSparks(ctx: CanvasRenderingContext2D, list: Spark[], dt: number, r = 0.9) {
  for (let i = list.length - 1; i >= 0; i--) {
    const s = list[i];
    s.life -= dt;
    if (s.life <= 0) {
      list.splice(i, 1);
      continue;
    }
    s.x += s.vx * dt;
    s.y += s.vy * dt;
    ctx.globalAlpha = Math.min(1, s.life * 3);
    ctx.fillStyle = s.color;
    disc(ctx, s.x, s.y, r);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

/** Phones: brings the playing field into view when the round starts. */
export function usePhoneFocus() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (window.innerWidth >= 700) return;
    // The room jumps to the top when a round starts; scroll right after that.
    const t = setTimeout(() => ref.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }), 80);
    return () => clearTimeout(t);
  }, []);
  return ref;
}
