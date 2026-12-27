import { useEffect, useRef, useState } from 'preact/hooks';
import type { RaceViewProps } from '../../core/types';
import { press as onPress } from '../arena/kit';
import { useKept } from '../kept';
import { judge, question } from './logic';

const WRONG_LOCK_MS = 450;
const KEYS = ['7', '8', '9', '4', '5', '6', '1', '2', '3', 'C', '0', '⌫'];

export function HizHesapView({ seed, level, running, reportScore }: RaceViewProps) {
  const [index, setIndex] = useKept('index', 0);
  const [typed, setTyped] = useState('');
  const [score, setScore] = useKept('score', 0);
  const [flash, setFlash] = useState<'ok' | 'bad' | null>(null);
  const locked = useRef(false);
  const q = question(seed, index, level);

  const next = () => {
    setTyped('');
    setIndex((i) => i + 1);
  };

  const press = (key: string) => {
    if (!running || locked.current) return;
    if (key === '⌫') return setTyped((t) => t.slice(0, -1));
    if (key === 'C') return setTyped('');
    if (!/^\d$/.test(key)) return;
    const typedNext = (typed + key).slice(0, 6);
    const verdict = judge(typedNext, q.answer);
    setTyped(typedNext);
    if (verdict === 'correct') {
      const s = score + 1;
      setScore(s);
      reportScore(s);
      setFlash('ok');
      next();
    } else if (verdict === 'wrong') {
      setFlash('bad');
      locked.current = true;
      setTimeout(() => {
        locked.current = false;
        next();
      }, WRONG_LOCK_MS);
    }
  };

  // Keep the latest handler for the keyboard listener.
  const pressRef = useRef(press);
  pressRef.current = press;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Backspace') pressRef.current('⌫');
      else if (e.key === 'Escape') pressRef.current('C');
      else if (/^\d$/.test(e.key)) pressRef.current(e.key);
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    if (!flash) return;
    const t = setTimeout(() => setFlash(null), 350);
    return () => clearTimeout(t);
  }, [flash, index]);

  return (
    <div class="hizhesap">
      <div class="hh-score">
        <span>{score}</span> doğru
      </div>
      <div class={`hh-card ${flash ?? ''}`} key={index}>
        <div class="hh-question">{q.text.includes('=') ? q.text : `${q.text} =`}</div>
        <div class="hh-typed">{typed || <span class="caret">?</span>}</div>
      </div>
      <div class="hh-pad">
        {KEYS.map((k) => (
          <button type="button" key={k} class={`hh-key ${/\d/.test(k) ? '' : 'fn'}`} {...onPress(() => press(k))} disabled={!running}>
            {k}
          </button>
        ))}
      </div>
      <p class="hint">Klavyeden de yazabilirsin. Doğru cevap yazıldığı anda sonraki soruya geçer.</p>
    </div>
  );
}
