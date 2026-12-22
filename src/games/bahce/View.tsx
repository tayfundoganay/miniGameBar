import { useEffect, useState } from 'preact/hooks';
import { secondsLeft } from '../../core/ranking';
import type { VersusViewProps } from '../../core/types';
import { colorOf } from '../../ui/colors';
import { EMPTY, ROCK, counts, grow, type BahceAction, type BahceState } from './logic';
import './style.css';

const PLANTS = ['🌷', '🌻', '🌵', '🍄'];

export function BahceView({ state, me, players, send, live, now }: VersusViewProps<BahceState, BahceAction>) {
  const [, setT] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setT((x) => x + 1), 250);
    return () => clearInterval(t);
  }, []);
  const player = (seat: number) => players.find((p) => p.id === state.seats[seat]);
  const color = (seat: number) => colorOf(player(seat)?.color);
  const mySeat = state.seats.indexOf(me);
  const myTurn = live && !state.over && mySeat === state.turn;
  const n = counts(state);
  const left = secondsLeft(state.phaseEnd, now());
  const preview = grow(state.cells, state.n);
  const grown = new Set(state.grown);

  let status: string;
  if (state.over) status = '🏁 Hasat zamanı!';
  else if (myTurn) status = 'Sıra sende: boş bir parsele tohum ek';
  else status = `${player(state.turn)?.name ?? '?'} tohum ekiyor…`;

  return (
    <div class="bh">
      <div class="dortle-seats">
        {state.seats.map((id, seat) => (
          <div key={id} class={`seat ${!state.over && state.turn === seat ? 'active' : ''} ${state.gone.includes(id) ? 'away' : ''}`}>
            <span class="disc mini" style={{ background: color(seat) }} />
            {PLANTS[seat]} {player(seat)?.name ?? '?'}
            {id === me && <em> (sen)</em>}
            <b class="kutu-count">{n[seat]}</b>
          </div>
        ))}
      </div>
      <div class="bh-top">
        <span class="muted">
          Tur {state.round}/{state.rounds}
        </span>
        <p class={`status ${myTurn ? 'mine' : ''}`}>{status}</p>
        <div class={`kv-timer ${left !== null && left <= 5 ? 'low' : ''}`}>{state.over ? '🏁' : (left ?? '…')}</div>
      </div>
      <div data-fit class="bh-grid" style={{ '--n': state.n } as any}>
        {state.cells.map((c, i) => {
          const soon = !state.over && preview.cells[i] !== c ? preview.cells[i] : null;
          return (
            <button
              key={i}
              type="button"
              class={`bh-cell ${c === ROCK ? 'rock' : c >= 0 ? 'own' : ''} ${grown.has(i) ? 'grown' : ''} ${state.lastSeed === i ? 'seed' : ''} ${myTurn && c === EMPTY ? 'can' : ''}`}
              style={{ '--c': c >= 0 ? color(c) : 'transparent', '--soon': soon !== null && soon >= 0 ? color(soon) : 'transparent' } as any}
              disabled={!myTurn || c !== EMPTY}
              onClick={() => send({ cell: i })}
            >
              {c === ROCK ? '🪨' : c >= 0 ? PLANTS[c] : ''}
              {soon !== null && soon >= 0 && <i class="bh-soon" />}
            </button>
          );
        })}
      </div>
      <p class="hint">
        Herkes ekince bahçe büyür: aynı renkten 2+ komşusu olan boş parsel filizlenir, 3 düşman komşusu olan bitki onlara geçer. Halkalı parseller bir sonraki büyümede değişecek yerler.
      </p>
    </div>
  );
}
