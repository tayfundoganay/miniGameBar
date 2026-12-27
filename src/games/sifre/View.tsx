import { useEffect, useRef, useState } from 'preact/hooks';
import type { RaceViewProps } from '../../core/types';
import { useKept } from '../kept';
import { MAX_GUESSES, codeLength, crackPoints, guess, initialProgress, type SifreProgress } from './logic';
import { press } from '../arena/kit';
import './style.css';

/** Note a player keeps per digit: unknown, ruled out, or surely in the code. */
type Note = 0 | 1 | 2;
const DIGITS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'];
const NOTE_LABEL = ['', 'yok', 'var'];

export function SifreView({ seed, level, running, reportScore }: RaceViewProps) {
  const len = codeLength(level);
  const [progress, setProgress] = useKept<SifreProgress>('progress', initialProgress);
  const [typed, setTyped] = useKept('typed', '');
  const [notes, setNotes] = useKept<Note[]>('notes', () => Array(10).fill(0));
  const [noteMode, setNoteMode] = useState(false);
  const [flash, setFlash] = useState<{ kind: 'ok' | 'bad' | 'info'; text: string; id: number } | null>(null);
  const listRef = useRef<HTMLOListElement>(null);

  useEffect(() => {
    if (!flash) return;
    const t = setTimeout(() => setFlash(null), flash.kind === 'info' ? 1200 : 1800);
    return () => clearTimeout(t);
  }, [flash]);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' });
  }, [progress.attempts.length]);

  const cycleNote = (d: string) => {
    const i = Number(d);
    setNotes((n) => n.map((v, j) => (j === i ? (((v + 1) % 3) as Note) : v)));
  };

  const pressDigit = (d: string) => {
    if (!running) return;
    if (noteMode) return cycleNote(d);
    if (typed.includes(d) || typed.length >= len) return;
    setTyped(typed + d);
  };

  const back = () => running && setTyped((t) => t.slice(0, -1));

  const submit = () => {
    if (!running) return;
    if (typed.length < len) {
      setFlash({ kind: 'info', text: `${len} farklı rakam yaz`, id: Date.now() });
      return;
    }
    const r = guess(seed, level, progress, typed);
    if (r.outcome === 'repeat') {
      setFlash({ kind: 'info', text: 'Bunu zaten denedin', id: Date.now() });
      return;
    }
    if (r.outcome === 'invalid') return;
    setTyped('');
    setProgress(r.progress);
    if (r.progress.score !== progress.score) reportScore(r.progress.score);
    if (r.outcome === 'cracked') {
      setFlash({ kind: 'ok', text: `Kırıldı! +${r.points}`, id: Date.now() });
      setNotes(Array(10).fill(0));
    } else if (r.outcome === 'failed') {
      setFlash({ kind: 'bad', text: `Haklar bitti. Şifre ${r.code} idi`, id: Date.now() });
      setNotes(Array(10).fill(0));
    }
  };

  // Keyboard: digits, Backspace, Enter; N toggles note mode.
  const handlers = useRef({ pressDigit, back, submit, setNoteMode });
  handlers.current = { pressDigit, back, submit, setNoteMode };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const h = handlers.current;
      if (/^\d$/.test(e.key)) h.pressDigit(e.key);
      else if (e.key === 'Backspace') h.back();
      else if (e.key === 'Enter') h.submit();
      else if (e.key === 'n' || e.key === 'N') h.setNoteMode((m) => !m);
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const left = MAX_GUESSES - progress.attempts.length;
  const nextPoints = crackPoints(progress.attempts.length + 1);

  return (
    <div class="sifre">
      <div class="hh-score">
        <span>{progress.score}</span> puan · {progress.cracked} şifre
      </div>
      <div class="sf-panel">
        <div class="sf-head">
          <span>Şifre #{progress.index + 1}</span>
          <span class={left <= 3 ? 'sf-warn' : ''}>
            {left} hak · şimdi bilirsen +{nextPoints}
          </span>
        </div>
        <ol class="sf-list" ref={listRef}>
          {progress.attempts.length === 0 && (
            <li class="sf-empty">
              {len} farklı rakamdan oluşan şifreyi tahmin et. 🟢 doğru rakam doğru yerde, 🟡 doğru rakam yanlış yerde.
            </li>
          )}
          {progress.attempts.map((a, i) => (
            <li key={`${progress.index}-${i}`} class="sf-row">
              <span class="sf-n">{i + 1}.</span>
              <span class="sf-digits">
                {a.guess.split('').map((d, j) => (
                  <span key={j} class={`sf-d note-${notes[Number(d)]}`}>
                    {d}
                  </span>
                ))}
              </span>
              <span class="sf-fb" aria-label={`${a.fb.exact} yerinde, ${a.fb.near} var ama yeri yanlış`}>
                <span class="peg exact">{a.fb.exact}</span>
                <span class="peg near">{a.fb.near}</span>
                {a.fb.exact === 0 && a.fb.near === 0 && <span class="sf-none">hiçbiri yok</span>}
              </span>
            </li>
          ))}
        </ol>
        <div class="sf-slots">
          {Array.from({ length: len }, (_, i) => (
            <span key={i} class={`sf-slot ${typed[i] ? 'filled' : ''} ${i === typed.length ? 'cur' : ''}`}>
              {typed[i] ?? ''}
            </span>
          ))}
        </div>
        {flash && (
          <div key={flash.id} class={`sf-flash ${flash.kind}`}>
            {flash.text}
          </div>
        )}
      </div>
      <div class={`sf-pad ${noteMode ? 'noting' : ''}`}>
        {DIGITS.map((d) => (
          <button
            type="button"
            key={d}
            class={`sf-key note-${notes[Number(d)]}`}
            disabled={!running || (!noteMode && typed.includes(d))}
            {...press(() => pressDigit(d))}
          >
            {d}
            {notes[Number(d)] > 0 && <small>{NOTE_LABEL[notes[Number(d)]]}</small>}
          </button>
        ))}
        <button type="button" class={`sf-key fn ${noteMode ? 'on' : ''}`} disabled={!running} {...press(() => setNoteMode(!noteMode))}>
          ✏️ Not
        </button>
        <button type="button" class="sf-key fn" disabled={!running || !typed} {...press(back)}>
          ⌫
        </button>
        <button type="button" class="sf-key go" disabled={!running || typed.length < len} {...press(submit)}>
          Dene
        </button>
      </div>
      <p class="hint">
        {noteMode
          ? 'Not modu: rakama dokundukça "yok" → "var" → boş olarak işaretlenir. Tekrar ✏️ ile tahmine dön.'
          : 'Klavyeden rakam, ⌫ ve Enter kullanabilirsin. N tuşu not modunu açar.'}
      </p>
    </div>
  );
}
