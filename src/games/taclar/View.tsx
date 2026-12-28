import { useEffect, useMemo, useRef } from 'preact/hooks';
import type { RaceViewProps } from '../../core/types';
import { useKept } from '../kept';
import { board, clashes, isSolved, pointsFor } from './logic';
import './style.css';

const COLORS = ['#ff9aa8', '#8fd0ff', '#ffe08a', '#a5e8b4', '#cfb0ff', '#ffbe85', '#8be3dc', '#e3e0ea', '#d9b48f'];
/** What is on a cell: empty, ruled out, crown. */
type Mark = 0 | 1 | 2;

export function TaclarView({ seed, level, running, reportScore }: RaceViewProps) {
  const [n, setN] = useKept('n', 0);
  const p = useMemo(() => board(seed, level, n), [seed, level, n]);
  const [marks, setMarks] = useKept<Mark[]>('marks', () => Array(p.size * p.size).fill(0));
  const [given, setGiven] = useKept<number[]>('given', []);
  const [score, setScore] = useKept('score', 0);
  const [solved, setSolved] = useKept('solved', 0);
  const [won, setWon] = useKept('won', '');
  const el = useRef<HTMLDivElement>(null);
  /** Finger on the board: the first cell, and whether it started painting ✕. */
  const drag = useRef<{ from: number; paint: boolean } | null>(null);

  const crowns = marks.flatMap((m, i) => (m === 2 ? [i] : []));
  const bad = clashes(p, crowns);
  const can = running && !won;

  const open = (k: number) => {
    const next = board(seed, level, k);
    setN(k);
    setMarks(Array(next.size * next.size).fill(0));
    setGiven([]);
    setWon('');
  };
  useEffect(() => {
    if (!won) return;
    const t = setTimeout(() => open(n + 1), 900);
    return () => clearTimeout(t);
  }, [won]);

  const apply = (next: Mark[], hints = given.length) => {
    setMarks(next);
    const now = next.flatMap((m, i) => (m === 2 ? [i] : []));
    if (!isSolved(p, now)) return;
    const pts = pointsFor(p.size, hints);
    setScore(score + pts);
    setSolved(solved + 1);
    reportScore(score + pts);
    setWon(`+${pts} 👑`);
  };
  const cycle = (i: number) => {
    if (given.includes(i)) return;
    apply(marks.map((m, j) => (j === i ? (((m + 1) % 3) as Mark) : m)));
  };
  const hint = () => {
    // A wrong crown is put right first, otherwise the first missing one.
    const rows = p.solution.map((c, r) => ({ cell: r * p.size + c, r }));
    const wrong = rows.find(({ cell, r }) => marks[cell] !== 2 && crowns.some((i) => Math.floor(i / p.size) === r));
    const pick = wrong ?? rows.find(({ cell }) => marks[cell] !== 2);
    if (!can || !pick) return;
    const next = marks.map((m, i): Mark => {
      if (i === pick.cell) return 2;
      const inTheWay = m === 2 && clashes(p, [pick.cell, i]).size > 0;
      return inTheWay ? 0 : m;
    });
    setGiven([...given, pick.cell]);
    apply(next, given.length + 1);
  };

  const cellAt = (e: PointerEvent): number | null => {
    const r = el.current!.getBoundingClientRect();
    const x = Math.floor(((e.clientX - r.left) / r.width) * p.size);
    const y = Math.floor(((e.clientY - r.top) / r.height) * p.size);
    return x >= 0 && y >= 0 && x < p.size && y < p.size ? y * p.size + x : null;
  };

  return (
    <div class="tc">
      <div class="hh-score">
        <span>{score}</span> puan · {solved} tahta · {crowns.length}/{p.size} 👑
      </div>
      <div
        key={n}
        ref={el}
        data-fit
        class={`tc-board ${won ? 'won' : ''}`}
        style={{ '--n': p.size } as any}
        onPointerDown={(e) => {
          const i = cellAt(e);
          if (!can || i === null) return;
          e.preventDefault();
          try {
            e.currentTarget.setPointerCapture(e.pointerId);
          } catch {
            // The pointer is already gone.
          }
          drag.current = { from: i, paint: false };
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          const i = d && can ? cellAt(e) : null;
          if (!d || i === null || (i === d.from && !d.paint)) return;
          const add = d.paint ? [i] : [d.from, i];
          d.paint = true;
          setMarks((m) => (add.some((c) => m[c] === 0) ? m.map((v, j) => (v === 0 && add.includes(j) ? 1 : v)) : m));
        }}
        onPointerUp={() => {
          const d = drag.current;
          drag.current = null;
          if (d && !d.paint && can) cycle(d.from);
        }}
        onPointerCancel={() => (drag.current = null)}
      >
        {p.region.map((r, i) => {
          const x = i % p.size;
          const edge = `${i >= p.size && p.region[i - p.size] !== r ? 't' : ''} ${x > 0 && p.region[i - 1] !== r ? 'l' : ''}`;
          return (
            <div key={i} class={`tc-cell ${edge} ${bad.has(i) ? 'bad' : ''} ${given.includes(i) ? 'given' : ''}`} style={{ '--c': COLORS[r] } as any}>
              {marks[i] === 2 ? <span class="q">👑</span> : marks[i] === 1 ? <span class="x">✕</span> : null}
            </div>
          );
        })}
        {won && <div class="kl-flash">{won}</div>}
      </div>
      <div class="actions" data-fit-end>
        <button type="button" class="btn small" disabled={!can} onClick={hint}>
          💡 İpucu (−3)
        </button>
        <button type="button" class="btn small ghost" disabled={!can} onClick={() => setMarks(marks.map((_, i) => (given.includes(i) ? 2 : 0)))}>
          ↺ Temizle
        </button>
        <button type="button" class="btn small ghost" disabled={!can} onClick={() => open(n + 1)}>
          ⏭ Atla
        </button>
      </div>
      <p class="hint">Her satır, sütun ve renkte bir 👑. Taçlar çaprazdan bile değemez. Sürükleyerek ✕ koyabilirsin.</p>
    </div>
  );
}
