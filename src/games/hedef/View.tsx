import { useEffect, useRef, useState } from 'preact/hooks';
import { NIGHTMARE, type RaceViewProps } from '../../core/types';
import { useKept } from '../kept';
import { hitPoints, isHit, runningTarget, target } from './logic';

export function HedefView({ seed, level, running, reportScore }: RaceViewProps) {
  const [index, setIndex] = useKept('index', 0);
  const [score, setScore] = useKept('score', 0);
  const [pops, setPops] = useState<{ id: number; x: number; y: number; pts: number }[]>([]);
  const [miss, setMiss] = useState<{ id: number; x: number; y: number } | null>(null);
  const shownAt = useRef<number | null>(null);
  const area = useRef<HTMLDivElement>(null);

  if (running && shownAt.current === null) shownAt.current = performance.now();
  const runs = level === NIGHTMARE;
  // The position drawn in this frame is also the one a tap is checked against.
  const t = runs ? runningTarget(seed, index, level, performance.now() - (shownAt.current ?? performance.now())) : target(seed, index, level);

  const [, setFrame] = useState(0);
  useEffect(() => {
    if (!runs || !running) return;
    let raf = 0;
    const loop = () => {
      setFrame((f) => f + 1);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [runs, running]);

  const onDown = (e: PointerEvent) => {
    e.preventDefault();
    if (!running || !area.current) return;
    const rect = area.current.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width;
    const py = (e.clientY - rect.top) / rect.height;
    if (isHit(t, px, py, rect.width, rect.height)) {
      const pts = hitPoints(performance.now() - (shownAt.current ?? performance.now()));
      const s = score + pts;
      setScore(s);
      reportScore(s);
      setPops((p) => [...p.slice(-4), { id: index, x: t.x, y: t.y, pts }]);
      shownAt.current = performance.now();
      setIndex(index + 1);
    } else {
      setMiss({ id: Date.now(), x: px, y: py });
    }
  };

  return (
    <div class="hedef">
      <div class="hh-score">
        <span>{score}</span> puan · {index} hedef
      </div>
      <div data-fit class="hd-area" ref={area} onPointerDown={onDown}>
        {running && (
          <div
            key={index}
            class="hd-target"
            style={{ left: `${t.x * 100}%`, top: `${t.y * 100}%`, '--r': t.r } as any}
          />
        )}
        {pops.map((p) => (
          <span key={p.id} class="hd-pop" style={{ left: `${p.x * 100}%`, top: `${p.y * 100}%` }}>
            +{p.pts}
          </span>
        ))}
        {miss && <span key={miss.id} class="hd-miss" style={{ left: `${miss.x * 100}%`, top: `${miss.y * 100}%` }} />}
      </div>
      <p class="hint">Hedeflere olabildiğince hızlı dokun. Hızlı vuruş 3, orta 2, yavaş 1 puan. {runs ? 'Hedefler kaçar ve giderek hızlanır.' : 'Hedefler giderek küçülür.'}</p>
    </div>
  );
}
