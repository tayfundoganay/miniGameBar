import { useEffect, useRef, useState } from 'preact/hooks';
import type { RaceViewProps } from '../../core/types';
import { H, PROMPTS, TASKS, W, answer, circleError, points, tapError, tasks, type Pt, type Task } from './logic';
import './style.css';

const SHOW_MS = 1300;

function arcPath(t: Extract<Task, { kind: 'center' }>): string {
  const a0 = (t.from * Math.PI) / 180;
  const a1 = ((t.from + t.sweep) * Math.PI) / 180;
  const p0 = { x: t.c.x + Math.cos(a0) * t.r, y: t.c.y + Math.sin(a0) * t.r };
  const p1 = { x: t.c.x + Math.cos(a1) * t.r, y: t.c.y + Math.sin(a1) * t.r };
  return `M ${p0.x} ${p0.y} A ${t.r} ${t.r} 0 ${t.sweep > 180 ? 1 : 0} 1 ${p1.x} ${p1.y}`;
}

function Figure({ t }: { t: Task }) {
  switch (t.kind) {
    case 'half':
    case 'third':
      return (
        <g>
          <line x1={t.a.x} y1={t.a.y} x2={t.b.x} y2={t.b.y} class="gk-ink" />
          <circle cx={t.a.x} cy={t.a.y} r={0.9} class="gk-dot" />
          <circle cx={t.b.x} cy={t.b.y} r={0.9} class="gk-dot" />
        </g>
      );
    case 'center':
      return <path d={arcPath(t)} class="gk-ink" fill="none" />;
    case 'angle': {
      const b = (t.base * Math.PI) / 180;
      return (
        <g>
          <line x1={t.o.x} y1={t.o.y} x2={t.o.x + Math.cos(b) * 30} y2={t.o.y + Math.sin(b) * 30} class="gk-ink" />
          <circle cx={t.o.x} cy={t.o.y} r={1} class="gk-dot" />
          <text x={t.o.x} y={t.o.y + 8} class="gk-label" text-anchor="middle">
            {t.deg}°
          </text>
        </g>
      );
    }
    case 'copy':
      return (
        <g>
          <line x1={t.a.x} y1={t.a.y} x2={t.b.x} y2={t.b.y} class="gk-ink" />
          <line
            x1={t.start.x}
            y1={t.start.y}
            x2={t.vertical ? t.start.x : W - 2}
            y2={t.vertical ? H - 2 : t.start.y}
            class="gk-guide"
          />
          <circle cx={t.start.x} cy={t.start.y} r={1} class="gk-dot" />
        </g>
      );
    default:
      return null;
  }
}

export function GozKarariView({ seed, level, running, reportScore, finish }: RaceViewProps) {
  const list = useRef(tasks(seed));
  const [index, setIndex] = useState(0);
  const [score, setScore] = useState(0);
  const [got, setGot] = useState<number[]>([]);
  const [shown, setShown] = useState<{ tap?: Pt; stroke?: Pt[]; pts: number } | null>(null);
  const [stroke, setStroke] = useState<Pt[] | null>(null);
  const svg = useRef<SVGSVGElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const t = list.current[Math.min(index, TASKS - 1)];
  const done = index >= TASKS;

  useEffect(() => () => clearTimeout(timer.current), []);

  const toBoard = (e: PointerEvent): Pt => {
    const r = svg.current!.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * W, y: ((e.clientY - r.top) / r.height) * H };
  };

  const settle = (pts: number, extra: { tap?: Pt; stroke?: Pt[] }) => {
    const total = score + pts;
    setScore(total);
    reportScore(total);
    setGot([...got, pts]);
    setShown({ ...extra, pts });
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      setShown(null);
      setStroke(null);
      const next = index + 1;
      setIndex(next);
      if (next >= TASKS) finish();
    }, SHOW_MS);
  };

  const onDown = (e: PointerEvent) => {
    e.preventDefault();
    if (!running || shown || done || !svg.current) return;
    const p = toBoard(e);
    if (t.kind === 'circle') {
      (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
      setStroke([p]);
      return;
    }
    settle(points(t.kind, tapError(t, p), level), { tap: p });
  };
  const onMove = (e: PointerEvent) => {
    if (!stroke || shown) return;
    const p = toBoard(e);
    const last = stroke[stroke.length - 1];
    if (Math.hypot(p.x - last.x, p.y - last.y) > 0.6) setStroke([...stroke, p]);
  };
  const onUp = () => {
    if (!stroke || shown) return;
    settle(points('circle', circleError(stroke), level), { stroke });
  };

  const right = shown && answer(t);
  const line = (s: Pt[]) => s.map((p, i) => `${i ? 'L' : 'M'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');

  return (
    <div class="gozkarari">
      <div class="gk-info">
        <span>
          Görev <b>{Math.min(index + 1, TASKS)}</b>/{TASKS}
        </span>
        <span>
          <b>{score}</b> puan
        </span>
      </div>
      <p class="gk-prompt">{done ? 'Bitti!' : PROMPTS[t.kind]}</p>
      <svg
        ref={svg}
        class={`gk-board ${t.kind === 'circle' ? 'draw' : ''}`}
        viewBox={`0 0 ${W} ${H}`}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
      >
        {running && !done && <Figure t={t} />}
        {stroke && <path d={line(stroke)} class="gk-stroke" fill="none" />}
        {right && <circle cx={right.x} cy={right.y} r={1.4} class="gk-right" />}
        {shown?.tap && <circle cx={shown.tap.x} cy={shown.tap.y} r={1.2} class="gk-tap" />}
        {shown && (
          <text x={W / 2} y={H - 5} class={`gk-pts ${shown.pts >= 70 ? 'ok' : shown.pts > 0 ? 'mid' : 'bad'}`} text-anchor="middle">
            +{shown.pts}
          </text>
        )}
      </svg>
      <div class="gk-history">
        {Array.from({ length: TASKS }, (_, i) => (
          <span key={i} class={`gk-chip ${i < got.length ? (got[i] >= 70 ? 'ok' : got[i] > 0 ? 'mid' : 'bad') : ''}`}>
            {i < got.length ? got[i] : '·'}
          </span>
        ))}
      </div>
      <p class="hint">Cetvel yok, sadece gözün. Her görev en fazla 100 puan; yeşil nokta doğru yeri gösterir.</p>
    </div>
  );
}
