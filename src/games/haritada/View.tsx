import { useEffect, useRef, useState } from 'preact/hooks';
import type { VersusViewProps } from '../../core/types';
import { Head, Ready, Scores, pc, useBeat, usePeople } from '../parti/kit';
import { CLOSEST_BONUS, EAST, NORTH, SOUTH, WEST, active, type HaritaAction, type HaritaState, type Pin } from './logic';
import { OUTLINE } from './shape';
import './style.css';

/** Degrees to drawing units; longitudes are narrower than latitudes at 39° north. */
const KX = 100 * Math.cos((39 * Math.PI) / 180);
const KY = 100;
const W = (EAST - WEST) * KX;
const H = (NORTH - SOUTH) * KY;
const toX = (lon: number) => (lon - WEST) * KX;
const toY = (lat: number) => (NORTH - lat) * KY;
const LAND = OUTLINE.map((r) => `M${r.split(' ').map((p) => p.split(',').map(Number)).map(([x, y]) => `${toX(x).toFixed(1)} ${toY(y).toFixed(1)}`).join('L')}Z`).join('');

function Needle({ at, color, letter, big }: { at: Pin; color: string; letter: string; big?: boolean }) {
  return (
    <g class={`hr-pin ${big ? 'mine' : ''}`} transform={`translate(${toX(at[0])} ${toY(at[1])})`}>
      <g>
        <path d="M0 0L-15 -27H15Z" fill={color} stroke="#10131c" stroke-width="3" />
        <rect x="-21" y="-66" width="42" height="42" rx="5" fill={color} stroke="#10131c" stroke-width="3" />
        <text y="-35" text-anchor="middle">{letter}</text>
      </g>
    </g>
  );
}

export function HaritaView({ state, me, players, send, live, now, secret }: VersusViewProps<HaritaState, HaritaAction>) {
  useBeat();
  const people = usePeople(players, me);
  const ids = active(state);
  const svg = useRef<SVGSVGElement>(null);
  const [drag, setDrag] = useState<Pin | null>(null);
  const [sent, setSent] = useState<Pin | null>(null);
  useEffect(() => {
    setDrag(null);
    setSent(null);
  }, [state.round, state.phase]);

  const playing = live && ids.includes(me);
  const sure = state.ready.includes(me);
  const canPin = playing && state.phase === 'guess' && !sure;
  const mine = state.phase === 'guess' ? (drag ?? sent ?? (secret as Pin | null)) : null;
  const last = state.phase !== 'guess' ? state.last : null;
  const letter = (p: string) => people.real(p).slice(0, 1).toLocaleUpperCase('tr');

  const where = (e: PointerEvent): Pin => {
    const box = svg.current!.getBoundingClientRect();
    const clamp = (v: number) => Math.min(0.999, Math.max(0.001, v));
    return [WEST + clamp((e.clientX - box.left) / box.width) * (EAST - WEST), NORTH - clamp((e.clientY - box.top) / box.height) * (NORTH - SOUTH)];
  };
  const down = (e: PointerEvent) => {
    if (!canPin || e.button) return;
    svg.current!.setPointerCapture(e.pointerId);
    setDrag(where(e));
  };
  const move = (e: PointerEvent) => drag && canPin && setDrag(where(e));
  const up = (e: PointerEvent) => {
    if (!drag) return;
    const at = where(e);
    setDrag(null);
    if (!canPin) return;
    setSent(at);
    send({ t: 'pin', r: state.round, at });
  };

  return (
    <div class="prt hr">
      <Head title={`${state.round + 1}/${state.rounds}. yer`} note={state.phase === 'guess' ? `${state.placed.length}/${ids.length} iğne kondu` : 'Doğru yer açıldı'} end={state.phaseEnd} now={now()} hurry={state.phase === 'guess'} />
      <p class="prt-big hr-ask" key={state.round}>
        📍 {last ? last.place[0] : state.ask}
        {last?.place[3] && <small>{last.place[3]}</small>}
      </p>

      <svg ref={svg} class={`hr-map ${canPin ? 'can' : ''}`} viewBox={`0 0 ${W.toFixed(0)} ${H.toFixed(0)}`} role="img" aria-label="Boş Türkiye haritası" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => setDrag(null)}>
        <path class="hr-side" d={LAND} transform="translate(7 9)" />
        <path class="hr-land" d={LAND} />
        {last && (
          <>
            {Object.entries(last.pins).map(([p, at]) => (
              <line key={`l${p}`} class="hr-line" x1={toX(at[0])} y1={toY(at[1])} x2={toX(last.place[1])} y2={toY(last.place[2])} stroke={people.color(p)} />
            ))}
            <circle class="hr-ring" cx={toX(last.place[1])} cy={toY(last.place[2])} r="34" />
            <circle class="hr-spot" cx={toX(last.place[1])} cy={toY(last.place[2])} r="11" />
            {Object.entries(last.pins).map(([p, at]) => (
              <Needle key={p} at={at} color={people.color(p)} letter={letter(p)} big={p === me} />
            ))}
          </>
        )}
        {mine && <Needle at={mine} color={people.color(me)} letter={letter(me)} big />}
      </svg>

      {state.phase === 'guess' && playing && (
        <button type="button" class="btn primary prt-ready" disabled={!mine || sure} onClick={() => send({ t: 'ready', r: state.round })}>
          {sure ? `Diğerleri bekleniyor (${state.ready.length}/${ids.length})` : mine ? 'Eminim ✔' : 'Haritaya dokun'}
        </button>
      )}
      {last && (
        <ol class="hr-list">
          {ids
            .slice()
            .sort((a, b) => (last.km[a] ?? 9999) - (last.km[b] ?? 9999))
            .map((p) => (
              <li key={p} class={p === me ? 'me' : ''} style={pc(people.color(p))}>
                <span class="prt-dot" />
                <span class="prt-pname">{people.name(p)}</span>
                <span class="muted">{p in last.km ? `${last.km[p]} km` : 'iğne yok'}</span>
                <b>
                  +{last.gained[p] ?? 0}
                  {last.closest.includes(p) && <small title={`En yakın: +${CLOSEST_BONUS}`}> 🎯</small>}
                </b>
              </li>
            ))}
        </ol>
      )}
      {state.phase === 'reveal' && <Ready done={state.ready} all={ids} me={live ? me : ''} onReady={() => send({ t: 'ready', r: state.round })} />}
      <Scores ids={state.players} scores={state.scores} gone={state.gone} people={people} me={me} mark={(p) => (state.phase === 'guess' && state.placed.includes(p) ? '📍' : state.asleep.includes(p) ? '😴' : null)} />
    </div>
  );
}
