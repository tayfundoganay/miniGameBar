import type { VersusViewProps } from '../../core/types';
import { colorOf } from '../../ui/colors';
import { isPlayable, type XoxAction, type XoxState } from './logic';

const MARK = ['✕', '◯'];

export function SuperXoxView({ state, me, players, send, live }: VersusViewProps<XoxState, XoxAction>) {
  const mySeat = state.seats.indexOf(me);
  const myTurn = live && !state.over && mySeat === state.turn;
  const player = (seat: number) => players.find((p) => p.id === state.seats[seat]);
  const color = (seat: number) => colorOf(player(seat)?.color);

  let status: string;
  if (state.over) status = state.winner === null ? 'Berabere' : state.seats[state.winner] === me ? 'Kazandın! 🎉' : `${player(state.winner)?.name} kazandı`;
  else if (myTurn) status = state.forced === -1 ? 'Sıra sende: istediğin açık tahtaya oyna' : 'Sıra sende: parlayan tahtaya oyna';
  else if (mySeat < 0) status = `Sıra: ${player(state.turn)?.name ?? '?'} (izliyorsun)`;
  else status = `${player(state.turn)?.name ?? '?'} düşünüyor…`;

  return (
    <div class="sxox">
      <div class="dortle-seats">
        {state.seats.map((id, seat) => (
          <div key={id} class={`seat ${!state.over && state.turn === seat ? 'active' : ''}`}>
            <b style={{ color: color(seat) }}>{MARK[seat]}</b> {player(seat)?.name ?? '?'}
            {id === me && <em> (sen)</em>}
          </div>
        ))}
      </div>
      <p class={`status ${myTurn ? 'mine' : ''}`} aria-live="polite">{status}</p>
      <div data-fit class="sx-big">
        {state.boards.map((owner, b) => {
          const active = !state.over && owner === -1 && (state.forced === -1 || state.forced === b);
          return (
            <div key={b} class={`sx-small ${active ? 'active' : ''} ${state.line?.includes(b) ? 'win' : ''} ${owner === -2 ? 'full' : ''}`}>
              {Array.from({ length: 9 }, (_, c) => {
                const v = state.cells[b * 9 + c];
                const ok = myTurn && isPlayable(state, b, c);
                return (
                  <button
                    type="button"
                    key={c}
                    class={`sx-cell ${state.last === b * 9 + c ? 'last' : ''}`}
                    disabled={!ok}
                    onClick={() => send({ board: b, cell: c })}
                    style={v >= 0 ? { color: color(v) } : undefined}
                    aria-label={`Tahta ${b + 1}, kare ${c + 1}`}
                  >
                    {v >= 0 ? MARK[v] : ''}
                  </button>
                );
              })}
              {owner >= 0 && (
                <span class="sx-claim" style={{ color: color(owner) }}>
                  {MARK[owner]}
                </span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
