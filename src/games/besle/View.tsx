import type { VersusViewProps } from '../../core/types';
import { colorOf } from '../../ui/colors';
import { useAim } from '../aim';
import type { BesleAction, BesleState } from './logic';
import './style.css';

export function BesleView({ state, me, players, send, live }: VersusViewProps<BesleState, BesleAction>) {
  const mySeat = state.seats.indexOf(me);
  const over = state.winner !== null || state.draw;
  const myTurn = live && mySeat === state.turn && !over;
  const seatColor = (seat: number) => colorOf(players.find((p) => p.id === state.seats[seat])?.color);
  const nameOf = (seat: number) => players.find((p) => p.id === state.seats[seat])?.name ?? '?';

  let status: string;
  if (state.winner !== null) status = state.seats[state.winner] === me ? 'Beşledin, kazandın! 🎉' : `${nameOf(state.winner)} beşledi`;
  else if (state.draw) status = 'Tahta doldu: berabere';
  else if (myTurn) status = 'Sıra sende: boş bir noktaya taş koy';
  else if (mySeat < 0) status = `Sıra: ${nameOf(state.turn)} (izliyorsun)`;
  else status = `${nameOf(state.turn)} düşünüyor…`;

  const n = state.size;
  const aim = useAim(myTurn, state.moves, (cell) => send({ cell }));
  return (
    <div class="besle">
      <div class="dortle-seats">
        {state.seats.map((id, seat) => (
          <div key={id} class={`seat ${state.turn === seat && !over ? 'active' : ''}`}>
            <span class="bs-stone mini" style={{ background: seatColor(seat) }} />
            {nameOf(seat)}
            {id === me && <em> (sen)</em>}
          </div>
        ))}
      </div>
      <p class={`status ${myTurn ? 'mine' : ''}`} aria-live="polite">
        {status}
        {state.exact && <small class="muted"> · tam beş kuralı</small>}
      </p>
      <div data-fit class={`bs-board ${myTurn ? 'interactive' : ''}`} style={{ '--n': n } as any}>
        {state.board.map((v, cell) => {
          const x = cell % n;
          const y = Math.floor(cell / n);
          const edge = `${x === 0 ? ' l' : ''}${x === n - 1 ? ' r' : ''}${y === 0 ? ' t' : ''}${y === n - 1 ? ' b' : ''}`;
          return (
            <button
              key={cell}
              type="button"
              class={`bs-cell${edge}`}
              disabled={!myTurn || v !== -1}
              onClick={() => aim.tap(cell)}
              aria-label={`${y + 1}. satır ${x + 1}. sütun`}
            >
              {v >= 0 && (
                <span
                  class={`bs-stone ${cell === state.last ? 'last' : ''} ${state.line?.includes(cell) ? 'win' : ''}`}
                  style={{ background: seatColor(v) }}
                />
              )}
              {v < 0 && myTurn && <span class={`bs-stone ghost ${aim.aimed === cell ? 'aimed' : ''}`} style={{ background: seatColor(mySeat) }} />}
            </button>
          );
        })}
      </div>
      {live && mySeat >= 0 && aim.button}
      <p class="hint">{state.moves} hamle oynandı</p>
    </div>
  );
}
