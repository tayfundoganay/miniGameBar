import { useEffect, useState } from 'preact/hooks';
import type { Player, PlayerId, VersusViewProps } from '../../core/types';
import { colorOf } from '../../ui/colors';
import { TEAMS, teamOf } from '../../core/teams';
import { TeamScore } from '../../ui/TeamBits';
import { CardFace } from '../kartlar/CardFace';
import { SUITS, type Card, type Suit } from '../kartlar/cards';
import { handRows } from '../kartlar/hand';
import {
  active,
  canPass,
  legalCards,
  minBidOf,
  sideTricks,
  trickWinner,
  tricksPerDeal,
  type BatakAction,
  type BatakSecret,
  type BatakState,
  type DealResult,
} from './logic';
import './style.css';

function useNames(players: Player[], me: PlayerId) {
  return {
    name: (id: PlayerId | null) => (id === me ? 'Sen' : (players.find((p) => p.id === id)?.name ?? '?')),
    color: (id: PlayerId | null) => colorOf(players.find((p) => p.id === id)?.color),
  };
}

const SEAT_CLASS: Record<number, string[]> = {
  3: ['bottom', 'left', 'right'],
  4: ['bottom', 'left', 'top', 'right'],
};

function Seat({ id, pos, state, me, players }: { id: PlayerId; pos: string; state: BatakState; me: PlayerId; players: Player[] }) {
  const { name, color } = useNames(players, me);
  const bid = state.bids[id];
  const gone = state.gone.includes(id);
  const away = !players.find((p) => p.id === id)?.connected;
  const turn = state.turn === id;
  return (
    <div class={`bt-seat ${pos} ${turn ? 'turn' : ''} ${gone ? 'gone' : ''}`} style={{ '--pc': color(id) } as any}>
      <div class="bt-seat-name">
        <span class="dot" style={{ background: color(id) }} />
        <b>{name(id)}</b>
        {state.teams && <span title={`${TEAMS[teamOf(state.teams, id)]?.name} takım`}>{TEAMS[teamOf(state.teams, id)]?.icon}</span>}
        {state.bidder === id && state.phase !== 'bid' && <span class="bt-tag" title="İhaleyi aldı">İhale {state.bid}</span>}
        {gone && <span class="bt-tag off">ayrıldı · otomatik</span>}
        {!gone && away && <span class="bt-tag off">bağlantı yok</span>}
      </div>
      <div class="bt-seat-info">
        {!state.teams && <span title="Toplam puan">{state.scores[id]} puan</span>}
        {state.phase === 'bid' ? (
          <span class={`bt-bid ${bid === 'pas' ? 'pas' : ''}`}>{bid === undefined ? (turn ? 'düşünüyor…' : '') : bid === 'pas' ? 'Pas' : `${bid} dedi`}</span>
        ) : (
          state.phase !== 'over' && (
            <span title="Bu elde aldığı el sayısı">
              {state.tricks[id] ?? 0} el aldı{state.teams && ` · takım ${sideTricks(state, id)}`}
            </span>
          )
        )}
      </div>
      {pos !== 'bottom' && state.phase !== 'handEnd' && state.phase !== 'over' && (
        <div class="bt-backs" aria-label={`${state.counts[id] ?? 0} kart`}>
          {Array.from({ length: Math.min(state.counts[id] ?? 0, 17) }, (_, i) => (
            <span key={i} class="bt-back" />
          ))}
        </div>
      )}
    </div>
  );
}

function DealSummary({ r, state, me, players }: { r: DealResult; state: BatakState; me: PlayerId; players: Player[] }) {
  const { name, color } = useNames(players, me);
  return (
    <div class="bt-summary">
      <h3>
        {name(r.bidder)} {r.bid} ihaleyle {SUITS[r.trump].icon} koz:{' '}
        {r.made ? <span class="ok">ihaleyi tuttu ✓</span> : <span class="bad">battı ✗</span>}
      </h3>
      {state.teams && (
        <p class="bt-hint">
          {state.teams.map((t, i) => `${TEAMS[i].icon} ${t.reduce((n, p) => n + (r.tricks[p] ?? 0), 0)} el, ${r.gains[t[0]] > 0 ? '+' : ''}${r.gains[t[0]]}`).join(' · ')}
        </p>
      )}
      <table>
        <thead>
          <tr>
            <th>Oyuncu</th>
            <th>Aldığı el</th>
            <th>Bu el</th>
            <th>Toplam</th>
          </tr>
        </thead>
        <tbody>
          {state.order
            .slice()
            .sort((a, b) => state.scores[b] - state.scores[a])
            .map((p) => (
              <tr key={p} class={p === me ? 'me' : ''}>
                <td>
                  <span class="dot" style={{ background: color(p) }} /> {name(p)}
                </td>
                <td>{r.tricks[p]}</td>
                <td class={r.gains[p] < 0 ? 'bad' : r.gains[p] > 0 ? 'ok' : ''}>
                  {r.gains[p] > 0 ? `+${r.gains[p]}` : r.gains[p]}
                </td>
                <td>
                  <b>{state.scores[p]}</b>
                </td>
              </tr>
            ))}
        </tbody>
      </table>
    </div>
  );
}

export function BatakView({ state, me, players, send, live, now, secret }: VersusViewProps<BatakState, BatakAction>) {
  const [, setT] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setT((x) => x + 1), 250);
    return () => clearInterval(t);
  }, []);
  const { name, color } = useNames(players, me);
  const n = state.order.length;
  const seated = state.order.includes(me) && !state.gone.includes(me);
  const hand: Card[] = seated ? ((secret as BatakSecret | null)?.hand ?? []) : [];
  const rows = handRows(hand.length);
  const myTurn = live && seated && state.turn === me;

  // Seats are drawn relative to me: I always sit at the bottom.
  const base = Math.max(0, state.order.indexOf(me));
  const seats = state.order.map((_, i) => state.order[(base + i) % n]);
  const posOf = (id: PlayerId) => SEAT_CLASS[n]?.[seats.indexOf(id)] ?? 'top';

  const legal =
    myTurn && state.phase === 'play' && !state.pauseEnd
      ? legalCards(hand, state.trick, state.trump, state.trumpBroken, state.level > 0)
      : [];

  const remaining = state.turnEnd ? Math.max(0, Math.ceil((state.turnEnd - now()) / 1000)) : null;
  const nextIn = state.phaseEnd ? Math.max(0, Math.ceil((state.phaseEnd - now()) / 1000)) : null;
  const max = tricksPerDeal(n);
  const low = Math.max(minBidOf(state), state.bid + 1);

  let status: string;
  if (state.phase === 'over') status = 'Oyun bitti';
  else if (state.phase === 'handEnd') status = `${state.deal + 1}. el bitti`;
  else if (state.pauseEnd && state.trick.length) status = `Eli ${name(trickWinnerOf(state))} aldı`;
  else if (myTurn)
    status =
      state.phase === 'bid'
        ? 'İhale sırası sende: kaç el alacağını söyle ya da pas geç'
        : state.phase === 'trump'
          ? 'İhaleyi aldın! Koz rengini seç'
          : 'Sıra sende: oynanabilen kartlar yeşil çerçeveli';
  else if (state.turn)
    status =
      state.phase === 'bid'
        ? `${name(state.turn)} ihale düşünüyor`
        : state.phase === 'trump'
          ? `${name(state.turn)} koz seçiyor`
          : `${name(state.turn)} oynuyor`;
  else status = '';

  return (
    <div class="batak">
      {state.teams && <TeamScore teams={state.teams} score={state.teams.map((t) => state.scores[t[0]] ?? 0)} me={me} label="Eşli · karşındaki ortağın" />}
      <div class="bt-head">
        <span>
          El {Math.min(state.deal + 1, state.deals)}/{state.deals}
        </span>
        {state.trump !== null && state.phase !== 'bid' && (
          <span class={`bt-trump ${SUITS[state.trump].red ? 'red' : ''}`} title="Koz">
            Koz: <b>{SUITS[state.trump].icon}</b> {SUITS[state.trump].name}
            {!state.trumpBroken && state.phase === 'play' && <small> (henüz kırılmadı)</small>}
          </span>
        )}
        {state.bidder && state.phase !== 'bid' && (
          <span>
            İhale: <b style={{ color: color(state.bidder) }}>{name(state.bidder)}</b> {state.bid}
          </span>
        )}
        {remaining !== null && state.turn && (
          <span class={`bt-clock ${remaining <= 5 ? 'low' : ''}`} title="Kalan süre">
            ⏱ {remaining}
          </span>
        )}
      </div>

      <div class={`bt-table n${n}`}>
        {seats.map((id) => (
          <Seat key={id} id={id} pos={posOf(id)} state={state} me={me} players={players} />
        ))}
        <div class="bt-center">
          {state.phase === 'handEnd' || state.phase === 'over' ? (
            state.history.length > 0 && <DealSummary r={state.history[state.history.length - 1]} state={state} me={me} players={players} />
          ) : state.trick.length > 0 ? (
            state.trick.map((p) => (
              <div key={`${p.by}${p.card}`} class={`bt-played ${posOf(p.by)}`}>
                <CardFace card={p.card} small glow={!!state.pauseEnd && trickWinnerOf(state) === p.by} />
              </div>
            ))
          ) : state.phase === 'play' && state.lastTrick ? (
            <p class="bt-hint">Eli {name(state.lastTrick.winner)} aldı. {state.turn ? `${name(state.turn)} başlıyor.` : ''}</p>
          ) : state.phase === 'bid' ? (
            <p class="bt-hint">
              İhale: {state.bidder ? `${name(state.bidder)} ${state.bid}` : `en az ${minBidOf(state)}`} · en fazla {max}
            </p>
          ) : null}
        </div>
      </div>

      {state.note && <p class="bt-note">{state.note}</p>}
      <p class={`status ${myTurn ? 'mine' : ''}`} aria-live="polite">
        {status}
      </p>

      {myTurn && state.phase === 'bid' && (
        <div class="bt-actions bt-bids" role="group" aria-label="İhale">
          {Array.from({ length: max - low + 1 }, (_, i) => low + i).map((v) => (
            <button key={v} type="button" class="btn small" onClick={() => send({ t: 'bid', n: v })}>
              {v}
            </button>
          ))}
          <button type="button" class="btn small ghost" disabled={!canPass(state, me)} onClick={() => send({ t: 'pass' })}>
            Pas
          </button>
        </div>
      )}
      {myTurn && state.phase === 'trump' && (
        <div class="bt-actions" role="group" aria-label="Koz seç">
          {([0, 1, 2, 3] as Suit[]).map((s) => (
            <button key={s} type="button" class={`btn bt-suit ${SUITS[s].red ? 'red' : ''}`} onClick={() => send({ t: 'trump', suit: s })}>
              {SUITS[s].icon} {SUITS[s].name}
            </button>
          ))}
        </div>
      )}
      {live && state.phase === 'handEnd' && seated && (
        <div class="bt-actions">
          <button type="button" class="btn primary" disabled={state.ready.includes(me)} onClick={() => send({ t: 'next' })}>
            {state.ready.includes(me)
              ? `Bekleniyor (${state.ready.length}/${active(state).length})`
              : state.deal + 1 >= state.deals
                ? 'Sonuçlara geç'
                : 'Sonraki ele geç'}
          </button>
          {nextIn !== null && <small class="bt-hint">{nextIn} sn içinde kendiliğinden geçer</small>}
        </div>
      )}

      {seated && hand.length > 0 && (
        <div class={`bt-hand ${hand.length > 13 ? 'tight' : ''} ${rows.class}`} style={rows.style} role="group" aria-label="Elindeki kartlar">
          {hand.map((c, i) => (
            <CardFace
              key={c}
              card={c}
              delay={state.phase === 'bid' && state.trick.length === 0 ? i * 25 : 0}
              onClick={() => send({ t: 'play', card: c })}
              disabled={!legal.includes(c)}
              playable={legal.includes(c)}
            />
          ))}
        </div>
      )}
      {!seated && state.phase !== 'over' && <p class="bt-hint">İzliyorsun: kartları sadece sahipleri görür.</p>}
    </div>
  );
}

function trickWinnerOf(s: BatakState): PlayerId {
  return trickWinner(s.trick, s.trump);
}
