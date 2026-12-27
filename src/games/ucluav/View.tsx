import { useEffect, useRef, useState } from 'preact/hooks';
import type { VersusViewProps } from '../../core/types';
import { press } from '../arena/kit';
import { Head, Scores, useBeat, usePeople } from '../parti/kit';
import { LEVELS, WIN, active, traits, type Card, type UcluAction, type UcluState } from './logic';
import './style.css';

const COLORS = ['#e0455e', '#2f6fe0', '#1f9d6b'];
const NAMES = [
  ['kırmızı', 'mavi', 'yeşil'],
  ['bir', 'iki', 'üç'],
  ['küp', 'top', 'üçgen'],
  ['dolu', 'çizgili', 'boş'],
];

/** One symbol. Shape: cube, ball or triangle; filling: solid, striped or empty. */
function Symbol({ color, shape, fill }: { color: number; shape: number; fill: number }) {
  const c = COLORS[color];
  const body = fill === 0 ? c : fill === 1 ? `url(#uc-stripes-${color})` : '#fff0';
  const line = { stroke: c, 'stroke-width': 3, 'stroke-linejoin': 'round' as const };
  return (
    <svg viewBox="0 0 40 40" aria-hidden="true">
      {shape === 0 && (
        <>
          <path d="M20 3L35 11V28L20 37L5 28V11Z" fill={body} {...line} />
          <path d="M5 11L20 19L35 11M20 19V37" fill="none" {...line} stroke={fill === 0 ? '#ffffffb0' : c} stroke-width={2.4} />
        </>
      )}
      {shape === 1 && <circle cx="20" cy="20" r="16" fill={body} {...line} />}
      {shape === 2 && <path d="M20 4L37 35H3Z" fill={body} {...line} />}
    </svg>
  );
}

function Face({ card }: { card: Card }) {
  const [color, count, shape, fill] = traits(card);
  return (
    <>
      {Array.from({ length: count + 1 }, (_, i) => (
        <Symbol key={i} color={color} shape={shape} fill={fill} />
      ))}
    </>
  );
}

const describe = (card: Card, four: boolean) => {
  const [c, n, s, f] = traits(card);
  return `${NAMES[1][n]} ${four ? `${NAMES[3][f]} ` : ''}${NAMES[0][c]} ${NAMES[2][s]}`;
};

export function UcluAvView({ state, me, players, send, live, now }: VersusViewProps<UcluState, UcluAction>) {
  useBeat(200);
  const people = usePeople(players, me);
  const L = LEVELS[state.level];
  const [picks, setPicks] = useState<Card[]>([]);
  const sentAt = useRef(0);
  const ids = active(state);
  const playing = live && ids.includes(me);
  const wait = Math.max(0, (state.locked[me] ?? 0) - now());
  const can = playing && state.phase === 'play' && wait <= 0;
  const last = state.last;

  // Cards that left the table, or an answer from the host, clear the choice.
  useEffect(() => setPicks([]), [last?.n, state.phase]);

  const tap = (c: Card) => {
    if (!can) return;
    // Three cards are on their way to the host: wait for its answer a moment.
    if (picks.length === 3 && Date.now() - sentAt.current < 1200) return;
    const base = picks.length === 3 ? [] : picks;
    const next = base.includes(c) ? base.filter((x) => x !== c) : [...base, c];
    setPicks(next);
    if (next.length === 3) {
      sentAt.current = Date.now();
      send({ t: 'claim', cards: next });
    }
  };

  const msg = () => {
    if (state.phase === 'ready') return 'Hazır ol… Aynı ya da hep farklı üç kartı ara!';
    if (state.phase === 'over') return 'Süre bitti!';
    if (state.phase === 'flash' && last) return `${people.name(last.p)}: üçlü! +${WIN}`;
    if (wait > 0) return `Üçlü değil! −${L.loss} · ${Math.ceil(wait / 1000)} sn bekle`;
    if (last && !last.ok && last.p !== me) return `${people.real(last.p)} yanıldı 😬`;
    if (state.hint.length) return '💡 Parlayan kart bir üçlünün parçası';
    return playing ? `${picks.length}/3 kart seçtin` : 'İzliyorsun.';
  };

  return (
    <div class="prt uc">
      <svg width="0" height="0" class="uc-defs" aria-hidden="true">
        {COLORS.map((c, i) => (
          <pattern key={c} id={`uc-stripes-${i}`} width="5" height="5" patternUnits="userSpaceOnUse">
            <rect width="2.2" height="5" fill={c} />
          </pattern>
        ))}
      </svg>
      <Head title="Üçlüyü ilk sen gör" note={L.traits === 3 ? 'Renk, sayı, şekil: ya hep aynı ya hep farklı' : 'Renk, sayı, şekil, dolgu: ya hep aynı ya hep farklı'} end={state.phase === 'ready' ? state.phaseEnd : state.phase === 'over' ? 0 : state.endAt} now={now()} />
      <div class={`uc-board n${L.size} ${wait > 0 ? 'locked' : ''}`} data-fit>
        {state.phase === 'ready'
          ? state.board.map((_, i) => <span key={i} class="uc-card back" />)
          : state.board.map((c) => {
              const won = (state.phase === 'flash' && last?.cards.includes(c)) || (state.phase === 'over' && state.hint.includes(c));
              return (
                <button key={c} type="button" class={`uc-card ${picks.includes(c) ? 'on' : ''} ${won ? 'won' : ''} ${state.phase === 'play' && state.hint.includes(c) ? 'hint-card' : ''}`} style={won && last && state.phase === 'flash' ? ({ '--pc': people.color(last.p) } as Record<string, string>) : undefined} disabled={!can} aria-pressed={picks.includes(c)} aria-label={describe(c, L.traits === 4)} {...press(() => tap(c))}>
                  <Face card={c} />
                </button>
              );
            })}
      </div>
      <p class={`status ${wait > 0 ? 'uc-bad' : state.phase === 'flash' ? 'mine' : ''}`} data-fit-end aria-live="polite">
        {msg()}
      </p>
      <Scores ids={state.players} scores={state.scores} gone={state.gone} people={people} me={me} />
    </div>
  );
}
