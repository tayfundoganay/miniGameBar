import { useEffect, useRef, useState } from 'preact/hooks';
import type { RaceViewProps } from '../../core/types';
import { useKept } from '../kept';
import { press } from '../arena/kit';
import { dirs, isDone, isStuck, move, pointsFor, reach, room, type Pos, type Room } from './logic';
import './style.css';

const KEYS: Record<string, number> = { ArrowUp: 0, w: 0, ArrowDown: 1, s: 1, ArrowLeft: 2, a: 2, ArrowRight: 3, d: 3 };
const SWIPE_PX = 22;
const WALK_MS = 55;

interface Snap extends Pos {
  pushes: number;
}

export function DepoView({ seed, level, running, reportScore }: RaceViewProps) {
  const [n, setN] = useKept('n', 0);
  const rooms = useRef(new Map<number, Room>());
  const roomAt = (k: number): Room => {
    const known = rooms.current.get(k) ?? room(seed, level, k);
    rooms.current.set(k, known);
    return known;
  };
  const r = roomAt(n);
  // Big rooms take a moment to build: get the next one ready while this one is played.
  useEffect(() => {
    const t = setTimeout(() => roomAt(n + 1), 600);
    return () => clearTimeout(t);
  }, [n]);
  const first = (x: Room): Snap => ({ boxes: x.boxes, player: x.player, pushes: 0 });
  const [pos, setPos] = useKept<Snap>('pos', () => first(r));
  /** Positions before each push, for undo. */
  const [past, setPast] = useKept<Snap[]>('past', []);
  const [score, setScore] = useKept('score', 0);
  const [solved, setSolved] = useKept('solved', 0);
  const [won, setWon] = useKept('won', '');
  /** Cells still to walk after a tap. */
  const [way, setWay] = useState<number[]>([]);
  const el = useRef<HTMLDivElement>(null);
  const touch = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  const can = running && !won;

  const open = (k: number) => {
    setN(k);
    setPos(first(roomAt(k)));
    setPast([]);
    setWay([]);
    setWon('');
  };
  useEffect(() => {
    if (!won) return;
    const t = setTimeout(() => open(n + 1), 900);
    return () => clearTimeout(t);
  }, [won]);

  const go = (d: number) => {
    if (!can) return;
    const next = move(r, pos, d);
    if (!next) return;
    if (!next.pushed) return setPos({ ...pos, player: next.player });
    const pushes = pos.pushes + 1;
    setPast([...past, pos]);
    setPos({ player: next.player, boxes: next.boxes, pushes });
    if (!isDone(r, next.boxes)) return;
    const pts = pointsFor(r, pushes);
    setScore(score + pts);
    setSolved(solved + 1);
    reportScore(score + pts);
    setWon(pushes <= r.par ? `Kusursuz! +${pts}` : `Oda tamam! +${pts}`);
  };
  const steer = (dir: number) => {
    setWay([]);
    go(dirs(r.w)[dir]);
  };
  const undo = () => {
    if (!can || !past.length) return;
    setWay([]);
    setPos(past[past.length - 1]);
    setPast(past.slice(0, -1));
  };
  const reset = () => {
    if (!can) return;
    setWay([]);
    setPos(first(r));
    setPast([]);
  };

  // Walk to a tapped cell step by step.
  useEffect(() => {
    if (!way.length || !can) return;
    const t = setTimeout(() => {
      go(way[0] - pos.player);
      setWay(way.slice(1));
    }, WALK_MS);
    return () => clearTimeout(t);
  }, [way, can]);

  const tap = (cell: number) => {
    const d = cell - pos.player;
    if (dirs(r.w).includes(d)) {
      setWay([]);
      return go(d);
    }
    const seen = reach(r.w, r.walls, pos.boxes, pos.player);
    if (!seen.has(cell)) return;
    const path: number[] = [];
    for (let i = cell; i !== pos.player; i = seen.get(i)!) path.unshift(i);
    setWay(path);
  };

  const ref = useRef({ steer, undo, reset });
  ref.current = { steer, undo, reset };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t?.tagName === 'INPUT' || t?.tagName === 'TEXTAREA' || e.ctrlKey || e.metaKey) return;
      const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      if (key in KEYS) ref.current.steer(KEYS[key]);
      else if (key === 'z' || key === 'Backspace') ref.current.undo();
      else if (key === 'r') ref.current.reset();
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const place = (i: number) => ({ left: `${((i % r.w) * 100) / r.w}%`, top: `${(Math.floor(i / r.w) * 100) / r.w}%` });
  const pad = (dir: number, icon: string, label: string) => (
    <button type="button" class="hh-key" disabled={!can} {...press(() => steer(dir))} aria-label={label}>
      {icon}
    </button>
  );

  return (
    <div class="dp">
      <div class="hh-score">
        <span>{score}</span> puan · {solved} oda · <span class="muted" style={{ fontSize: 'inherit', fontWeight: 'inherit' }}>{pos.pushes} itiş</span> (en az {r.par})
      </div>
      <div
        key={n}
        ref={el}
        data-fit
        class="dp-board"
        style={{ '--n': r.w } as any}
        onPointerDown={(e) => {
          e.preventDefault();
          try {
            e.currentTarget.setPointerCapture(e.pointerId);
          } catch {
            // The pointer is already gone.
          }
          touch.current = { x: e.clientX, y: e.clientY, moved: false };
        }}
        onPointerMove={(e) => {
          const t = touch.current;
          if (!t) return;
          const dx = e.clientX - t.x;
          const dy = e.clientY - t.y;
          if (Math.max(Math.abs(dx), Math.abs(dy)) < SWIPE_PX) return;
          // One long swipe keeps walking: every bit of finger travel is a step.
          touch.current = { x: e.clientX, y: e.clientY, moved: true };
          steer(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 3 : 2) : dy > 0 ? 1 : 0);
        }}
        onPointerUp={(e) => {
          const t = touch.current;
          touch.current = null;
          if (!t || t.moved || !can) return;
          const b = e.currentTarget.getBoundingClientRect();
          const x = Math.floor(((e.clientX - b.left) / b.width) * r.w);
          const y = Math.floor(((e.clientY - b.top) / b.height) * r.w);
          if (x >= 0 && y >= 0 && x < r.w && y < r.w) tap(y * r.w + x);
        }}
        onPointerCancel={() => (touch.current = null)}
      >
        {r.walls.map((x, i) => (
          <i key={i} class={x ? 'dp-wall' : `dp-floor ${r.marks.includes(i) ? 'dp-mark' : ''}`} style={place(i)} />
        ))}
        {pos.boxes.map((b, i) => (
          <b key={i} class={`dp-box ${r.marks.includes(b) ? 'home' : isStuck(r, b) ? 'stuck' : ''}`} style={place(b)}>
            <span />
          </b>
        ))}
        <b style={{ ...place(pos.player), zIndex: 2 }}>👷</b>
        {won && <div class="kl-flash">{won}</div>}
      </div>
      <div class="dp-pad">
        <button type="button" class="hh-key" disabled={!can || !past.length} onClick={undo} aria-label="Geri al" title="Geri al (Z)">
          ↩
        </button>
        {pad(0, '⬆️', 'Yukarı')}
        <button type="button" class="hh-key" disabled={!can} onClick={reset} aria-label="Baştan başla" title="Baştan başla (R)">
          ↺
        </button>
        {pad(2, '⬅️', 'Sola')}
        {pad(1, '⬇️', 'Aşağı')}
        {pad(3, '➡️', 'Sağa')}
      </div>
      <div class="actions">
        <button type="button" class="btn small ghost" disabled={!can} onClick={() => open(n + 1)}>
          ⏭ Bu odayı atla
        </button>
      </div>
      <p class="hint">Kaydır, ok tuşlarını kullan ya da gideceğin kareye dokun. ↩ geri alır (Z), ↺ odayı baştan başlatır (R).</p>
    </div>
  );
}
