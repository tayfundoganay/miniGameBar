import { useEffect, useState } from 'preact/hooks';
import type { Player, PlayerId, VersusViewProps } from '../../core/types';
import { colorOf } from '../../ui/colors';
import { CardFace } from '../kartlar/CardFace';
import {
  BET_CHOICES,
  LEVELS,
  active,
  advice,
  bettors,
  handValue,
  maxBet,
  minBetFor,
  type Outcome,
  type YirmiBirAction,
  type YirmiBirState,
} from './logic';
import './style.css';

const OUTCOME_TEXT: Record<Outcome['kind'], string> = {
  bj: 'Blackjack!',
  win: 'Kazandı',
  push: 'Berabere',
  lose: 'Kaybetti',
  bust: '21\'i geçti',
};

const ADVICE_TEXT = { hit: 'Kart çek', stand: 'Dur', double: 'İki kat' } as const;

function Total({ cards, hidden = false }: { cards: number[]; hidden?: boolean }) {
  if (!cards.length) return null;
  const v = handValue(cards);
  return (
    <span class={`yb-total ${v.total > 21 ? 'bust' : v.total === 21 ? 'top' : ''}`}>
      {hidden ? `${v.total} + ?` : v.soft && v.total < 21 ? `${v.total - 10}/${v.total}` : v.total}
    </span>
  );
}

function Seat({ id, state, me, players }: { id: PlayerId; state: YirmiBirState; me: PlayerId; players: Player[] }) {
  const p = players.find((x) => x.id === id);
  const cards = state.hands[id] ?? [];
  const st = state.status[id];
  const o = state.outcomes?.[id];
  const gone = state.gone.includes(id);
  const bet = state.bets[id];
  const broke = state.chips[id] <= 0;
  return (
    <li class={`yb-seat ${id === me ? 'me' : ''} ${gone ? 'gone' : ''} ${o ? o.kind : ''}`} style={{ '--pc': colorOf(p?.color) } as any}>
      <div class="yb-seat-head">
        <span class="dot" style={{ background: colorOf(p?.color) }} />
        <b>{id === me ? 'Sen' : (p?.name ?? '?')}</b>
        <span class="yb-chips" title="Fiş">
          🪙 {state.chips[id]}
        </span>
      </div>
      <div class="yb-cards">
        {cards.map((c, i) => (
          <CardFace key={`${i}-${c}`} card={c} small delay={i < 2 ? i * 120 : 0} />
        ))}
        {!cards.length && (
          <span class="yb-wait">
            {gone ? 'ayrıldı' : broke ? 'fişi bitti' : state.phase === 'bet' ? (bet ? `✓ ${bet} fiş` : 'bahis düşünüyor…') : ''}
          </span>
        )}
      </div>
      {cards.length > 0 && (
        <div class="yb-seat-foot">
          <Total cards={cards} />
          {bet > 0 && <span class="yb-bet">{state.doubled.includes(id) ? `2× ${bet}` : bet} fiş</span>}
          {o ? (
            <span class={`yb-out ${o.delta > 0 ? 'ok' : o.delta < 0 ? 'bad' : ''}`}>
              {OUTCOME_TEXT[o.kind]} {o.delta > 0 ? `+${o.delta}` : o.delta < 0 ? o.delta : ''}
            </span>
          ) : st === 'bj' ? (
            <span class="yb-out ok">Blackjack!</span>
          ) : st === 'bust' ? (
            <span class="yb-out bad">Battı</span>
          ) : st === 'stand' ? (
            <span class="yb-out">Durdu</span>
          ) : st === 'play' ? (
            <span class="yb-out think">düşünüyor…</span>
          ) : null}
        </div>
      )}
    </li>
  );
}

export function YirmiBirView({ state, me, players, send, live, now }: VersusViewProps<YirmiBirState, YirmiBirAction>) {
  const [, setT] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setT((x) => x + 1), 250);
    return () => clearInterval(t);
  }, []);
  const seated = state.order.includes(me) && !state.gone.includes(me);
  const canBet = live && seated && state.phase === 'bet' && bettors(state).includes(me);
  const myHand = state.hands[me] ?? [];
  const myTurn = live && seated && state.phase === 'play' && state.status[me] === 'play';
  const canDouble = myTurn && myHand.length === 2 && state.chips[me] >= state.bets[me] * 2;
  const left = state.phaseEnd ? Math.max(0, Math.ceil((state.phaseEnd - now()) / 1000)) : null;
  const hint = LEVELS[state.level].hints && myTurn ? advice(myHand, state.dealer[0], canDouble) : null;

  useEffect(() => {
    if (!myTurn) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
      const k = e.key.toLowerCase();
      if (k === 'k') send({ t: 'hit' });
      else if (k === 'd') send({ t: 'stand' });
      else if (k === 'i' && canDouble) send({ t: 'double' });
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  let status: string;
  if (state.phase === 'over') status = 'Oyun bitti';
  else if (state.phase === 'bet')
    status = canBet
      ? state.bets[me]
        ? `Bahsin ${state.bets[me]} fiş · diğerleri bekleniyor (kartlar dağılana kadar değiştirebilirsin)`
        : 'Bahsini seç'
      : `Bahisler bekleniyor (${bettors(state).filter((p) => state.bets[p] > 0).length}/${bettors(state).length})`;
  else if (state.phase === 'play')
    status = myTurn
      ? 'Kart çek (K), dur (D) ya da iki kat (İ)'
      : seated && state.status[me] && state.status[me] !== 'out'
        ? 'Diğer oyuncular bekleniyor'
        : 'Oyuncular oynuyor';
  else {
    const o = state.outcomes?.[me];
    status = o ? `${OUTCOME_TEXT[o.kind]}${o.delta ? ` (${o.delta > 0 ? '+' : ''}${o.delta} fiş)` : ''}` : 'El bitti';
  }

  const dealerTotal = state.dealer.length ? handValue(state.dealer).total : 0;

  return (
    <div class="yirmibir">
      <div class="yb-head">
        <span>
          El {state.round + 1}/{state.rounds}
        </span>
        {LEVELS[state.level].hitSoft17 && <span title="Krupiye yumuşak 17'de de kart çeker">Krupiye yumuşak 17'de çeker</span>}
        {state.shoeCount > 0 && <span title="Destede kalan kart">Deste: {state.shoeCount} kart</span>}
        {left !== null && state.phase !== 'over' && (
          <span class={`yb-clock ${left <= 5 ? 'low' : ''}`} title="Kalan süre">
            ⏱ {left}
          </span>
        )}
      </div>

      <div class="yb-table">
        <div class="yb-dealer">
          <span class="yb-label">Krupiye</span>
          <div class="yb-cards">
            {state.dealer.map((c, i) => (
              <CardFace key={`${i}-${c}`} card={c} delay={i * 150} />
            ))}
            {state.holeHidden && state.dealer.length === 1 && <CardFace card={null} delay={150} />}
            {!state.dealer.length && <span class="yb-wait">Bahisler bekleniyor</span>}
          </div>
          {state.dealer.length > 0 && (
            <div class="yb-seat-foot">
              <Total cards={state.dealer} hidden={state.holeHidden} />
              {!state.holeHidden && dealerTotal > 21 && <span class="yb-out ok">Krupiye battı!</span>}
            </div>
          )}
          <small class="yb-rule">Krupiye 17'ye kadar çeker · Blackjack 3:2 öder</small>
        </div>
        <ul class="yb-seats">
          {state.order.map((id) => (
            <Seat key={id} id={id} state={state} me={me} players={players} />
          ))}
        </ul>
      </div>

      {state.note && <p class="yb-note">{state.note}</p>}
      <p class={`status ${canBet && !state.bets[me] ? 'mine' : myTurn ? 'mine' : ''}`} aria-live="polite">
        {status}
      </p>

      {canBet && (
        <div class="yb-actions" role="group" aria-label="Bahis">
          {BET_CHOICES.filter((v) => v <= maxBet(state, me) && v >= minBetFor(state, me)).map((v) => (
            <button key={v} type="button" class={`yb-chip ${state.bets[me] === v ? 'on' : ''}`} onClick={() => send({ t: 'bet', amount: v })}>
              {v}
            </button>
          ))}
          {!BET_CHOICES.includes(maxBet(state, me) as any) && (
            <button
              type="button"
              class={`yb-chip all ${state.bets[me] === maxBet(state, me) ? 'on' : ''}`}
              onClick={() => send({ t: 'bet', amount: maxBet(state, me) })}
            >
              Hepsi ({maxBet(state, me)})
            </button>
          )}
        </div>
      )}
      {myTurn && (
        <div class="yb-actions" role="group" aria-label="Hamle">
          <button type="button" class={`btn primary ${hint === 'hit' ? 'hint' : ''}`} onClick={() => send({ t: 'hit' })}>
            Kart çek
          </button>
          <button type="button" class={`btn ${hint === 'stand' ? 'hint' : ''}`} onClick={() => send({ t: 'stand' })}>
            Dur
          </button>
          <button type="button" class={`btn ghost ${hint === 'double' ? 'hint' : ''}`} disabled={!canDouble} onClick={() => send({ t: 'double' })} title="Bahsi ikiye katla, bir kart al ve dur">
            İki kat
          </button>
          {hint && <small class="yb-hint">💡 Öneri: {ADVICE_TEXT[hint]}</small>}
        </div>
      )}
      {live && seated && state.phase === 'reveal' && (
        <div class="yb-actions">
          <button type="button" class="btn primary" disabled={state.ready.includes(me)} onClick={() => send({ t: 'next' })}>
            {state.ready.includes(me)
              ? `Bekleniyor (${state.ready.length}/${active(state).length})`
              : state.round + 1 >= state.rounds
                ? 'Sonuçlara geç'
                : 'Sonraki el'}
          </button>
        </div>
      )}
    </div>
  );
}
