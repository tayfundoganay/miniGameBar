import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { RaceViewProps } from '../../core/types';
import { useChange, useKept } from '../kept';
import { DIRS, puzzle, slide, solvePoints, type Dir } from './logic';
import { press } from '../arena/kit';
import './style.css';

export function BuzKaydirakView({ seed, level, running, reportScore }: RaceViewProps) {
  const [n, setN] = useKept('n', 0);
  const p = useMemo(() => puzzle(seed, level, n), [seed, level, n]);
  const [pos, setPos] = useKept('pos', p.start);
  const [moves, setMoves] = useKept('moves', 0);
  const [score, setScore] = useKept('score', 0);
  const [solved, setSolved] = useKept('solved', 0);
  const [flash, setFlash] = useState<{ text: string; id: number } | null>(null);
  const touch = useRef<{ x: number; y: number } | null>(null);

  useChange(() => {
    setPos(p.start);
    setMoves(0);
  }, [p]);
  // Back on a puzzle that was just solved: it already paid, go on to the next one.
  useEffect(() => {
    if (pos === p.goal) setN((x) => x + 1);
  }, []);

  useEffect(() => {
    if (!flash) return;
    const t = setTimeout(() => setFlash(null), 1300);
    return () => clearTimeout(t);
  }, [flash]);

  const move = (d: Dir) => {
    if (!running || pos === p.goal) return;
    const next = slide(p, pos, d);
    if (next === pos) return;
    const m = moves + 1;
    setPos(next);
    setMoves(m);
    if (next === p.goal) {
      const pts = solvePoints(p.par, m);
      const s = score + pts;
      setScore(s);
      setSolved(solved + 1);
      reportScore(s);
      setFlash({ text: pts === 3 ? `Kusursuz! +${pts}` : `Balık! +${pts}`, id: Date.now() });
      setTimeout(() => setN((x) => x + 1), 450);
    }
  };
  const reset = () => running && setPos(p.start);
  const skip = () => {
    if (!running) return;
    setFlash({ text: 'Atlandı', id: Date.now() });
    setN((x) => x + 1);
  };

  const ref = useRef({ move, reset, skip });
  ref.current = { move, reset, skip };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const map: Record<string, string> = { w: 'up', s: 'down', a: 'left', d: 'right' };
      const d = DIRS.find((x) => x.key === e.key || x.id === map[e.key.toLowerCase()]);
      if (d) ref.current.move(d);
      else if (e.key === 'r' || e.key === 'R') ref.current.reset();
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const x = pos % p.size;
  const y = Math.floor(pos / p.size);
  return (
    <div class="buz">
      <div class="hh-score">
        <span>{score}</span> puan · {solved} bulmaca · <span class={moves > p.par ? 'muted' : ''}>{moves} hamle</span> (en az {p.par})
      </div>
      <div
        data-fit class="bz-board"
        style={{ '--n': p.size } as any}
        onPointerDown={(e) => (touch.current = { x: e.clientX, y: e.clientY })}
        onPointerUp={(e) => {
          const t = touch.current;
          touch.current = null;
          if (!t) return;
          const dx = e.clientX - t.x;
          const dy = e.clientY - t.y;
          if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) return;
          move(DIRS.find((d) => (Math.abs(dx) > Math.abs(dy) ? d.dx === Math.sign(dx) && d.dy === 0 : d.dy === Math.sign(dy) && d.dx === 0))!);
        }}
      >
        {p.rocks.map((r, i) => (
          <div key={`${n}-${i}`} class={`bz-cell ${r ? 'rock' : ''}`}>
            {r ? '🪨' : i === p.goal ? '🐟' : i === p.start && pos !== p.start ? <span class="bz-start" /> : null}
          </div>
        ))}
        <div class="bz-peng" style={{ left: `${(x / p.size) * 100}%`, top: `${(y / p.size) * 100}%`, width: `${100 / p.size}%`, height: `${100 / p.size}%` }}>
          🐧
        </div>
        {flash && (
          <div key={flash.id} class="kl-flash">
            {flash.text}
          </div>
        )}
      </div>
      <div class="bz-pad">
        <span />
        <button type="button" class="hh-key" disabled={!running} {...press(() => move(DIRS[0]))} aria-label="Yukarı">⬆️</button>
        <span />
        <button type="button" class="hh-key" disabled={!running} {...press(() => move(DIRS[2]))} aria-label="Sola">⬅️</button>
        <button type="button" class="hh-key" disabled={!running} {...press(() => move(DIRS[1]))} aria-label="Aşağı">⬇️</button>
        <button type="button" class="hh-key" disabled={!running} {...press(() => move(DIRS[3]))} aria-label="Sağa">➡️</button>
      </div>
      <div class="actions">
        <button type="button" class="btn small ghost" disabled={!running} onClick={reset}>↺ Başa dön (R)</button>
        <button type="button" class="btn small ghost" disabled={!running} onClick={skip}>⏭ Atla</button>
      </div>
      <p class="hint">Penguen bir kayaya ya da kenara çarpana kadar kayar. Tam balığın üstünde durmalı. Ok tuşları, WASD ya da kaydırma.</p>
    </div>
  );
}
