import { useEffect, useState } from 'preact/hooks';
import type { PlayerId, VersusViewProps } from '../../core/types';
import { colorOf } from '../../ui/colors';
import { CardFace } from '../kartlar/CardFace';
import { cardLabel, type Card } from '../kartlar/cards';
import { active, cardValue, takes, type PistiAction, type PistiState } from './logic';
import './style.css';

export function PistiView({ state, me, players, send, live, now, secret }: VersusViewProps<PistiState, PistiAction>) {
  const [, setT] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setT((x) => x + 1), 250);
    return () => clearInterval(t);
  }, []);
  const name = (id: PlayerId) => (id === me ? 'Sen' : (players.find((p) => p.id === id)?.name ?? '?'));
  const color = (id: PlayerId) => colorOf(players.find((p) => p.id === id)?.color);
  const hand: Card[] = (secret as { hand?: Card[] } | null)?.hand ?? [];
  const seated = active(state).includes(me);
  const myTurn = live && state.phase === 'play' && state.turn === me;
  const left = state.turnEnd && state.phase === 'play' ? Math.max(0, Math.ceil((state.turnEnd - now()) / 1000)) : null;
  const nextIn = state.phase === 'handEnd' && state.phaseEnd ? Math.max(0, Math.ceil((state.phaseEnd - now()) / 1000)) : null;
  // Only the top card matters for taking, so a one-card table is enough here.
  const pile = state.top === null ? [] : [state.top];

  let status: string;
  if (state.phase === 'over') status = '🏁 Oyun bitti';
  else if (state.phase === 'handEnd') status = `${state.deal + 1}. el bitti`;
  else if (myTurn) status = 'Sıra sende: bir kart at';
  else status = `${name(state.turn ?? '')} düşünüyor…`;

  const last = state.last;
  return (
    <div class="py pt">
      <div class="py-head">
        <span>
          El {Math.min(state.deal + 1, state.deals)}/{state.deals}
        </span>
        <span class={`py-clock ${left !== null && left <= 5 ? 'low' : ''}`}>{status}{left !== null ? ` · ${left} sn` : ''}</span>
        <span>🂠 Deste: {state.deckCount}</span>
      </div>

      <div class="py-others">
        {state.order.map((p) => (
          <div key={p} class={`py-opp ${state.turn === p ? 'turn' : ''} ${state.gone.includes(p) ? 'gone' : ''}`} style={{ '--pc': color(p) } as any}>
            <span class="dot" style={{ background: color(p) }} /> <b>{name(p)}</b>
            <span class="py-count">🂠 {state.counts[p] ?? 0}</span>
            <small>
              {state.tally.cards[p] ?? 0} kart · {state.tally.points[p] ?? 0} p{state.tally.pistis[p] ? ` · ${state.tally.pistis[p]}× pişti` : ''}
            </small>
            <b class="pt-total">{state.scores[p]}</b>
          </div>
        ))}
      </div>

      <div class="py-table">
        <div class="py-pile">
          <CardFace card={null} />
          <small>{state.deckCount}</small>
        </div>
        <div class="pt-pile">
          {state.tableCount > 1 && <span class="pt-under">{state.tableCount - 1} kart altta</span>}
          {state.top !== null ? <CardFace key={`${state.top}-${state.tableCount}`} card={state.top} glow /> : <span class="muted">Masa boş</span>}
        </div>
        {last?.pisti ? <div class="pt-pisti">PİŞTİ! +{last.pisti}</div> : null}
      </div>

      {last && state.phase === 'play' && (
        <p class="py-last">
          <b style={{ color: color(last.by) }}>{name(last.by)}</b> {cardLabel(last.card)} attı
          {last.took ? ` ve ${last.took} kart aldı${last.pisti ? ` (pişti +${last.pisti})` : ''}!` : '.'}
        </p>
      )}
      {state.note && <p class="py-last">{state.note}</p>}

      {state.phase !== 'play' && state.history.length > 0 && (
        <div class="py-summary">
          <h3>{state.phase === 'over' ? 'Son durum' : `${state.deal + 1}. elin sonucu`}</h3>
          <table>
            <thead>
              <tr>
                <th>Oyuncu</th>
                <th>Kart</th>
                <th>Pişti</th>
                <th>Bu el</th>
                <th>Toplam</th>
              </tr>
            </thead>
            <tbody>
              {state.order.map((p) => {
                const h = state.history[state.history.length - 1];
                return (
                  <tr key={p} class={p === me ? 'me' : ''}>
                    <td>
                      <span class="dot" style={{ background: color(p) }} /> {name(p)}
                    </td>
                    <td>{h.cards[p] ?? 0}</td>
                    <td>{h.pistis[p] ?? 0}</td>
                    <td>+{h.points[p] ?? 0}</td>
                    <td>
                      <b>{state.scores[p]}</b>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {state.phase === 'handEnd' && seated && (
        <div class="py-actions">
          <button type="button" class="btn primary" disabled={state.ready.includes(me)} onClick={() => send({ t: 'next' })}>
            {state.ready.includes(me) ? `Bekleniyor (${state.ready.length}/${active(state).length})` : 'Sonraki ele geç'}
          </button>
          {nextIn !== null && <small class="muted">{nextIn} sn içinde kendiliğinden geçer</small>}
        </div>
      )}

      {seated && state.phase === 'play' && (
        <>
          <div class="py-hand pt-hand" role="group" aria-label="Elindeki kartlar">
            {hand.map((c) => (
              <CardFace
                key={c}
                card={c}
                onClick={() => myTurn && send({ t: 'play', card: c })}
                disabled={!myTurn}
                playable={myTurn && takes(pile, c)}
                title={`${cardValue(c) ? `${cardValue(c)} puan` : 'puansız'}${takes(pile, c) ? ', masayı alır' : ''}`}
              />
            ))}
          </div>
          <p class="muted py-mine">Aynı sayı ya da Vale masayı alır. Tek kartı aynı sayıyla almak pişti: 10 puan (Vale ile 20).</p>
        </>
      )}
      {!seated && state.phase === 'play' && <p class="muted py-mine">İzliyorsun: kartları sadece sahipleri görür.</p>}
    </div>
  );
}
