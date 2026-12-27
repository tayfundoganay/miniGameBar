import { useEffect, useRef, useState } from 'preact/hooks';
import type { RaceViewProps } from '../../core/types';
import { useKept } from '../kept';
import {
  CLEAR_BONUS,
  LIVES,
  board,
  chord,
  initialProgress,
  minesLeft,
  open,
  scoreOf,
  toggleFlag,
  type MayinProgress,
  type Step,
} from './logic';
import './style.css';

const LONG_PRESS_MS = 380;

export function MayinView({ seed, level, running, reportScore, finish }: RaceViewProps) {
  const [progress, setProgress] = useKept<MayinProgress>('progress', () => initialProgress(seed, level));
  const [flagMode, setFlagMode] = useState(false);
  const [flash, setFlash] = useState<{ kind: 'ok' | 'bad'; text: string; id: number } | null>(null);
  const [shake, setShake] = useState(0);
  const press = useRef<{ i: number; timer: ReturnType<typeof setTimeout>; long: boolean } | null>(null);
  const b = board(seed, progress.index, level);
  const score = scoreOf(seed, level, progress);
  const over = progress.lives <= 0;

  useEffect(() => {
    if (!flash) return;
    const t = setTimeout(() => setFlash(null), 1300);
    return () => clearTimeout(t);
  }, [flash]);
  useEffect(() => () => clearTimeout(press.current?.timer), []);

  const apply = (step: Step) => {
    if (step.outcome === 'none') return;
    const next = step.progress;
    setProgress(next);
    const s = scoreOf(seed, level, next);
    if (s !== score) reportScore(s);
    if (step.outcome === 'boom') {
      setShake((k) => k + 1);
      setFlash({ kind: 'bad', text: `💥 Mayın! ${next.lives} can kaldı`, id: Date.now() });
    } else if (step.outcome === 'gameover') {
      setShake((k) => k + 1);
      setFlash({ kind: 'bad', text: '💥 Canların bitti', id: Date.now() });
      finish();
    } else if (step.outcome === 'cleared') {
      setFlash({ kind: 'ok', text: `Tarla temiz! +${CLEAR_BONUS} bonus`, id: Date.now() });
    }
  };

  const flag = (i: number) => {
    if (!running || over) return;
    const next = toggleFlag(progress, i);
    if (next !== progress) setProgress(next);
  };

  const activate = (i: number) => {
    if (!running || over) return;
    const c = progress.cells[i];
    if (c === 1) return apply(chord(seed, level, progress, i));
    if (flagMode) return flag(i);
    if (c === 0) apply(open(seed, level, progress, i));
  };

  const onDown = (i: number, e: PointerEvent) => {
    if (e.button === 2) return;
    clearTimeout(press.current?.timer);
    const entry = {
      i,
      long: false,
      timer: setTimeout(() => {
        entry.long = true;
        flag(i);
        navigator.vibrate?.(30);
      }, LONG_PRESS_MS),
    };
    press.current = entry;
  };
  const onUp = (i: number, e: PointerEvent) => {
    if (e.button === 2) return;
    const p = press.current;
    press.current = null;
    if (!p || p.i !== i) return;
    clearTimeout(p.timer);
    if (!p.long) activate(i);
  };
  const onLeave = () => {
    if (press.current) clearTimeout(press.current.timer);
    press.current = null;
  };

  const cellLabel = (i: number) => {
    const c = progress.cells[i];
    if (c === 2) return '🚩';
    if (c === 3) return '💥';
    if (c === 1 && b.counts[i] > 0) return String(b.counts[i]);
    if (over && c === 0 && b.mines[i]) return '💣';
    return '';
  };

  return (
    <div class="mayin">
      <div class="mn-bar">
        <span class="hh-score">
          <span>{score}</span> puan
        </span>
        <span class="mn-lives" aria-label={`${progress.lives} can`}>
          {Array.from({ length: LIVES }, (_, k) => (
            <span key={k} class={k < progress.lives ? '' : 'lost'}>
              ❤️
            </span>
          ))}
        </span>
        <span class="mn-left">💣 {minesLeft(seed, level, progress)}</span>
        <span class="mn-board">Tarla {progress.index + 1}</span>
      </div>
      <div class="mn-wrap">
        <div
          key={`${progress.index}-${shake}`}
          class={`mn-grid ${shake ? 'shake' : ''} ${flagMode ? 'flagging' : ''}`}
          style={{ gridTemplateColumns: `repeat(${b.w}, minmax(0, 1fr))`, width: `min(100%, ${b.w * 40}px)` }}
          onContextMenu={(e) => e.preventDefault()}
        >
          {progress.cells.map((c, i) => (
            <button
              type="button"
              key={i}
              class={`mn-cell s${c} ${c === 1 ? `n${b.counts[i]}` : ''}`}
              disabled={!running && c !== 1}
              onPointerDown={(e) => onDown(i, e)}
              onPointerUp={(e) => onUp(i, e)}
              onPointerLeave={onLeave}
              onContextMenu={(e) => {
                e.preventDefault();
                flag(i);
              }}
            >
              {cellLabel(i)}
            </button>
          ))}
        </div>
        {flash && (
          <div key={flash.id} class={`mn-flash ${flash.kind}`}>
            {flash.text}
          </div>
        )}
      </div>
      <div class="mn-tools">
        <button type="button" class={`btn small ${flagMode ? 'primary' : ''}`} disabled={!running || over} onClick={() => setFlagMode(!flagMode)}>
          🚩 Bayrak modu {flagMode ? 'açık' : 'kapalı'}
        </button>
      </div>
      <p class="hint">
        Dokun: aç. Basılı tut ya da sağ tık: bayrak. Bayrakları tamam olan bir sayıya dokunursan çevresi bir kerede açılır. Tarlayı
        bitirince yenisi gelir.
      </p>
    </div>
  );
}
