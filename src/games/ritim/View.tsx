import { useEffect, useRef, useState } from 'preact/hooks';
import type { RaceViewProps } from '../../core/types';
import { useKept } from '../kept';
import { PATTERNS, attemptPoints, patterns } from './logic';
import './style.css';

type Phase = 'intro' | 'listen' | 'play' | 'shown' | 'done';
const LEAD_MS = 900;
const SHOW_MS = 1500;
const IDLE_MS = 2500;

let audio: AudioContext | null = null;
function beep(high: boolean) {
  try {
    audio ??= new AudioContext();
    const o = audio.createOscillator();
    const g = audio.createGain();
    o.frequency.value = high ? 880 : 520;
    g.gain.setValueAtTime(0.18, audio.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + 0.12);
    o.connect(g).connect(audio.destination);
    o.start();
    o.stop(audio.currentTime + 0.13);
  } catch {
    // Sound is a bonus; the flashes carry the rhythm.
  }
}

export function RitimView({ seed, level, running, reportScore, finish }: RaceViewProps) {
  const plan = useRef(patterns(seed, level));
  const [lit, setLit] = useState(-1);
  const [taps, setTaps] = useState<number[]>([]);
  const [score, setScore] = useKept('score', 0);
  const [got, setGot] = useKept<number[]>('got', []);
  const [index, setIndex] = useState(got.length);
  const [phase, setPhase] = useState<Phase>(got.length >= PATTERNS ? 'done' : 'intro');
  const [sound, setSound] = useState(true);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const idle = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const gaps = plan.current[Math.min(index, PATTERNS - 1)];
  const beats = gaps.length + 1;

  const clear = () => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
    clearTimeout(idle.current);
  };
  useEffect(() => clear, []);
  // Back after the last one was already answered.
  useEffect(() => {
    if (running && index >= PATTERNS) finish();
  }, [running]);

  // Play the pattern: flash (and beep) every beat, then hand over to the player.
  useEffect(() => {
    if (!running || (phase !== 'intro' && phase !== 'listen')) return;
    if (phase === 'intro') {
      timers.current.push(setTimeout(() => setPhase('listen'), LEAD_MS));
      return;
    }
    let at = 0;
    for (let i = 0; i < beats; i++) {
      timers.current.push(
        setTimeout(() => {
          setLit(i);
          if (sound) beep(i === 0);
        }, at),
      );
      timers.current.push(setTimeout(() => setLit(-1), at + 140));
      at += gaps[i] ?? 0;
    }
    timers.current.push(
      setTimeout(() => {
        setTaps([]);
        setPhase('play');
        idle.current = setTimeout(() => judge([]), IDLE_MS * 2);
      }, at + 600),
    );
    return () => {
      timers.current.forEach(clearTimeout);
      timers.current = [];
    };
  }, [running, phase, index]);

  const judge = (made: number[]) => {
    clearTimeout(idle.current);
    const pts = attemptPoints(gaps, made, level);
    const total = score + pts;
    setScore(total);
    reportScore(total);
    setGot((g) => [...g, pts]);
    setPhase('shown');
    timers.current.push(
      setTimeout(() => {
        const next = index + 1;
        if (next >= PATTERNS) {
          setPhase('done');
          finish();
        } else {
          setIndex(next);
          setPhase('intro');
        }
      }, SHOW_MS),
    );
  };

  const tap = () => {
    if (!running || phase !== 'play') return;
    const made = [...taps, performance.now()];
    setTaps(made);
    setLit(made.length - 1);
    setTimeout(() => setLit(-1), 120);
    if (sound) beep(made.length === 1);
    clearTimeout(idle.current);
    if (made.length >= beats) judge(made);
    else idle.current = setTimeout(() => judge(made), IDLE_MS);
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
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const last = got[got.length - 1];
  const label =
    phase === 'listen' ? 'Dinle…' : phase === 'play' ? 'Sıra sende!' : phase === 'shown' ? `+${last}` : phase === 'done' ? 'Bitti!' : 'Hazır ol';

  return (
    <div class="ritim">
      <div class="rt-info">
        <span>
          Ritim <b>{Math.min(index + 1, PATTERNS)}</b>/{PATTERNS}
        </span>
        <span>
          <b>{score}</b> puan
        </span>
        <button type="button" class="btn small ghost" onClick={() => setSound(!sound)}>
          {sound ? '🔊' : '🔇'}
        </button>
      </div>
      <div class="rt-beats">
        {Array.from({ length: beats }, (_, i) => (
          <span key={i} class={`rt-beat ${lit === i ? 'lit' : ''} ${phase === 'play' && i < taps.length ? 'done' : ''}`} />
        ))}
      </div>
      <button
        type="button"
        class={`rt-pad ${phase} ${lit >= 0 ? 'lit' : ''}`}
        onPointerDown={(e) => {
          e.preventDefault();
          tap();
        }}
        disabled={!running}
      >
        {label}
      </button>
      <div class="rt-history">
        {Array.from({ length: PATTERNS }, (_, i) => (
          <span key={i} class={`rt-chip ${i < got.length ? (got[i] >= 70 ? 'ok' : got[i] > 0 ? 'mid' : 'bad') : ''}`}>
            {i < got.length ? got[i] : '·'}
          </span>
        ))}
      </div>
      <p class="hint">Önce ritmi izle ve dinle, sonra aynı aralıklarla dokun (ya da Boşluk). Başlama anı serbest, sadece aralıklar sayılır.</p>
    </div>
  );
}
