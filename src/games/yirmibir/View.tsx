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
  canDouble as canDoubleHand,
  canSplit as canSplitHand,
  currentHand,
  type Hand,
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

const ADVICE_TEXT = { hit: 'Kart çek', stand: 'Dur', double: 'İki kat', split: 'Böl' } as const;

function Total({ cards, hidden = false }: { cards: number[]; hidden?: boolean }) {
  if (!cards.length) return null;
  const v = handValue(cards);
  return (
    <span class={`yb-total ${v.total > 21 ? 'bust' : v.total === 21 ? 'top' : ''}`}>
      {hidden ? `${v.total} + ?` : v.soft && v.total < 21 ? `${v.total - 10}/${v.total}` : v.total}
    </span>
  );
}

function HandView({ h, o, active, many }: { h: Hand; o?: Outcome; active: boolean; many: boolean }) {
  return (
    <div class={`yb-hand ${active && many ? 'now' : ''}`}>
      <div class="yb-cards">
        {h.cards.map((c, i) => (
          <CardFace key={`${i}-${c}`} card={c} small delay={i < 2 ? i * 120 : 0} />
        ))}
      </div>
      <div class="yb-seat-foot">
        <Total cards={h.cards} />
        <span class="yb-bet">{h.doubled ? `2× ${h.bet / 2}` : h.bet} fiş</span>
        {o ? (
          <span class={`yb-out ${o.delta > 0 ? 'ok' : o.delta < 0 ? 'bad' : ''}`}>
            {OUTCOME_TEXT[o.kind]} {o.delta > 0 ? `+${o.delta}` : o.delta < 0 ? o.delta : ''}
          </span>
        ) : h.status === 'bj' ? (
          <span class="yb-out ok">Blackjack!</span>
        ) : h.status === 'bust' ? (
          <span class="yb-out bad">Battı</span>
        ) : h.status === 'stand' ? (
          <span class="yb-out">Durdu</span>
        ) : active ? (
          <span class="yb-out think">{many ? 'şimdi bu el' : 'düşünüyor…'}</span>
        ) : (
          <span class="yb-out think">bekliyor</span>
        )}
      </div>
    </div>
  );
}

function Seat({ id, state, me, players }: { id: PlayerId; state: YirmiBirState; me: PlayerId; players: Player[] }) {
  const p = players.find((x) => x.id === id);
  const hands = state.seats[id] ?? [];
  const outs = state.outcomes?.[id];
  const gone = state.gone.includes(id);
  const bet = state.bets[id];
  const broke = state.chips[id] <= 0;
  const now = currentHand(state, id);
  const total = outs?.reduce((sum, o) => sum + o.delta, 0);
  return (
    <li
      class={`yb-seat ${id === me ? 'me' : ''} ${gone ? 'gone' : ''} ${total !== undefined && total > 0 ? 'win' : ''} ${hands.length > 1 ? 'wide' : ''}`}
      style={{ '--pc': colorOf(p?.color) } as any}
    >
      <div class="yb-seat-head">
        <span class="dot" style={{ background: colorOf(p?.color) }} />
        <b>{id === me ? 'Sen' : (p?.name ?? '?')}</b>
        <span class="yb-chips" title="Fiş">
          🪙 {state.chips[id]}
        </span>
        {hands.length > 1 && total !== undefined && (
          <span class={`yb-out ${total > 0 ? 'ok' : total < 0 ? 'bad' : ''}`}>{total > 0 ? `+${total}` : total}</span>
        )}
      </div>
      {hands.length ? (
        <div class="yb-hands">
          {hands.map((h, i) => (
            <HandView key={i} h={h} o={outs?.[i]} active={i === now} many={hands.length > 1} />
          ))}
        </div>
      ) : (
        <div class="yb-cards">
          <span class="yb-wait">
            {gone ? 'ayrıldı' : broke ? 'fişi bitti' : state.phase === 'bet' ? (bet ? `✓ ${bet} fiş` : 'bahis düşünüyor…') : ''}
          </span>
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
  const myIndex = currentHand(state, me);
  const myHand = state.seats[me]?.[myIndex]?.cards ?? [];
  const myTurn = live && seated && state.phase === 'play' && myIndex >= 0;
  const canDouble = myTurn && canDoubleHand(state, me);
  const canSplit = myTurn && canSplitHand(state, me);
  const left = state.phaseEnd ? Math.max(0, Math.ceil((state.phaseEnd - now()) / 1000)) : null;
  const hint = LEVELS[state.level].hints && myTurn ? advice(myHand, state.dealer[0], canDouble, canSplit) : null;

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
      else if (k === 'b' && canSplit) send({ t: 'split' });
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
      ? (state.seats[me]?.length ?? 0) > 1
        ? `${myIndex + 1}. elin oynanıyor: kart çek (K), dur (D)${canDouble ? ', iki kat (İ)' : ''}${canSplit ? ', böl (B)' : ''}`
        : `Kart çek (K), dur (D)${canDouble ? ', iki kat (İ)' : ''}${canSplit ? ', böl (B)' : ''}`
      : seated && state.seats[me]
        ? 'Diğer oyuncular bekleniyor'
        : 'Oyuncular oynuyor';
  else {
    const outs = state.outcomes?.[me];
    const sum = outs?.reduce((x, o) => x + o.delta, 0) ?? 0;
    status = !outs
      ? 'El bitti'
      : outs.length === 1
        ? `${OUTCOME_TEXT[outs[0].kind]}${sum ? ` (${sum > 0 ? '+' : ''}${sum} fiş)` : ''}`
        : `${outs.map((o) => OUTCOME_TEXT[o.kind]).join(' · ')} (toplam ${sum > 0 ? '+' : ''}${sum} fiş)`;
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
          <button type="button" class={`btn ghost ${hint === 'split' ? 'hint' : ''}`} disabled={!canSplit} onClick={() => send({ t: 'split' })} title="Aynı değerde iki kartı iki ayrı ele böl (aynı bahis yeniden konur)">
            Böl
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
