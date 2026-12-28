import { useEffect, useRef } from 'preact/hooks';
import type { RaceViewProps } from '../../core/types';
import { useKept } from '../kept';
import { SIZE, canTurn, init, step, tickMs, type Dir, type SnakeState } from './logic';

const KEYS: Record<string, Dir> = {
  ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right',
  w: 'up', s: 'down', a: 'left', d: 'right', W: 'up', S: 'down', A: 'left', D: 'right',
};

export function YilanView({ seed, level, running, reportScore, finish }: RaceViewProps) {
  const [state, setState] = useKept<SnakeState>('state', () => init(seed));
  const stateRef = useRef(state);
  /** Buffered turns, so two quick key presses in one tick both count. */
  const queue = useRef<Dir[]>([]);
  const touch = useRef<{ x: number; y: number } | null>(null);

  const turn = (d: Dir) => {
    const last = queue.current[queue.current.length - 1] ?? stateRef.current.dir;
    if (d !== last && canTurn(last, d) && queue.current.length < 3) queue.current.push(d);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const d = KEYS[e.key];
      if (!d) return;
      e.preventDefault();
      turn(d);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    if (!running || state.dead) return;
    const t = setTimeout(() => {
      const next = step(stateRef.current, seed, queue.current.shift());
      stateRef.current = next;
      setState(next);
      if (next.score !== state.score) reportScore(next.score);
      if (next.dead) finish();
    }, tickMs(state.score, level));
    return () => clearTimeout(t);
  }, [running, state]);

  const cells = new Map<number, string>();
  state.body.forEach(([x, y], i) => cells.set(y * SIZE + x, i === 0 ? 'head' : 'body'));
  cells.set(state.food[1] * SIZE + state.food[0], 'food');

  return (
    <div class="yilan">
      <div class="hh-score">
        <span>{state.score}</span> yem {state.dead && <b class="yl-dead">· Çarptın!</b>}
      </div>
      <div
        data-fit class={`yl-grid ${state.dead ? 'dead' : ''}`}
        style={{ '--n': SIZE } as any}
        onTouchStart={(e) => {
          const t = e.touches[0];
          touch.current = { x: t.clientX, y: t.clientY };
        }}
        onTouchMove={(e) => {
          e.preventDefault();
          const t = e.touches[0];
          const s = touch.current;
          if (!s) return;
          const dx = t.clientX - s.x;
          const dy = t.clientY - s.y;
          if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) return;
          turn(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up');
          touch.current = { x: t.clientX, y: t.clientY };
        }}
      >
        {Array.from({ length: SIZE * SIZE }, (_, i) => (
          <span key={i} class={`yl-cell ${cells.get(i) ?? ''} ${cells.get(i) === 'head' ? state.dir : ''}`} />
        ))}
      </div>
      <div class="yl-pad">
        {(['up', 'left', 'down', 'right'] as Dir[]).map((d) => (
          <button type="button" key={d} class={`hh-key yl-${d}`} onPointerDown={(e) => { e.preventDefault(); turn(d); }} disabled={!running}>
            {{ up: '▲', down: '▼', left: '◀', right: '▶' }[d]}
          </button>
        ))}
      </div>
      <p class="hint">Ok tuşları / WASD, ekranda kaydırma ya da butonlar. Duvara ya da kendine çarparsan oyun biter, yediğin yemler sayılır.</p>
    </div>
  );
}
