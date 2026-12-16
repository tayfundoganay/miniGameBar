import { useState } from 'preact/hooks';
import type { VersusViewProps } from '../../core/types';
import { colorOf } from '../../ui/colors';
import { COLS, ROWS, dropRow, type DortleAction, type DortleState } from './logic';

export function DortleView({ state, me, players, send, live }: VersusViewProps<DortleState, DortleAction>) {
  const [hover, setHover] = useState<number | null>(null);
  const mySeat = state.seats.indexOf(me);
  const myTurn = live && mySeat === state.turn && state.winner === null && !state.draw;
  const seatColor = (seat: number) => colorOf(players.find((p) => p.id === state.seats[seat])?.color);
  const nameOf = (seat: number) => players.find((p) => p.id === state.seats[seat])?.name ?? '?';
  const previewRow = myTurn && hover !== null ? dropRow(state.board, hover) : -1;

  let status: string;
  if (state.winner !== null) status = state.seats[state.winner] === me ? 'Kazandın! 🎉' : `${nameOf(state.winner)} kazandı`;
  else if (state.draw) status = 'Berabere';
  else if (myTurn) status = 'Sıra sende: bir sütun seç';
  else if (mySeat < 0) status = `Sıra: ${nameOf(state.turn)} (izliyorsun)`;
  else status = `${nameOf(state.turn)} düşünüyor…`;

  const play = (col: number) => {
    if (myTurn && dropRow(state.board, col) >= 0) send({ col });
  };

  return (
    <div class="dortle">
      <div class="dortle-seats">
        {state.seats.map((id, seat) => (
          <div key={id} class={`seat ${state.turn === seat && state.winner === null && !state.draw ? 'active' : ''}`}>
            <span class="disc mini" style={{ background: seatColor(seat) }} />
            {nameOf(seat)}
            {id === me && <em> (sen)</em>}
          </div>
        ))}
      </div>
      <p class={`status ${myTurn ? 'mine' : ''}`} aria-live="polite">
        {status}
      </p>
      <div
        class={`dortle-board ${myTurn ? 'interactive' : ''}`}
        style={{ '--cols': COLS, '--rows': ROWS } as any}
        onMouseLeave={() => setHover(null)}
        onKeyDown={(e) => {
          const k = Number((e as KeyboardEvent).key);
          if (k >= 1 && k <= COLS) play(k - 1);
        }}
        tabIndex={0}
        aria-label="Oyun tahtası. 1-7 tuşlarıyla sütun seçebilirsin."
      >
        {Array.from({ length: COLS }, (_, col) => (
          <button
            key={col}
            type="button"
            class={`dortle-col ${hover === col ? 'hover' : ''}`}
            onMouseEnter={() => setHover(col)}
            onClick={() => play(col)}
            disabled={!myTurn || dropRow(state.board, col) < 0}
            aria-label={`${col + 1}. sütun`}
          >
            {Array.from({ length: ROWS }, (_, row) => {
              const cell = row * COLS + col;
              const v = state.board[cell];
              const winning = state.line?.includes(cell);
              const preview = previewRow === row && col === hover;
              return (
                <span key={row} class="slot">
                  {v >= 0 && (
                    <span
                      class={`disc ${cell === state.last ? 'drop' : ''} ${winning ? 'win' : ''}`}
                      style={{ background: seatColor(v), '--fall': row + 1 } as any}
                    />
                  )}
                  {preview && <span class="disc ghost" style={{ background: seatColor(mySeat) }} />}
                </span>
              );
            })}
          </button>
        ))}
      </div>
    </div>
  );
}
