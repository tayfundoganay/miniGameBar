import type { VersusViewProps } from '../../core/types';
import { colorOf } from '../../ui/colors';
import { allowedColors, counts, currentColor, preview, type SelAction, type SelState } from './logic';

/** Tile colors (distinct from the player palette's meaning: these are terrain). */
export const TILE = ['#e74c5e', '#f5b83d', '#45c486', '#3fa9f5', '#9b6dff', '#f07ccf'];
const TILE_NAMES = ['Kırmızı', 'Sarı', 'Yeşil', 'Mavi', 'Mor', 'Pembe'];

export function RenkSeliView({ state, me, players, send, live }: VersusViewProps<SelState, SelAction>) {
  const mySeat = state.seats.indexOf(me);
  const myTurn = live && !state.over && mySeat === state.turn;
  const player = (seat: number) => players.find((p) => p.id === state.seats[seat]);
  const n = counts(state);
  const total = state.n * state.n;
  const allowed = myTurn ? allowedColors(state) : [];
  const gained = new Set(state.gained);

  let status: string;
  if (state.over) status = 'Tahta paylaşıldı';
  else if (myTurn) status = 'Sıra sende: bölgeni boyayacağın rengi seç';
  else if (mySeat < 0) status = `Sıra: ${player(state.turn)?.name ?? '?'} (izliyorsun)`;
  else status = `${player(state.turn)?.name ?? '?'} renk seçiyor…`;

  return (
    <div class="renkseli">
      <div class="dortle-seats">
        {state.seats.map((id, seat) => (
          <div key={id} class={`seat ${!state.over && state.turn === seat ? 'active' : ''}`}>
            <span class="disc mini" style={{ background: colorOf(player(seat)?.color) }} />
            {player(seat)?.name ?? '?'}
            {id === me && <em> (sen)</em>}
            <b class="kutu-count">{Math.round((n[seat] / total) * 100)}%</b>
          </div>
        ))}
      </div>
      <p class={`status ${myTurn ? 'mine' : ''}`} aria-live="polite">
        {status}
      </p>
      <div data-fit class="rs-grid" style={{ '--n': state.n } as any}>
        {state.colors.map((c, i) => {
          const o = state.owner[i];
          return (
            <span
              key={i}
              class={`rs-cell ${o >= 0 ? 'owned' : ''} ${gained.has(i) ? 'gained' : ''}`}
              style={{ background: TILE[c], '--own': o >= 0 ? colorOf(player(o)?.color) : 'transparent' } as any}
            />
          );
        })}
      </div>
      <div class="rs-palette">
        {TILE.map((hex, c) => {
          const ok = allowed.includes(c);
          const owners = state.seats.map((_, k) => k).filter((k) => currentColor(state, k) === c);
          return (
            <button
              type="button"
              key={c}
              class={`rs-swatch ${ok ? '' : 'off'}`}
              style={{ background: hex }}
              disabled={!ok}
              onClick={() => send({ color: c })}
              title={TILE_NAMES[c]}
              aria-label={TILE_NAMES[c]}
            >
              {ok ? `+${preview(state, mySeat, c)}` : owners.length ? player(owners[0])?.name.slice(0, 1).toLocaleUpperCase('tr-TR') : ''}
            </button>
          );
        })}
      </div>
      <p class="hint">Renge tıklayınca bölgen o renge boyanır ve aynı renkteki komşu kareleri yutar. Rakiplerin şu anki renkleri seçilemez.</p>
    </div>
  );
}
