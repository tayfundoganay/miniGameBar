import { useEffect, useRef, useState } from 'preact/hooks';
import { NIGHTMARE, type RaceViewProps } from '../../core/types';
import { useKept } from '../kept';
import { LIVES, chain, expectedTile, initialProgress, scoreOf, tap, timing, type Progress } from './logic';
import './style.css';

/** Each tile has its own color and shape, so it can be told apart without color too. */
const TILES = [
  { shape: 'polygon(50% 0, 100% 50%, 50% 100%, 0 50%)', hex: '#ff4d5e' },
  { shape: 'circle(50%)', hex: '#ff8a2a' },
  { shape: 'polygon(50% 4%, 100% 92%, 0 92%)', hex: '#ffd23f' },
  {
    shape: 'polygon(50% 0, 61% 35%, 98% 35%, 68% 57%, 79% 91%, 50% 70%, 21% 91%, 32% 57%, 2% 35%, 39% 35%)',
    hex: '#2fd27a',
  },
  { shape: 'inset(8% round 12%)', hex: '#22c7d6' },
  { shape: 'polygon(25% 3%, 75% 3%, 100% 50%, 75% 97%, 25% 97%, 0 50%)', hex: '#3d8bff' },
  { shape: 'polygon(35% 0, 65% 0, 65% 35%, 100% 35%, 100% 65%, 65% 65%, 65% 100%, 35% 100%, 35% 65%, 0 65%, 0 35%, 35% 35%)', hex: '#b25cff' },
  { shape: 'polygon(50% 0, 100% 38%, 81% 100%, 19% 100%, 0 38%)', hex: '#ff4fa3' },
  { shape: 'polygon(0 20%, 50% 60%, 100% 20%, 100% 50%, 50% 90%, 0 50%)', hex: '#e8e3ff' },
];
/** Keyboard: numpad layout (7 8 9 / 4 5 6 / 1 2 3) or the Q W E / A S D / Z X C block. */
const KEYS: Record<string, number> = {
  '7': 0, '8': 1, '9': 2, '4': 3, '5': 4, '6': 5, '1': 6, '2': 7, '3': 8,
  q: 0, w: 1, e: 2, a: 3, s: 4, d: 5, z: 6, x: 7, c: 8,
};
const FIRST_SHOW_DELAY_MS = 450;
const AFTER_COMPLETE_MS = 750;
const AFTER_WRONG_MS = 1100;
const TAP_LIGHT_MS = 200;

type Phase = 'wait' | 'show' | 'input' | 'pause' | 'over';
type Mood = 'ok' | 'bad' | null;

export function HafizaZinciriView({ seed, level, running, reportScore, finish }: RaceViewProps) {
  const [progress, setProgress] = useKept<Progress>('progress', initialProgress);
  const [phase, setPhase] = useState<Phase>('wait');
  const [attempt, setAttempt] = useState(0);
  const [lit, setLit] = useState<{ tile: number; key: number } | null>(null);
  const [mood, setMood] = useState<Mood>(null);
  const [hint, setHint] = useState<number | null>(null);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const tapTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const tapCount = useRef(0);

  const later = (fn: () => void, ms: number) => {
    timers.current.push(setTimeout(fn, ms));
  };
  const clearAll = () => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
    clearTimeout(tapTimer.current);
  };
  useEffect(() => clearAll, []);

  // Start when the clock starts; freeze when it stops.
  useEffect(() => {
    if (running && phase === 'wait') {
      setPhase('show');
    } else if (!running && phase !== 'wait' && phase !== 'over') {
      clearAll();
      setLit(null);
      setPhase('over');
    }
  }, [running, phase]);

  // Play the chain back, one tile after the other.
  useEffect(() => {
    if (phase !== 'show') return;
    const steps = chain(seed, progress.length);
    const { onMs, gapMs } = timing(progress.length, level);
    let at = attempt === 0 && progress.length === initialProgress().length ? FIRST_SHOW_DELAY_MS : 350;
    steps.forEach((tile, i) => {
      later(() => setLit({ tile, key: i }), at);
      at += onMs;
      later(() => setLit(null), at);
      at += gapMs;
    });
    later(() => setPhase('input'), at - gapMs + 60);
    return () => {
      timers.current.forEach(clearTimeout);
      timers.current = [];
    };
  }, [phase, attempt]);

  const press = (tile: number) => {
    if (!running || phase !== 'input') return;
    const { progress: next, outcome } = tap(seed, progress, tile, level);
    const expected = expectedTile(seed, progress, level);
    setProgress(next);
    if (scoreOf(next) !== scoreOf(progress)) reportScore(scoreOf(next));
    clearTimeout(tapTimer.current);
    tapCount.current++;
    setLit({ tile, key: 1000 + tapCount.current });
    tapTimer.current = setTimeout(() => setLit(null), TAP_LIGHT_MS);
    if (outcome === 'next') return;
    if (outcome === 'complete') {
      setMood('ok');
      setPhase('pause');
      later(() => {
        setMood(null);
        setAttempt((a) => a + 1);
        setPhase('show');
      }, AFTER_COMPLETE_MS);
      return;
    }
    setMood('bad');
    setHint(expected);
    setPhase(outcome === 'gameover' ? 'over' : 'pause');
    if (outcome === 'gameover') {
      finish();
      return;
    }
    later(() => {
      setMood(null);
      setHint(null);
      setAttempt((a) => a + 1);
      setPhase('show');
    }, AFTER_WRONG_MS);
  };

  const pressRef = useRef(press);
  pressRef.current = press;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      const tile = KEYS[e.key.toLowerCase()];
      if (tile === undefined) return;
      e.preventDefault();
      pressRef.current(tile);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const status =
    phase === 'wait'
      ? 'Hazırlan…'
      : phase === 'show'
        ? 'İzle ve aklında tut'
        : phase === 'input'
          ? level === NIGHTMARE
            ? 'Sıra sende: tersten gir!'
            : 'Sıra sende!'
          : mood === 'ok'
            ? 'Harika! Zincir uzuyor'
            : mood === 'bad' && phase === 'over'
              ? 'Canın kalmadı'
              : mood === 'bad'
                ? 'Yanlış! Aynı zincir tekrar'
                : 'Süre doldu';

  return (
    <div class="hafizazinciri">
      <div class="hz-top">
        <div class="hz-score">
          <span>{scoreOf(progress)}</span> halka
        </div>
        <div class="hz-lives" aria-label={`${progress.lives} can`}>
          {Array.from({ length: LIVES }, (_, i) => (
            <span key={i} class={i < progress.lives ? 'on' : 'off'}>
              ♥
            </span>
          ))}
        </div>
      </div>
      <div class={`hz-status ${phase} ${mood ?? ''}`}>{status}</div>
      <div class="hz-chain" aria-label={`Zincir ${progress.length} halka`}>
        {Array.from({ length: progress.length }, (_, i) => (
          <span key={i} class={i < progress.pos || mood === 'ok' ? 'done' : ''} />
        ))}
      </div>
      <div data-fit class={`hz-board ${phase === 'input' ? 'live' : ''} ${mood ?? ''}`}>
        {TILES.map((t, i) => (
          <button
            type="button"
            key={i}
            class={`hz-tile ${lit?.tile === i ? 'lit' : ''} ${hint === i ? 'hint' : ''}`}
            style={{ '--c': t.hex, '--shape': t.shape }}
            onPointerDown={(e) => {
              e.preventDefault();
              press(i);
            }}
            disabled={!running}
            aria-label={`Kare ${i + 1}`}
          >
            <span class="hz-shape" />
          </button>
        ))}
      </div>
      <p class="hint">
        {level === NIGHTMARE ? 'Yanan kareleri sondan başa doğru tekrarla.' : 'Yanan kareleri sırayla tekrarla.'} Klavyede sayı tuşları (7-8-9 / 4-5-6 / 1-2-3) ya da Q-W-E / A-S-D / Z-X-C.
      </p>
    </div>
  );
}
