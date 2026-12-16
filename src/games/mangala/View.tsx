import type { VersusViewProps } from '../../core/types';
import { colorOf } from '../../ui/colors';
import { PITS, STORE, pitIndex, type MangalaAction, type MangalaState } from './logic';

function Stones({ n, max = 12 }: { n: number; max?: number }) {
  const shown = Math.min(n, max);
  return (
    <span class="mg-stones" aria-hidden="true">
      {Array.from({ length: shown }, (_, i) => (
        <i key={i} />
      ))}
    </span>
  );
}

export function MangalaView({ state, me, players, send, live }: VersusViewProps<MangalaState, MangalaAction>) {
  const mySeat = state.seats.indexOf(me);
  // Spectators see the board from seat 0.
  const bottom = mySeat === 1 ? 1 : 0;
  const top = 1 - bottom;
  const myTurn = live && !state.over && mySeat === state.turn;
  const player = (seat: number) => players.find((p) => p.id === state.seats[seat]);
  const color = (seat: number) => colorOf(player(seat)?.color);

  let status: string;
  if (state.over) status = 'Oyun bitti';
  else if (myTurn) status = 'Sıra sende: kendi kuyularından birini seç';
  else if (mySeat < 0) status = `Sıra: ${player(state.turn)?.name ?? '?'} (izliyorsun)`;
  else status = `${player(state.turn)?.name ?? '?'} oynuyor…`;

  const pit = (seat: number, i: number) => {
    const idx = pitIndex(seat, i);
    const n = state.board[idx];
    const playable = myTurn && seat === mySeat && n > 0;
    const cls = [
      'mg-pit',
      playable ? 'playable' : '',
      state.last?.from === idx ? 'from' : '',
      state.last?.to === idx ? 'to' : '',
    ].join(' ');
    return (
      <button
        type="button"
        key={idx}
        class={cls}
        disabled={!playable}
        onClick={() => send({ pit: i })}
        aria-label={`${n} taş`}
        style={{ '--c': color(seat) } as any}
      >
        <Stones n={n} />
        <b>{n}</b>
      </button>
    );
  };

  // Counter-clockwise: bottom row left-to-right, top row right-to-left.
  const bottomRow = Array.from({ length: PITS }, (_, i) => pit(bottom, i));
  const topRow = Array.from({ length: PITS }, (_, i) => pit(top, PITS - 1 - i));
  const store = (seat: number) => (
    <div class={`mg-store ${state.last?.to === STORE[seat] ? 'to' : ''}`} style={{ '--c': color(seat) } as any}>
      <Stones n={state.board[STORE[seat]]} max={30} />
      <b>{state.board[STORE[seat]]}</b>
      <small>{player(seat)?.name ?? '?'}</small>
    </div>
  );

  return (
    <div class="mangala">
      <div class="dortle-seats">
        {[top, bottom].map((seat) => (
          <div key={seat} class={`seat ${!state.over && state.turn === seat ? 'active' : ''}`}>
            <span class="disc mini" style={{ background: color(seat) }} />
            {player(seat)?.name ?? '?'}
            {state.seats[seat] === me && <em> (sen)</em>}
          </div>
        ))}
      </div>
      <p class={`status ${myTurn ? 'mine' : ''}`} aria-live="polite">
        {status}
      </p>
      <div class="mg-board">
        {store(top)}
        <div class="mg-rows">
          <div class="mg-row">{topRow}</div>
          <div class="mg-row">{bottomRow}</div>
        </div>
        {store(bottom)}
      </div>
      <p class="mg-note">{state.note ?? ' '}</p>
    </div>
  );
}
