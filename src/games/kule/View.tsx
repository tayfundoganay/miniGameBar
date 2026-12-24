import { useEffect, useRef, useState } from 'preact/hooks';
import type { RaceViewProps } from '../../core/types';
import { useKept } from '../kept';
import { AREA, SPEEDS, START_W, drop, points, regrow, slidePos, type Block } from './logic';

const VISIBLE = 9; // rows of the tower kept on screen
const HUES = [330, 300, 270, 240, 210, 180, 150, 120, 90, 60, 30, 0];

export function KuleView({ running, reportScore, finish, level }: RaceViewProps) {
  const speed = SPEEDS[Math.max(0, Math.min(2, level))];
  const [tower, setTower] = useKept<Block[]>('tower', [{ x: (AREA - START_W) / 2, w: START_W }]);
  const [score, setScore] = useKept('score', 0);
  const [combo, setCombo] = useKept('combo', 0);
  const [cut, setCut] = useState<{ block: Block; row: number; id: number } | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const [over, setOver] = useKept('over', false);
  const [, setFrame] = useState(0);
  const startedAt = useRef<number | null>(null);
  const top = tower[tower.length - 1];

  // The sliding block's position comes from time, so it is smooth and frame-rate independent.
  useEffect(() => {
    if (!running || over) return;
    if (startedAt.current === null) startedAt.current = performance.now();
    let raf = 0;
    const loop = () => {
      setFrame((f) => f + 1);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [running, over, tower.length]);

  const fromLeft = tower.length % 2 === 1;
  const t = startedAt.current === null ? 0 : (performance.now() - startedAt.current) / 1000;
  const cur: Block = { x: slidePos(t, top.w, speed * (1 + tower.length * 0.02), fromLeft), w: top.w };

  const place = () => {
    if (!running || over) return;
    const res = drop(top, cur);
    if (!res) {
      setCut({ block: cur, row: tower.length, id: Date.now() });
      setOver(true);
      setFlash('Iskaladın!');
      finish();
      return;
    }
    const nextCombo = res.perfect ? combo + 1 : 0;
    const gained = points(res.perfect, combo);
    const block = res.perfect ? regrow(res.block, nextCombo) : res.block;
    if (!res.perfect) {
      // The overhang falls off.
      const left = cur.x < top.x ? { x: cur.x, w: top.x - cur.x } : { x: top.x + top.w, w: cur.x + cur.w - (top.x + top.w) };
      setCut({ block: left, row: tower.length, id: Date.now() });
    }
    setFlash(res.perfect ? (nextCombo > 1 ? `Kusursuz x${nextCombo}!` : 'Kusursuz!') : null);
    setCombo(nextCombo);
    setTower([...tower, block]);
    const s = score + gained;
    setScore(s);
    reportScore(s);
    startedAt.current = performance.now();
  };

  const placeRef = useRef(place);
  placeRef.current = place;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || (e.code !== 'Space' && e.key !== 'Enter')) return;
      e.preventDefault();
      placeRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const base = Math.max(0, tower.length - VISIBLE + 1);
  const rows = tower.slice(base);
  const rowStyle = (b: Block, row: number) => ({
    left: `${b.x}%`,
    width: `${b.w}%`,
    bottom: `${(row - base) * 10}%`,
    background: `hsl(${HUES[row % HUES.length]} 75% 62%)`,
  });

  return (
    <div class="kule">
      <div class="hh-score">
        <span>{score}</span> puan · {tower.length - 1} kat
      </div>
      <div
        data-fit class="kl-area"
        onPointerDown={(e) => {
          e.preventDefault();
          place();
        }}
      >
        {rows.map((b, k) => (
          <div key={base + k} class={`kl-block ${base + k === tower.length - 1 && k > 0 ? 'landed' : ''}`} style={rowStyle(b, base + k)} />
        ))}
        {!over && running && <div class="kl-block moving" style={rowStyle(cur, tower.length)} />}
        {cut && <div key={cut.id} class="kl-block falling" style={rowStyle(cut.block, cut.row)} />}
        {flash && <div class="kl-flash">{flash}</div>}
      </div>
      <p class="hint">Blok kulenin tam üstüne gelince dokun ya da Boşluk'a bas. Taşan kısım kesilir; kusursuz bırakışlar bonus puan verir ve bloğu biraz büyütür.</p>
    </div>
  );
}
