import { useEffect, useState } from 'preact/hooks';
import type { PlayerId, VersusViewProps } from '../../core/types';
import { colorOf } from '../../ui/colors';
import { CardFace } from '../kartlar/CardFace';
import { SUITS, rankOf, type Card, type Suit } from '../kartlar/cards';
import { handRows } from '../kartlar/hand';
import { active, cardPoints, playable, type PisAction, type PisSecret, type PisState } from './logic';
import './style.css';

export function PisYediliView({ state, me, players, send, live, now, secret }: VersusViewProps<PisState, PisAction>) {
  const [, setT] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setT((x) => x + 1), 250);
    return () => clearInterval(t);
  }, []);
  const [jack, setJack] = useState<Card | null>(null);
  const name = (id: PlayerId | null) => (id === me ? 'Sen' : (players.find((p) => p.id === id)?.name ?? '?'));
  const color = (id: PlayerId) => colorOf(players.find((p) => p.id === id)?.color);
  const seated = active(state).includes(me);
  const hand: Card[] = seated ? ((secret as PisSecret | null)?.hand ?? []) : [];
  const rows = handRows(hand.length);
  const myTurn = live && seated && state.phase === 'play' && state.turn === me;
  const ok = myTurn ? playable(hand, state) : [];
  const remaining = state.turnEnd ? Math.max(0, Math.ceil((state.turnEnd - now()) / 1000)) : null;
  const nextIn = state.phaseEnd ? Math.max(0, Math.ceil((state.phaseEnd - now()) / 1000)) : null;

  const play = (c: Card) => {
    if (rankOf(c) === 11) setJack(c);
    else send({ t: 'play', card: c });
  };

  // Opponents from my left, in turn order.
  const base = Math.max(0, state.order.indexOf(me));
  const others = state.order.map((_, i) => state.order[(base + i) % state.order.length]).filter((p) => p !== me);

  let status: string;
  if (state.phase === 'over') status = 'Oyun bitti';
  else if (state.phase === 'handEnd') status = `${state.deal + 1}. el bitti`;
  else if (myTurn)
    status =
      state.pending > 0
        ? `${state.pending} kart çekmen gerek: ya bir 7 at ya da çek`
        : state.drew
          ? 'Çektiğin kartı ya da uyan bir kartı at, yoksa pas geç'
          : 'Sıra sende: renge ya da sayıya uyan bir kart at';
  else if (state.turn) status = `${name(state.turn)} oynuyor`;
  else status = '';

  const last = state.history[state.history.length - 1];

  return (
    <div class="py">
      <div class="py-head">
        <span>
          El {Math.min(state.deal + 1, state.deals)}/{state.deals}
        </span>
        <span title="Oyun yönü">{state.dir === 1 ? '↻ saat yönü' : '↺ ters yön'}</span>
        {remaining !== null && state.turn && <span class={`py-clock ${remaining <= 5 ? 'low' : ''}`}>⏱ {remaining}</span>}
      </div>

      <div class="py-others">
        {others.map((p) => (
          <div key={p} class={`py-opp ${state.turn === p ? 'turn' : ''} ${state.gone.includes(p) ? 'gone' : ''}`} style={{ '--pc': color(p) } as any}>
            <span class="dot" style={{ background: color(p) }} /> <b>{name(p)}</b>
            <span class="py-count">🂠 {state.counts[p] ?? 0}</span>
            <small title="Ceza puanı">{state.penalty[p]} ceza</small>
            {state.counts[p] === 1 && state.phase === 'play' && <span class="py-tag">son kart!</span>}
          </div>
        ))}
      </div>

      {state.phase === 'play' ? (
        <div class="py-table">
          <div class="py-pile" title="Deste">
            <CardFace card={null} />
            <small>{state.pileCount}</small>
          </div>
          <div class="py-top">
            <CardFace card={state.top} key={state.top} />
            <span class={`py-suit ${SUITS[state.suit].red ? 'red' : ''}`} title="Geçerli renk">
              {SUITS[state.suit].icon}
            </span>
          </div>
          {state.pending > 0 && <div class="py-pending">+{state.pending}</div>}
        </div>
      ) : (
        last && (
          <div class="py-summary">
            <h3>{last.winner ? `${name(last.winner)} elini bitirdi!` : 'El bitti'}</h3>
            <table>
              <thead>
                <tr>
                  <th>Oyuncu</th>
                  <th>Kalan kartlar</th>
                  <th>Bu el</th>
                  <th>Toplam ceza</th>
                </tr>
              </thead>
              <tbody>
                {state.order
                  .slice()
                  .sort((a, b) => state.penalty[a] - state.penalty[b])
                  .map((p) => (
                    <tr key={p} class={p === me ? 'me' : ''}>
                      <td>
                        <span class="dot" style={{ background: color(p) }} /> {name(p)}
                      </td>
                      <td class="py-left">
                        {(last.left[p] ?? []).map((c) => (
                          <CardFace key={c} card={c} small />
                        ))}
                      </td>
                      <td>{last.points[p] ? `+${last.points[p]}` : '0'}</td>
                      <td>
                        <b>{state.penalty[p]}</b>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        )
      )}

      {state.last && state.phase === 'play' && (
        <p class="py-last">
          <b style={{ color: color(state.last.by) }}>{name(state.last.by)}</b> {state.last.text}
        </p>
      )}
      {state.note && <p class="py-last">{state.note}</p>}
      <p class={`status ${myTurn ? 'mine' : ''}`} aria-live="polite">
        {status}
      </p>

      {myTurn && (
        <div class="py-actions">
          {!state.drew && (
            <button type="button" class="btn" onClick={() => send({ t: 'draw' })}>
              {state.pending > 0 ? `${state.pending} kart çek` : 'Kart çek'}
            </button>
          )}
          {state.drew && (
            <button type="button" class="btn ghost" onClick={() => send({ t: 'pass' })}>
              Pas
            </button>
          )}
        </div>
      )}
      {jack !== null && myTurn && (
        <div class="py-actions" role="group" aria-label="Renk seç">
          <span>Vale ile hangi renk?</span>
          {([0, 1, 2, 3] as Suit[]).map((x) => (
            <button
              key={x}
              type="button"
              class={`btn py-suitbtn ${SUITS[x].red ? 'red' : ''}`}
              onClick={() => {
                send({ t: 'play', card: jack, suit: x });
                setJack(null);
              }}
            >
              {SUITS[x].icon} {SUITS[x].name}
            </button>
          ))}
          <button type="button" class="btn ghost small" onClick={() => setJack(null)}>
            Vazgeç
          </button>
        </div>
      )}
      {live && state.phase === 'handEnd' && seated && (
        <div class="py-actions">
          <button type="button" class="btn primary" disabled={state.ready.includes(me)} onClick={() => send({ t: 'next' })}>
            {state.ready.includes(me) ? `Bekleniyor (${state.ready.length}/${active(state).length})` : state.deal + 1 >= state.deals ? 'Sonuçlara geç' : 'Sonraki ele geç'}
          </button>
          {nextIn !== null && <small class="muted">{nextIn} sn içinde kendiliğinden geçer</small>}
        </div>
      )}

      {seated && state.phase === 'play' && (
        <>
          <div class={`py-hand ${hand.length > 12 ? 'tight' : ''} ${rows.class}`} style={rows.style} role="group" aria-label="Elindeki kartlar">
            {hand.map((c) => (
              <CardFace key={c} card={c} onClick={() => play(c)} disabled={!ok.includes(c)} playable={ok.includes(c)} title={`${cardPoints(c)} ceza puanı`} />
            ))}
          </div>
          <p class="muted py-mine">
            Senin cezan: <b>{state.penalty[me]}</b> · elindeki kartlar {hand.reduce((n, c) => n + cardPoints(c), 0)} puan
          </p>
        </>
      )}
      {!seated && state.phase === 'play' && <p class="muted py-mine">İzliyorsun: kartları sadece sahipleri görür.</p>}
    </div>
  );
}
