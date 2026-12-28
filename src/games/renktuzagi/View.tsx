import { useEffect, useRef, useState } from 'preact/hooks';
import type { RaceViewProps } from '../../core/types';
import { useKept } from '../kept';
import { COLORS, answer, answerOf, card, pointsFor, type Tally } from './logic';
import { press } from '../arena/kit';
import './style.css';

const WRONG_LOCK_MS = 600;

export function RenkTuzagiView({ seed, level, running, reportScore }: RaceViewProps) {
  const [index, setIndex] = useKept('index', 0);
  const [tally, setTally] = useKept<Tally>('tally', { score: 0, streak: 0 });
  const [flash, setFlash] = useState<{ kind: 'ok' | 'bad'; text: string; id: number } | null>(null);
  const [wrongPick, setWrongPick] = useState<number | null>(null);
  const locked = useRef(false);
  const lockTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const c = card(seed, index, level);
  const ruleChanged = index > 0 && card(seed, index - 1, level).rule !== c.rule;

  useEffect(() => () => clearTimeout(lockTimer.current), []);

  useEffect(() => {
    if (!flash) return;
    const t = setTimeout(() => setFlash(null), 450);
    return () => clearTimeout(t);
  }, [flash]);

  const choose = (color: number) => {
    if (!running || locked.current) return;
    const correct = color === answerOf(c);
    const next = answer(tally, correct);
    setTally(next);
    if (next.score !== tally.score) reportScore(next.score);
    if (correct) {
      const pts = pointsFor(tally.streak);
      setFlash({ kind: 'ok', text: `+${pts}`, id: index });
      setIndex((i) => i + 1);
    } else {
      setFlash({ kind: 'bad', text: tally.score > 0 ? '−1' : '✗', id: index });
      setWrongPick(color);
      locked.current = true;
      lockTimer.current = setTimeout(() => {
        locked.current = false;
        setWrongPick(null);
        setIndex((i) => i + 1);
      }, WRONG_LOCK_MS);
    }
  };

  const chooseRef = useRef(choose);
  chooseRef.current = choose;
  const optionsRef = useRef(c.options);
  optionsRef.current = c.options;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      const n = Number(e.key);
      if (!Number.isInteger(n) || n < 1) return;
      const color = optionsRef.current[n - 1];
      if (color === undefined) return;
      e.preventDefault();
      chooseRef.current(color);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const ruleText = c.rule === 'ink' ? 'RENGİNE bak' : 'YAZIYI oku';

  return (
    <div class="renktuzagi">
      <div class="rt-top">
        <div class="rt-score">
          <span>{tally.score}</span> puan
        </div>
        <div class={`rt-streak ${tally.streak >= 4 ? 'hot' : ''}`}>
          {tally.streak >= 2 ? `🔥 ${tally.streak} seri` : ' '}
        </div>
      </div>
      <div class={`rt-card ${flash?.kind ?? ''}`} key={index}>
        <div class={`rt-rule ${c.rule} ${ruleChanged ? 'changed' : ''}`}>{ruleText}</div>
        <div class="rt-word" style={{ color: COLORS[c.ink].hex }}>
          {COLORS[c.word].word}
        </div>
        {flash && (
          <div class={`rt-pop ${flash.kind}`} key={`${flash.id}-${flash.kind}`}>
            {flash.text}
          </div>
        )}
      </div>
      <div class={`rt-options ${c.options.length === 4 ? 'four' : ''}`}>
        {c.options.map((color, i) => (
          <button
            type="button"
            key={color}
            class={`rt-opt ${wrongPick === color ? 'wrong' : ''} ${wrongPick !== null && color === answerOf(c) ? 'right' : ''}`}
            style={{ '--c': COLORS[color].hex }}
            {...press(() => choose(color))}
            disabled={!running}
          >
            <span class="rt-swatch" />
            <span class="rt-label">{COLORS[color].label}</span>
            <kbd>{i + 1}</kbd>
          </button>
        ))}
      </div>
      <p class="hint">
        Kartın üstündeki talimata uy: <b>RENGİNE bak</b> ise yazının boyandığı rengi, <b>YAZIYI oku</b> ise yazanı seç. Klavyede 1–
        {c.options.length} tuşları.
      </p>
    </div>
  );
}
