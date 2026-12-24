import { useEffect, useRef } from 'preact/hooks';
import type { RaceViewProps } from '../../core/types';
import { useKept } from '../kept';
import { useSwipe, type Dir } from '../arena/kit';
import { SIDE, beside, cardAt, harm, init, near, step, type Card, type Dungeon } from './logic';
import './style.css';

const FACES: Record<Card['kind'], { icon: string; name: string }> = {
  monster: { icon: '👹', name: 'Canavar' },
  boss: { icon: '🐲', name: 'Ejderha' },
  sword: { icon: '🗡️', name: 'Kılıç' },
  potion: { icon: '🧪', name: 'İksir' },
  gold: { icon: '🪙', name: 'Altın' },
  bomb: { icon: '💣', name: 'Bomba' },
};
/** Weaker monsters look weaker. */
const MONSTERS = ['🐀', '🦇', '🕷️', '👺', '👹'];
const faceOf = (c: Card) => (c.kind === 'monster' ? MONSTERS[Math.min(MONSTERS.length - 1, Math.floor((c.v - 1) / 2))] : FACES[c.kind].icon);
const KEYS: Record<string, Dir> = { ArrowUp: 'u', ArrowDown: 'd', ArrowLeft: 'l', ArrowRight: 'r', w: 'u', s: 'd', a: 'l', d: 'r' };
const DELTA: Record<Dir, [number, number]> = { u: [0, -1], d: [0, 1], l: [-1, 0], r: [1, 0] };
const place = (i: number) => ({ left: `${((i % SIDE) * 100) / SIDE}%`, top: `${(Math.floor(i / SIDE) * 100) / SIDE}%` });

export function ZindanView({ seed, level, running, reportScore, finish }: RaceViewProps) {
  const [d, setD] = useKept<Dungeon>('d', () => init(seed, level));

  const go = (to: number) => {
    if (!running || to < 0) return;
    const n = step(d, to, seed, level);
    if (!n) return;
    setD(n);
    if (n.gold !== d.gold) reportScore(n.gold);
    if (n.dead) finish();
  };
  const steer = (dir: Dir) => go(beside(d.hero, ...DELTA[dir]));
  const ref = useRef(steer);
  ref.current = steer;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      const dir = KEYS[e.key.length === 1 ? e.key.toLowerCase() : e.key];
      if (!dir || t?.tagName === 'INPUT' || t?.tagName === 'TEXTAREA' || e.ctrlKey || e.metaKey) return;
      e.preventDefault();
      // One step a press: holding a key must not walk into a dragon.
      if (!e.repeat) ref.current(dir);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const swiped = useRef(false);
  const swipe = useSwipe({
    playing: running,
    dir: null,
    onDir: (dir) => {
      if (swiped.current) return;
      swiped.current = true;
      steer(dir);
    },
  });

  const next = cardAt(seed, d.dealt, level);
  const reachable = near(d.hero);
  // Drawn in deck order, so a sliding card keeps its element and moves smoothly.
  const shown = d.cards.flatMap((c, i) => (c ? [{ c, i }] : [])).sort((a, b) => a.c.id - b.c.id);

  return (
    <div class="zn">
      <div class="hh-score">
        <span>{d.gold}</span> altın · {d.steps} adım
        {d.dead && <b class="yl-dead"> · Zindanda kaldın!</b>}
      </div>
      <div class="zn-stats">
        <div class={`zn-hp ${d.hp <= d.max / 3 ? 'low' : ''}`} style={{ '--hp': `${(d.hp / d.max) * 100}%` } as any}>
          <i />
          <span>
            ❤️ {d.hp}/{d.max}
          </span>
        </div>
        <span class="zn-stat" title="Kılıcının gücü">
          🗡️ {d.sword}
        </span>
      </div>
      <div
        data-fit
        class="zn-board"
        {...swipe}
        onTouchStart={(e) => {
          swiped.current = false;
          swipe.onTouchStart(e);
        }}
      >
        {shown.map(({ c, i }) => {
          const close = reachable.includes(i);
          const hurt = harm(d, c);
          const danger = c.kind === 'monster' || c.kind === 'boss' || c.kind === 'bomb';
          return (
            <button
              type="button"
              key={c.id}
              class={`zn-card k-${c.kind} ${close ? 'near' : ''}`}
              style={place(i)}
              disabled={!running || !close || d.dead}
              onClick={() => go(i)}
              aria-label={`${FACES[c.kind].name} ${c.v}`}
            >
              <span class="e">{faceOf(c)}</span>
              <span class="zn-v">{c.v}</span>
              {c.kind === 'bomb' && <span class="zn-fuse">⏳{c.fuse}</span>}
              {close && danger && <span class={`zn-harm ${hurt ? (hurt >= d.hp ? 'dies' : '') : 'free'}`}>{hurt ? (hurt >= d.hp ? '☠️ ölürsün' : `−${hurt} can`) : 'zararsız'}</span>}
            </button>
          );
        })}
        <div class="zn-card zn-hero" style={place(d.hero)}>
          <span class="e">{d.dead ? '💀' : '🧙'}</span>
        </div>
        {d.blast.map((b, k) => (
          <i key={`${d.steps}-${k}`} class="zn-blast" style={place(b)} />
        ))}
        {d.log && (
          <div key={d.steps} class={`zn-log ${d.log.good ? 'good' : ''}`}>
            {d.log.text}
          </div>
        )}
      </div>
      <div class="zn-next" data-fit-end>
        Sıradaki
        <span class={`zn-next-card k-${next.kind}`}>
          {faceOf(next)} {FACES[next.kind].name} {next.v}
        </span>
      </div>
      <p class="hint">Yanındaki karta dokun, kaydır ya da ok tuşlarını kullan. Kartlar yürüdüğün yöne kayar, boşluğa sıradaki kart gelir.</p>
    </div>
  );
}
