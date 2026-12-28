import type { PlayerId, VersusViewProps } from '../../core/types';
import { Cube, Head, Ready, Scores, pc, useBeat, usePeople } from '../parti/kit';
import { EXCUSES, active, pointsOf, rows, type AlmaAction, type AlmaState } from './logic';
import './style.css';

const FOODS = ['🍪', '🫒', '🍇', '🥒', '🍓', '🧀', '🥕', '🍩', '🥟', '🍙', '🥐', '🍮', '🥗', '🌽', '🍤', '🥞', '🍜', '🌯', '🍟', '🧆', '🍕', '🌭', '🥧', '🍝', '🧁', '🍔', '🥘', '🍰', '🍫', '🍗', '🥩', '🎂', '🍖'];
const food = (plate: number) => FOODS[(plate - 3) % FOODS.length];

export function AlmaView({ state, me, players, send, live, now }: VersusViewProps<AlmaState, AlmaAction>) {
  useBeat();
  const people = usePeople(players, me);
  const ids = active(state);
  const playing = live && ids.includes(me);
  const myTurn = playing && state.phase === 'turn' && state.turn === me;
  const last = state.last;
  const helps = playing && (state.taken[me] ?? []).some((c) => Math.abs(c - state.plate) === 1);

  const seat = (p: PlayerId) => (
    <div key={p} class={`al-seat ${state.turn === p && state.phase === 'turn' ? 'on' : ''} ${state.gone.includes(p) ? 'out' : ''}`} style={pc(people.color(p))}>
      <div class="al-who">
        <Cube id={p} people={people} />
        <b>
          {people.name(p)}
          {state.asleep.includes(p) && ' 😴'}
        </b>
        <span class="al-ex" title="Kalan bahane">
          💬 {state.excuses[p] ?? 0}
        </span>
        <span class="al-pts">{pointsOf(state, p)}</span>
      </div>
      <div class="al-rows">
        {rows(state.taken[p] ?? []).map((r) => (
          <span key={r[0]} class="al-run">
            {r.map((c, i) => (
              <i key={c} class={i ? 'free' : ''}>
                {c}
              </i>
            ))}
          </span>
        ))}
        {!state.taken[p]?.length && <small class="muted">Tabağı boş</small>}
      </div>
    </div>
  );

  return (
    <div class="prt al">
      <Head
        title={state.meals > 1 ? `${state.meal}. yemek / ${state.meals}` : 'Sofrada'}
        note={state.phase === 'turn' ? `Mutfakta sırada ${state.left} tabak var` : 'Sofra toplandı'}
        end={state.phaseEnd}
        now={now()}
      />
      {state.phase === 'turn' && (
        <div class="prt-panel center al-table">
          <div class="al-plate" key={state.plate}>
            <span class="al-food">{food(state.plate)}</span>
            <b>{state.plate}</b>
            <small>kalori</small>
          </div>
          <div class="al-pot" aria-label={`Tabakta ${state.pot} bahane var`}>
            {state.pot ? Array.from({ length: Math.min(state.pot, 24) }, (_, i) => <i key={i} />) : null}
            <span>{state.pot ? `${state.pot} bahane tabakta` : 'Tabakta bahane yok'}</span>
          </div>
          <p class="al-line" key={state.move}>
            {last
              ? last.t === 'pass'
                ? `${people.name(last.p)}: “${EXCUSES[last.line]}”`
                : `${people.name(last.p)}${last.p === me ? ' tabağı aldın' : ' tabağı aldı'}: ${last.plate} kalori${last.pot ? `, +${last.pot} bahane` : ''}`
              : 'Teyze ilk tabağı uzatıyor…'}
          </p>
          <div class="prt-row" data-fit-end>
            <button type="button" class="btn" disabled={!myTurn || !state.excuses[me]} onClick={() => send({ t: 'pass', m: state.move })}>
              💬 Yok, almayayım <small>(−1 bahane)</small>
            </button>
            <button type="button" class="btn primary" disabled={!myTurn} onClick={() => send({ t: 'take', m: state.move })}>
              🍽️ Al{state.pot ? ` (+${state.pot} bahane)` : ''}
            </button>
          </div>
          <p class={`status ${myTurn ? 'mine' : ''}`}>
            {myTurn ? (state.excuses[me] ? (helps ? 'Sıra sende. Bu tabak elindekine bitişik!' : 'Sıra sende!') : 'Bahanen kalmadı, almak zorundasın!') : `Sıra ${people.name(state.turn)} oyuncusunda`}
          </p>
        </div>
      )}
      {state.phase === 'summary' && (
        <div class="prt-panel center">
          <p class="prt-big">🧹 Sofra toplandı</p>
          <Scores ids={ids} scores={state.gained} people={people} me={me} />
          <Ready done={state.ready} all={ids} me={live ? me : ''} onReady={() => send({ t: 'ready' })} label={state.meal < state.meals ? 'Sıradaki yemek ▶' : 'Sonuçlar ▶'} />
        </div>
      )}
      <div class="al-seats">{state.players.map(seat)}</div>
      {state.meals > 1 && (state.meal > 1 || state.phase !== 'turn') && (
        <>
          <p class="hint">Biten yemeklerin toplamı</p>
          <Scores ids={state.players} scores={state.total} gone={state.gone} people={people} me={me} />
        </>
      )}
    </div>
  );
}
