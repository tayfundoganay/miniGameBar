import { useRef, useState } from 'preact/hooks';
import type { RaceViewProps } from '../../core/types';
import { useChange, useKept, useKeptRef } from '../kept';
import { BOARD_BONUS, SIDES, board, reshuffle, reshuffles, scoreOf } from './logic';

const WRONG_LOCK_MS = 500;

export function SayiAviView({ seed, level, running, reportScore }: RaceViewProps) {
  const side = SIDES[level] ?? SIDES[1];
  const total = side * side;
  const [boards, setBoards] = useKept('boards', 0);
  const [cells, setCells] = useKept('cells', () => board(seed, 0, level));
  const [found, setFound] = useKept('found', 0);
  const [wrong, setWrong] = useState<number | null>(null);
  const [cleared, setCleared] = useState(0);
  const steps = useKeptRef('steps', 0);
  const locked = useRef(false);
  const score = scoreOf(boards, found, level);

  useChange(() => {
    setCells(board(seed, 0, level));
  }, [seed, level]);

  const tap = (cell: number) => {
    if (!running || locked.current) return;
    const n = cells[cell];
    if (n <= found) return;
    if (n !== found + 1) {
      setWrong(cell);
      locked.current = true;
      setTimeout(() => {
        locked.current = false;
        setWrong(null);
      }, WRONG_LOCK_MS);
      return;
    }
    if (n === total) {
      const b = boards + 1;
      setBoards(b);
      setFound(0);
      setCells(board(seed, b, level));
      setCleared(Date.now());
      reportScore(scoreOf(b, 0, level));
      return;
    }
    setFound(n);
    if (reshuffles(level)) setCells(reshuffle(cells, n, seed, ++steps.current));
    reportScore(scoreOf(boards, n, level));
  };

  return (
    <div class="sayiavi">
      <div class="hh-score">
        <span>{score}</span> puan · {boards} tablo
      </div>
      <div class="sa-next">
        Sıradaki: <b>{found + 1}</b>
      </div>
      <div key={boards} data-fit class={`sa-grid ${cleared ? 'fresh' : ''}`} style={{ '--n': side } as any}>
        {cells.map((n, i) => (
          <button
            key={i}
            type="button"
            class={`sa-cell ${n <= found ? 'done' : ''} ${wrong === i ? 'bad' : ''}`}
            onPointerDown={(e) => {
              e.preventDefault();
              tap(i);
            }}
          >
            {n}
          </button>
        ))}
      </div>
      <p class="hint">1’den başlayıp sırayla dokun. Tabloyu bitirmek +{BOARD_BONUS} bonus. Yanlış dokunuş seni bir an dondurur.</p>
    </div>
  );
}
