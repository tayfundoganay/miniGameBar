import { useEffect, useLayoutEffect, useRef } from 'preact/hooks';
import { COLORS, SH, SIZES, SW, type Stroke } from './logic';

export function paint(canvas: HTMLCanvasElement, strokes: Stroke[], extra?: Stroke | null) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const k = canvas.width / SW;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const s of extra ? [...strokes, extra] : strokes) {
    const p = s.p;
    ctx.strokeStyle = ctx.fillStyle = COLORS[s.c] ?? '#000';
    const width = (SIZES[s.w] ?? SIZES[0]) * k;
    if (p.length === 2) {
      ctx.beginPath();
      ctx.arc(p[0] * k, p[1] * k, width / 2, 0, Math.PI * 2);
      ctx.fill();
      continue;
    }
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(p[0] * k, p[1] * k);
    for (let i = 2; i < p.length; i += 2) ctx.lineTo(p[i] * k, p[i + 1] * k);
    ctx.stroke();
  }
}

/** Canvas that fits its box and repaints when the strokes change. */
function useCanvas(strokes: Stroke[], live: { current: Stroke | null }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const strokesRef = useRef(strokes);
  strokesRef.current = strokes;
  useLayoutEffect(() => {
    const c = canvas.current;
    const box = wrap.current;
    if (!c || !box) return;
    const fit = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = Math.max(1, Math.round(box.clientWidth * dpr));
      if (c.width !== w) {
        c.width = w;
        c.height = Math.round((w * SH) / SW);
      }
      paint(c, strokesRef.current, live.current);
    };
    fit();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(fit) : null;
    ro?.observe(box);
    return () => ro?.disconnect();
  }, []);
  useEffect(() => {
    if (canvas.current) paint(canvas.current, strokes, live.current);
  }, [strokes]);
  return { canvas, wrap };
}

const NO_LIVE = { current: null };

export function SketchView({ strokes }: { strokes: Stroke[] }) {
  const { canvas, wrap } = useCanvas(strokes, NO_LIVE);
  return (
    <div class="kk-board" ref={wrap}>
      <canvas ref={canvas} />
    </div>
  );
}

/** Drawing pad: strokes are kept by the parent; `onStroke` gets the full list after each line. */
export function SketchPad({ strokes, color, size, disabled, onStroke }: { strokes: Stroke[]; color: number; size: number; disabled: boolean; onStroke: (all: Stroke[]) => void }) {
  const current = useRef<Stroke | null>(null);
  const { canvas, wrap } = useCanvas(strokes, current);
  const frame = useRef(0);
  const redraw = () => {
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => canvas.current && paint(canvas.current, strokes, current.current));
  };
  const toPoint = (e: PointerEvent): [number, number] => {
    const r = canvas.current!.getBoundingClientRect();
    return [Math.max(0, Math.min(SW, Math.round(((e.clientX - r.left) / r.width) * SW))), Math.max(0, Math.min(SH, Math.round(((e.clientY - r.top) / r.height) * SH)))];
  };
  const down = (e: PointerEvent) => {
    if (disabled || e.button > 0) return;
    e.preventDefault();
    canvas.current?.setPointerCapture(e.pointerId);
    current.current = { c: color, w: size, p: toPoint(e) };
    redraw();
  };
  const move = (e: PointerEvent) => {
    const s = current.current;
    if (!s) return;
    const [x, y] = toPoint(e);
    if (Math.hypot(x - s.p[s.p.length - 2], y - s.p[s.p.length - 1]) < 2) return;
    s.p.push(x, y);
    redraw();
  };
  const up = () => {
    const s = current.current;
    if (!s) return;
    current.current = null;
    onStroke([...strokes, s]);
  };
  return (
    <div class={`kk-board ${disabled ? '' : 'drawing'}`} ref={wrap}>
      <canvas ref={canvas} onPointerDown={down as any} onPointerMove={move as any} onPointerUp={up} onPointerCancel={up} />
    </div>
  );
}
