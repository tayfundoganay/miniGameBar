import { useEffect, useRef, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import type { RaceViewProps } from '../../core/types';
import { TRIALS, formatSec, levelOf, targets, trialPoints } from './logic';
import './style.css';

type Phase = 'ready' | 'counting' | 'shown' | 'done';
const SHOW_MS = 1600;

export function IcSaatView({ seed, level, running, reportScore, finish }: RaceViewProps) {
  const plan = useRef(targets(seed, level));
  const [trial, setTrial] = useState(0);
  const [phase, setPhase] = useState<Phase>('ready');
  const [results, setResults] = useState<{ ms: number; pts: number }[]>([]);
  const [score, setScore] = useState(0);
  const [flash, setFlash] = useState(false);
  const startAt = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const target = plan.current[Math.min(trial, TRIALS - 1)];

  // Efsane: random flickers while counting to break your rhythm.
  useEffect(() => {
    if (phase !== 'counting' || !levelOf(level).distract) return;
    let id: ReturnType<typeof setTimeout>;
    const next = () => {
      id = setTimeout(() => {
        setFlash(true);
        setTimeout(() => setFlash(false), 120);
        next();
      }, 400 + Math.random() * 1400);
    };
    next();
    return () => clearTimeout(id);
  }, [phase, level]);

  const tap = () => {
    if (!running) return;
    if (phase === 'ready') {
      startAt.current = performance.now();
      setPhase('counting');
    } else if (phase === 'counting') {
      const ms = Math.round(performance.now() - startAt.current);
      const pts = trialPoints(target, ms, level);
      const next = [...results, { ms, pts }];
      const total = score + pts;
      setResults(next);
      setScore(total);
      reportScore(total);
      setPhase('shown');
      clearTimeout(timer.current);
      timer.current = setTimeout(() => {
        if (next.length >= TRIALS) {
          setPhase('done');
          finish();
        } else {
          setTrial(next.length);
          setPhase('ready');
        }
      }, SHOW_MS);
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
      clearTimeout(timer.current);
    };
  }, []);

  const last = results[results.length - 1];
  let label: ComponentChildren;
  if (phase === 'ready') label = (<><small>Hedef</small><b>{formatSec(target)} sn</b><small>Saymaya başlamak için bas</small></>);
  else if (phase === 'counting') label = (<><small>Say…</small><b>?</b><small>Süre dolunca tekrar bas</small></>);
  else if (phase === 'shown' && last) {
    const diff = last.ms - target;
    label = (
      <>
        <small>Hedef {formatSec(target)} sn</small>
        <b>{formatSec(last.ms)} sn</b>
        <small>
          {Math.abs(diff) < 50 ? 'Kusursuz!' : diff > 0 ? `${formatSec(diff)} sn geç` : `${formatSec(-diff)} sn erken`} · +{last.pts}
        </small>
      </>
    );
  } else label = <b>Bitti!</b>;

  return (
    <div class="icsaat">
      <div class="is-info">
        <span>
          Deneme <b>{Math.min(trial + 1, TRIALS)}</b>/{TRIALS}
        </span>
        <span>
          <b>{score}</b> puan
        </span>
      </div>
      <button
        type="button"
        class={`is-pad ${phase} ${flash ? 'flash' : ''}`}
        onPointerDown={(e) => {
          e.preventDefault();
          tap();
        }}
        disabled={!running}
      >
        {label}
      </button>
      <div class="is-history">
        {Array.from({ length: TRIALS }, (_, i) => (
          <span key={i} class={`is-chip ${i < results.length ? (results[i].pts >= 70 ? 'ok' : results[i].pts > 0 ? 'mid' : 'bad') : ''}`}>
            {i < results.length ? `+${results[i].pts}` : '·'}
          </span>
        ))}
      </div>
      <p class="hint">Hedef süreyi aklında say. Bir kez bas, ekran kararır; süre doldu sandığında tekrar bas. Boşluk tuşu da çalışır.</p>
    </div>
  );
}
