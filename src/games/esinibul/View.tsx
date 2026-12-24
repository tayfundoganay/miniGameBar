import { useEffect, useRef, useState } from 'preact/hooks';
import type { RaceViewProps } from '../../core/types';
import { useChange, useKept } from '../kept';
import { BOARD_BONUS, PAIR_POINTS, PEEK_MS, SIZES, deal, scoreOf } from './logic';

export function EsiniBulView({ seed, level, running, reportScore }: RaceViewProps) {
  const [cols] = SIZES[level] ?? SIZES[1];
  const [boards, setBoards] = useKept('boards', 0);
  const [cards, setCards] = useKept('cards', () => deal(seed, 0, level));
  const [matched, setMatched] = useKept<Set<number>>('matched', () => new Set());
  const [open, setOpen] = useState<number[]>([]);
  const [miss, setMiss] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pairs = matched.size / 2;
  const score = scoreOf(boards, pairs, level);

  useChange(() => {
    setCards(deal(seed, 0, level));
  }, [seed, level]);
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);

  const flipBack = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    setOpen([]);
    setMiss(false);
  };

  const tap = (i: number) => {
    if (!running || matched.has(i) || open.includes(i)) return;
    // A third tap while a mismatch is showing closes it right away, so fast players aren't held up.
    if (open.length === 2) {
      flipBack();
      setOpen([i]);
      return;
    }
    if (open.length === 0) return setOpen([i]);
    const a = open[0];
    if (cards[a] === cards[i]) {
      const m = new Set(matched).add(a).add(i);
      setOpen([]);
      if (m.size === cards.length) {
        const b = boards + 1;
        setBoards(b);
        setMatched(new Set());
        setCards(deal(seed, b, level));
        reportScore(scoreOf(b, 0, level));
      } else {
        setMatched(m);
        reportScore(scoreOf(boards, m.size / 2, level));
      }
      return;
    }
    setOpen([a, i]);
    setMiss(true);
    timer.current = setTimeout(flipBack, PEEK_MS);
  };

  return (
    <div class="esinibul">
      <div class="hh-score">
        <span>{score}</span> puan · {boards} tablo
      </div>
      <div key={boards} data-fit class="eb-grid" style={{ '--c': cols } as any}>
        {cards.map((icon, i) => {
          const up = matched.has(i) || open.includes(i);
          return (
            <button
              key={i}
              type="button"
              class={`eb-card ${up ? 'up' : ''} ${matched.has(i) ? 'done' : ''} ${miss && open.includes(i) ? 'bad' : ''}`}
              onPointerDown={(e) => {
                e.preventDefault();
                tap(i);
              }}
            >
              <span class="eb-inner">
                <span class="eb-back">?</span>
                <span class="eb-face">{icon}</span>
              </span>
            </button>
          );
        })}
      </div>
      <p class="hint">Eş başına {PAIR_POINTS} puan, tabloyu bitirmek +{BOARD_BONUS}. Yanlış eşi beklemeden kapatmak için başka karta dokun.</p>
    </div>
  );
}
