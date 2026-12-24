import { useEffect, useRef, useState } from 'preact/hooks';
import { NIGHTMARE, type RaceViewProps } from '../../core/types';
import { useKept } from '../kept';
import { Figure, strokePath } from './Figure';
import { FLASH_MS, H, NAMES, PEEK_MS, PROMPTS, TASKS, W, answer, drawError, errorText, isDraw, points, tapError, tasks, type Pt } from './logic';
import './style.css';

const SHOW_MS = 1400;

export const tone = (pts: number) => (pts >= 70 ? 'ok' : pts > 0 ? 'mid' : 'bad');

export function GozKarariView({ seed, level, running, reportScore, finish }: RaceViewProps) {
  const list = useRef(tasks(seed));
  const [score, setScore] = useKept('score', 0);
  const [got, setGot] = useKept<number[]>('got', []);
  const [index, setIndex] = useState(got.length);
  const [shown, setShown] = useState<{ tap?: Pt; stroke?: Pt[]; pts: number; err: string } | null>(null);
  const [stroke, setStroke] = useState<Pt[] | null>(null);
  const [flashOn, setFlashOn] = useState(false);
  const svg = useRef<SVGSVGElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const t = list.current[Math.min(index, TASKS - 1)];
  const done = index >= TASKS;

  useEffect(() => () => clearTimeout(timer.current), []);
  // Back after the last one was already answered.
  useEffect(() => {
    if (running && index >= TASKS) finish();
  }, [running]);

  // Memory task: the dot shows for a moment once the task (and the clock) is on. At Kâbus every figure does.
  const vanishes = level === NIGHTMARE && t.kind !== 'flash' && t.kind !== 'circle';
  useEffect(() => {
    if (!running || done || (t.kind !== 'flash' && !vanishes)) return;
    setFlashOn(true);
    const id = setTimeout(() => setFlashOn(false), vanishes ? PEEK_MS : (FLASH_MS[level] ?? FLASH_MS[1]));
    return () => clearTimeout(id);
  }, [index, running]);

  const toBoard = (e: PointerEvent): Pt => {
    const r = svg.current!.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * W, y: ((e.clientY - r.top) / r.height) * H };
  };

  const settle = (err: number, extra: { tap?: Pt; stroke?: Pt[] }) => {
    const pts = points(t.kind, err, level);
    const total = score + pts;
    setScore(total);
    reportScore(total);
    setGot([...got, pts]);
    setShown({ ...extra, pts, err: errorText(t.kind, err) });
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
    if (!running || shown || done || !svg.current || flashOn) return;
    const p = toBoard(e);
    if (isDraw(t.kind)) {
      (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
      setStroke([p]);
      return;
    }
    settle(tapError(t, p), { tap: p });
  };
  const onMove = (e: PointerEvent) => {
    if (!stroke || shown) return;
    const p = toBoard(e);
    const last = stroke[stroke.length - 1];
    if (Math.hypot(p.x - last.x, p.y - last.y) > 0.6) setStroke([...stroke, p]);
  };
  const onUp = () => {
    if (!stroke || shown) return;
    settle(drawError(t, stroke), { stroke });
  };

  const right = shown && answer(t);
  const kinds = list.current.map((x) => x.kind);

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
      <p class="gk-prompt">{done ? 'Bitti!' : flashOn && !vanishes ? 'İyi bak…' : flashOn ? `👀 ${PROMPTS[t.kind]}` : PROMPTS[t.kind]}</p>
      <svg
        ref={svg}
        data-fit class={`gk-board ${isDraw(t.kind) ? 'draw' : ''}`}
        viewBox={`0 0 ${W} ${H}`}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
      >
        {running && !done && (!vanishes || flashOn || shown) && <Figure t={t} flashOn={flashOn} />}
        {shown && t.kind === 'straight' && <line x1={t.a.x} y1={t.a.y} x2={t.b.x} y2={t.b.y} class="gk-ideal" />}
        {stroke && <path d={strokePath(stroke)} class="gk-stroke" fill="none" />}
        {right && <circle cx={right.x} cy={right.y} r={1.4} class="gk-right" />}
        {shown?.tap && <circle cx={shown.tap.x} cy={shown.tap.y} r={1.2} class="gk-tap" />}
        {shown && (
          <text x={W / 2} y={H - 5} class={`gk-pts ${tone(shown.pts)}`} text-anchor="middle">
            +{shown.pts} · {shown.err}
          </text>
        )}
      </svg>
      <div class="gk-history">
        {Array.from({ length: TASKS }, (_, i) => (
          <span key={i} class={`gk-chip ${i < got.length ? tone(got[i]) : ''}`} title={NAMES[kinds[i]]}>
            {i < got.length ? got[i] : '·'}
          </span>
        ))}
      </div>
      <p class="hint">Cetvel yok, sadece gözün. Her görev en fazla 100 puan; yeşil nokta doğru yeri gösterir.{level === NIGHTMARE && ' Şekil kaybolunca dokunabilirsin.'}</p>
    </div>
  );
}
