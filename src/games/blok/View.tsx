import { useEffect, useRef, useState } from 'preact/hooks';
import type { RaceViewProps } from '../../core/types';
import { useKept, useKeptRef } from '../kept';
import { END_MS, HAND, MAX_COMBO, N, STUCK_MS, endsWhenStuck, fits, fitsAnywhere, fullLines, pieceAt, place, put, startBoard, type Board, type Piece } from './logic';
import './style.css';

interface Drag {
  slot: number;
  /** Pointer position on the page. */
  x: number;
  y: number;
  lift: number;
}

const size = (p: Piece) => ({ w: Math.max(...p.shape.map(([x]) => x)) + 1, h: Math.max(...p.shape.map(([, y]) => y)) + 1 });

function Blocks({ piece, cell }: { piece: Piece; cell: string }) {
  const { w, h } = size(piece);
  return (
    <span class="blk-piece" style={{ width: `calc(${cell} * ${w})`, height: `calc(${cell} * ${h})` }}>
      {piece.shape.map(([x, y]) => (
        <i key={`${x},${y}`} class={`blk-c c${piece.color}`} style={{ left: `calc(${cell} * ${x})`, top: `calc(${cell} * ${y})`, width: cell, height: cell }} />
      ))}
    </span>
  );
}

export function BlokView({ seed, level, running, reportScore, finish }: RaceViewProps) {
  const deal = (from: number): (Piece | null)[] => Array.from({ length: HAND }, (_, i) => pieceAt(seed, from + i, level));
  const [board, setBoard] = useKept<Board>('board', () => startBoard(seed, level));
  const [hand, setHand] = useKept<(Piece | null)[]>('hand', () => deal(0));
  const dealt = useKeptRef('dealt', HAND);
  const [score, setScore] = useKept('score', 0);
  const [combo, setCombo] = useKept('combo', 0);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [boom, setBoom] = useState<{ id: number; cells: Set<number>; text: string } | null>(null);
  const [stuck, setStuck] = useState(false);
  const boardEl = useRef<HTMLDivElement>(null);

  // Nothing fits: wipe the board after a short penalty, or end the round on Efsane.
  useEffect(() => {
    if (!running || stuck) return;
    if (hand.some((p) => p && fitsAnywhere(board, p.shape))) return;
    setStuck(true);
    setDrag(null);
  }, [running, board, hand, stuck]);
  useEffect(() => {
    if (!stuck) return;
    const t = setTimeout(() => {
      if (endsWhenStuck(level)) return finish();
      setBoard(Array(N * N).fill(0));
      setCombo(0);
      setStuck(false);
    }, endsWhenStuck(level) ? END_MS : STUCK_MS);
    return () => clearTimeout(t);
  }, [stuck]);
  useEffect(() => {
    if (!boom) return;
    const t = setTimeout(() => setBoom(null), 700);
    return () => clearTimeout(t);
  }, [boom?.id]);
  useEffect(() => {
    if (!running) setDrag(null);
  }, [running]);

  /** Board cell under the top-left block of the dragged piece. */
  const spot = (d: Drag | null): [number, number] | null => {
    const el = boardEl.current;
    const p = d && hand[d.slot];
    if (!el || !d || !p) return null;
    const r = el.getBoundingClientRect();
    const c = r.width / N;
    const { w, h } = size(p);
    const x = Math.round((d.x - r.left) / c - w / 2);
    const y = Math.round((d.y - d.lift - r.top) / c - h / 2);
    return fits(board, p.shape, x, y) ? [x, y] : null;
  };
  const at = spot(drag);
  const held = drag ? hand[drag.slot] : null;
  const ghost = at && held ? new Set(held.shape.map(([dx, dy]) => (at[1] + dy) * N + at[0] + dx)) : null;
  const willClear = at && held ? fullLines(put(board, held, at[0], at[1])).cells : null;

  const dropIt = (d: Drag) => {
    const where = spot(d);
    const p = hand[d.slot];
    setDrag(null);
    if (!where || !p || !running || stuck) return;
    const res = place(board, p, where[0], where[1], combo);
    if (!res) return;
    setBoard(res.board);
    setCombo(res.combo);
    const total = score + res.points;
    setScore(total);
    reportScore(total);
    if (res.lines) setBoom({ id: total, cells: res.cleared, text: `+${res.points}${res.combo > 1 ? ` · kombo ×${Math.min(MAX_COMBO, res.combo)}` : ''}` });
    const rest = hand.map((q, i) => (i === d.slot ? null : q));
    if (rest.every((q) => !q)) {
      setHand(deal(dealt.current));
      dealt.current += HAND;
    } else setHand(rest);
  };

  const cellPx = boardEl.current ? boardEl.current.clientWidth / N : 40;

  return (
    <div class="blk">
      <div class="hh-score">
        <span>{score}</span> puan
        {combo > 0 && <b class="blk-combo"> · kombo ×{Math.min(MAX_COMBO, combo)}</b>}
      </div>
      <div data-fit class="blk-board" ref={boardEl}>
        {board.map((c, i) => (
          <div
            key={i}
            class={`blk-cell ${c ? `blk-c c${c}` : ''} ${ghost?.has(i) ? `blk-c ghost c${held!.color}` : ''} ${willClear?.has(i) ? 'will' : ''}`}
          />
        ))}
        {boom && (
          <div key={boom.id} class="blk-fx" aria-hidden="true">
            {[...boom.cells].map((c) => (
              <i key={c} style={{ left: `${((c % N) * 100) / N}%`, top: `${(Math.floor(c / N) * 100) / N}%` }} />
            ))}
            <b>{boom.text}</b>
          </div>
        )}
        {stuck && <div class="blk-stuck">{endsWhenStuck(level) ? 'Hiçbiri sığmıyor! Turun bitti.' : 'Hiçbiri sığmıyor! Tahta temizleniyor…'}</div>}
      </div>
      <div class="blk-hand">
        {hand.map((p, i) => (
          <div
            key={i}
            class={`blk-slot ${p && !fitsAnywhere(board, p.shape) ? 'no' : ''}`}
            onPointerDown={(e) => {
              if (!p || !running || stuck || drag) return;
              e.preventDefault();
              try {
                (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
              } catch {
                // The pointer is already gone.
              }
              // On touch the piece floats above the finger so you can see it.
              setDrag({ slot: i, x: e.clientX, y: e.clientY, lift: e.pointerType === 'mouse' ? 0 : cellPx * 1.6 });
            }}
            onPointerMove={(e) => {
              if (drag?.slot === i) setDrag({ ...drag, x: e.clientX, y: e.clientY });
            }}
            onPointerUp={(e) => {
              if (drag?.slot === i) dropIt({ ...drag, x: e.clientX, y: e.clientY });
            }}
            onPointerCancel={() => setDrag(null)}
          >
            {p && drag?.slot !== i && <Blocks piece={p} cell="var(--mini)" />}
          </div>
        ))}
      </div>
      {drag && held && (
        <div class="blk-drag" style={{ left: `${drag.x}px`, top: `${drag.y - drag.lift}px` }}>
          <Blocks piece={held} cell={`${cellPx}px`} />
        </div>
      )}
      <p class="hint">Blokları tahtaya sürükle. Dolan satır ve sütun patlar; arka arkaya patlatmak kombo yapar.</p>
    </div>
  );
}
