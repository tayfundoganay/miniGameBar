import { useEffect, useRef, useState } from 'preact/hooks';
import type { RaceViewProps } from '../../core/types';
import { useKept } from '../kept';
import { MIN_HUMAN_MS, TRIALS, average, delays, trialPoints } from './logic';

type Phase = 'wait' | 'go' | 'shown' | 'done';
const SHOW_MS = 1000;

export function RefleksView({ seed, level, running, reportScore, finish }: RaceViewProps) {
  const plan = useRef(delays(seed, level));
  const [times, setTimes] = useKept<(number | null)[]>('times', []);
  const [score, setScore] = useKept('score', 0);
  const [trial, setTrial] = useState(times.length);
  const [phase, setPhase] = useState<Phase>(times.length >= TRIALS ? 'done' : 'wait');
  const goAt = useRef(0);
  // Separate timers: the arming effect's cleanup must never cancel the
  // "show result, then next trial" timer that an early tap starts.
  const armTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const nextTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  // Arm the signal for the current trial once the clock runs.
  useEffect(() => {
    if (!running || phase !== 'wait' || trial >= TRIALS) return;
    const id = setTimeout(() => {
      goAt.current = performance.now();
      setPhase('go');
    }, plan.current[trial]);
    armTimer.current = id;
    return () => clearTimeout(id);
  }, [running, phase, trial]);

  // Back after the last one was already answered.
  useEffect(() => {
    if (running && trial >= TRIALS) finish();
  }, [running]);

  const record = (ms: number | null) => {
    const next = [...times, ms];
    const total = score + trialPoints(ms, level);
    setTimes(next);
    setScore(total);
    reportScore(total);
    setPhase('shown');
    clearTimeout(nextTimer.current);
    nextTimer.current = setTimeout(() => {
      if (next.length >= TRIALS) {
        setPhase('done');
        finish();
      } else {
        setTrial(next.length);
        setPhase('wait');
      }
    }, SHOW_MS);
  };

  const tap = () => {
    if (!running) return;
    if (phase === 'wait') {
      clearTimeout(armTimer.current);
      record(null);
    } else if (phase === 'go') {
      const ms = Math.round(performance.now() - goAt.current);
      record(ms < MIN_HUMAN_MS ? null : ms);
    }
  };

  const tapRef = useRef(tap);
  tapRef.current = tap;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (e.code === 'Space' || e.key === 'Enter') {
        e.preventDefault();
        tapRef.current();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      clearTimeout(armTimer.current);
      clearTimeout(nextTimer.current);
    };
  }, []);

  const lastTime = times[times.length - 1];
  let label: string;
  if (phase === 'go') label = 'BAS!';
  else if (phase === 'shown') label = lastTime === null ? 'Erken bastın! 0 puan' : `${lastTime} ms  (+${trialPoints(lastTime, level)})`;
  else if (phase === 'done') label = 'Bitti!';
  else label = 'Yeşili bekle…';

  const avg = average(times);
  return (
    <div class="refleks">
      <div class="rf-info">
        <span>
          Deneme <b>{Math.min(trial + 1, TRIALS)}</b>/{TRIALS}
        </span>
        <span>
          <b>{score}</b> puan
        </span>
        <span>Ortalama: {avg === null ? '-' : `${avg} ms`}</span>
      </div>
      <button
        type="button"
        class={`rf-pad ${phase} ${phase === 'shown' && lastTime === null ? 'early' : ''}`}
        onPointerDown={(e) => {
          e.preventDefault();
          tap();
        }}
        disabled={!running}
      >
        {label}
      </button>
      <div class="rf-history">
        {Array.from({ length: TRIALS }, (_, i) => (
          <span key={i} class={`rf-chip ${i < times.length ? (times[i] === null ? 'bad' : 'ok') : ''}`}>
            {i < times.length ? (times[i] === null ? 'erken' : `${times[i]}`) : '·'}
          </span>
        ))}
      </div>
      <p class="hint">Alan yeşile döndüğü an dokun ya da Boşluk tuşuna bas. Erken basmak o denemeyi yakar.</p>
    </div>
  );
}
