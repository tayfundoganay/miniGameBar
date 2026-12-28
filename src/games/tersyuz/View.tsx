import type { VersusViewProps } from '../../core/types';
import { colorOf } from '../../ui/colors';
import { counts, legalMoves, type TersYuzAction, type TersYuzState } from './logic';
import './style.css';

export function TersYuzView({ state, me, players, send, live }: VersusViewProps<TersYuzState, TersYuzAction>) {
  const { n } = state;
  const mySeat = state.seats.indexOf(me);
  const myTurn = live && !state.over && mySeat === state.turn;
  const legal = new Set(myTurn ? legalMoves(state.board, n, mySeat) : []);
  const player = (seat: number) => players.find((p) => p.id === state.seats[seat]);
  const nameOf = (seat: number) => player(seat)?.name ?? '?';
  const colorFor = (seat: number) => colorOf(player(seat)?.color);
  const [a, b] = counts(state);
  const flipped = new Set(state.flipped);

  let status: string;
  if (state.over) {
    if (a === b) status = 'Berabere!';
    else {
      const w = a > b ? 0 : 1;
      status = state.seats[w] === me ? 'Kazandın! 🎉' : `${nameOf(w)} kazandı`;
    }
  } else if (myTurn) {
    status = state.passed !== null ? `${nameOf(state.passed)} oynayamadı, sıra yine sende` : 'Sıra sende: parlayan bir kareye taş koy';
  } else if (mySeat < 0) status = `Sıra: ${nameOf(state.turn)} (izliyorsun)`;
  else status = state.passed === mySeat ? `Hamlen yoktu, ${nameOf(state.turn)} tekrar oynuyor…` : `${nameOf(state.turn)} düşünüyor…`;

  return (
    <div class="tersyuz">
      <div class="dortle-seats">
        {[0, 1].map((seat) => (
          <div key={seat} class={`seat ${!state.over && state.turn === seat ? 'active' : ''}`}>
            <span class="ty-disc mini" style={{ background: colorFor(seat) }} />
            {nameOf(seat)}
            {state.seats[seat] === me && <em> (sen)</em>}
            <b class="ty-count">{seat === 0 ? a : b}</b>
          </div>
        ))}
      </div>
      <p class={`status ${myTurn ? 'mine' : ''}`} aria-live="polite">
        {status}
      </p>
      <div data-fit class="ty-board" style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))`, width: `min(100%, ${n * 56}px)` }}>
        {state.board.map((v, i) => {
          const canPlay = legal.has(i);
          return (
            <button
              type="button"
              key={i}
              class={`ty-cell ${canPlay ? 'legal' : ''}`}
              disabled={!canPlay}
              onClick={() => canPlay && send({ cell: i })}
              aria-label={`${Math.floor(i / n) + 1}. satır ${(i % n) + 1}. sütun`}
            >
              {v >= 0 && (
                <span
                  key={`${i}-${v}`}
                  class={`ty-disc ${i === state.last ? 'placed' : ''} ${flipped.has(i) ? 'flip' : ''}`}
                  style={{ background: colorFor(v) }}
                />
              )}
              {canPlay && <span class="ty-hint" style={{ background: colorFor(mySeat) }} />}
            </button>
          );
        })}
      </div>
      <p class="hint">Rakibin taşlarını kendi iki taşının arasına alırsan hepsi senin rengine döner. Köşeler kalıcıdır, kenarlar değerlidir.</p>
    </div>
  );
}
