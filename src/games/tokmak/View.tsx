import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { NIGHTMARE, type RaceViewProps } from '../../core/types';
import { useKept, useResumedMs } from '../kept';
import { DURATION_SEC, HOLES, POINTS, addPoints, schedule, upAt, type Pop } from './logic';

const DURATION_MS = DURATION_SEC * 1000;
const ICON = { mole: '🐹', gold: '🌟', bomb: '💣' } as const;
/** Number keys laid out like a numpad: 7 8 9 on top. */
const KEY_HOLE: Record<string, number> = { '7': 0, '8': 1, '9': 2, '4': 3, '5': 4, '6': 5, '1': 6, '2': 7, '3': 8 };

export function TokmakView({ seed, level, running, reportScore }: RaceViewProps) {
  const pops = useMemo(() => schedule(seed, DURATION_MS, level), [seed, level]);
  const disguised = level === NIGHTMARE;
  const [score, setScore] = useKept('score', 0);
  const [hit, setHit] = useKept<Set<number>>('hit', () => new Set());
  const [fx, setFx] = useState<{ id: number; hole: number; pts: number } | null>(null);
  const [, setFrame] = useState(0);
  const startedAt = useRef<number | null>(null);
  const scoreRef = useRef(score);
  const resumed = useResumedMs();

  useEffect(() => {
    if (!running) return;
    if (startedAt.current === null) startedAt.current = performance.now() - resumed;
    let raf = 0;
    const loop = () => {
      setFrame((f) => f + 1);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [running]);

  const t = startedAt.current === null ? -1 : performance.now() - startedAt.current;
  const up = new Map<number, Pop>();
  if (running) for (const p of upAt(pops, t)) if (!hit.has(p.id)) up.set(p.hole, p);

  const whack = (hole: number) => {
    if (!running) return;
    const p = up.get(hole);
    if (!p) return;
    const s = addPoints(scoreRef.current, p.kind);
    scoreRef.current = s;
    setScore(s);
    reportScore(s);
    setHit((h) => new Set(h).add(p.id));
    setFx({ id: p.id, hole, pts: POINTS[p.kind] });
  };

  const whackRef = useRef(whack);
  whackRef.current = whack;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const hole = KEY_HOLE[e.key];
      if (hole === undefined || e.repeat) return;
      e.preventDefault();
      whackRef.current(hole);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div class="tokmak">
      <div class="hh-score">
        <span>{score}</span> puan
      </div>
      <div data-fit class="tk-field">
        {Array.from({ length: HOLES }, (_, hole) => {
          const p = up.get(hole);
          return (
            <button
              key={hole}
              type="button"
              class="tk-hole"
              onPointerDown={(e) => {
                e.preventDefault();
                whack(hole);
              }}
            >
              {p && (
                <span key={p.id} class={`tk-mole ${disguised && p.kind === 'bomb' ? 'mole' : p.kind}`}>
                  {disguised && p.kind === 'bomb' ? (
                    <span class="tk-disguise">
                      {ICON.mole}
                      <i>🧨</i>
                    </span>
                  ) : (
                    ICON[p.kind]
                  )}
                </span>
              )}
              {fx && fx.hole === hole && (
                <span key={fx.id} class={`tk-fx ${fx.pts < 0 ? 'bad' : ''}`}>
                  {fx.pts > 0 ? `+${fx.pts}` : fx.pts}
                </span>
              )}
            </button>
          );
        })}
      </div>
      <p class="hint">🐹 +1 · 🌟 +3 · {disguised ? '🧨 fitilli köstebek bombadır' : '💣'} −3. Dokun ya da 1-9 tuşlarını kullan.</p>
    </div>
  );
}
