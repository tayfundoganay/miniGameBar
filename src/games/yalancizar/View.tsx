import { useEffect, useState } from 'preact/hooks';
import type { PlayerId, VersusViewProps } from '../../core/types';
import { colorOf } from '../../ui/colors';
import { inGame, isRaise, lowestFace, totalDice, type YalanciZarAction, type YalanciZarSecret, type YalanciZarState } from './logic';
import './style.css';

/** "4'lü", "6'lı": a face with its Turkish suffix. */
const faceName = (f: number) => `${f}${["'li", "'li", "'li", "'lü", "'lü", "'li", "'lı"][f] ?? ''}`;

/** Pip cells (1-9, row by row on a 3x3 grid) for each face. */
const PIPS: number[][] = [[], [5], [3, 7], [3, 5, 7], [1, 3, 7, 9], [1, 3, 5, 7, 9], [1, 3, 4, 6, 7, 9]];

type DieProps = {
  v: number;
  /** Counts for the called bid during a reveal. */
  hit?: boolean;
  /** Does not count during a reveal: dimmed. */
  miss?: boolean;
  hidden?: boolean;
  /** Small die used inside text and buttons. */
  inline?: boolean;
  big?: boolean;
  /** Position in the hand, staggers the roll animation. */
  i?: number;
};

function Die({ v, hit, miss, hidden, inline, big, i = 0 }: DieProps) {
  const cls = ['yz-die', hidden ? 'hidden' : `f${v}`, hit && 'hit', miss && 'miss', inline && 'inline', big && 'big'].filter(Boolean).join(' ');
  return (
    <span class={cls} role="img" aria-label={hidden ? 'kapalı zar' : `${v}`} style={inline ? undefined : ({ '--i': i } as any)}>
      {hidden ? <span class="yz-q-mark">?</span> : PIPS[v].map((c) => <span key={c} class="pip" style={{ gridArea: `p${c}` }} />)}
    </span>
  );
}

export function YalanciZarView({ state, me, players, send, live, now, secret }: VersusViewProps<YalanciZarState, YalanciZarAction>) {
  const [, setT] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setT((x) => x + 1), 250);
    return () => clearInterval(t);
  }, []);
  const name = (id: PlayerId | null) => (id === me ? 'Sen' : (players.find((p) => p.id === id)?.name ?? '?'));
  const color = (id: PlayerId) => colorOf(players.find((p) => p.id === id)?.color);
  const mine = (secret as YalanciZarSecret | null)?.dice ?? [];
  const seated = inGame(state).includes(me);
  const myTurn = live && seated && state.phase === 'bid' && state.turn === me;
  const total = totalDice(state);
  const low = lowestFace(state);

  const b = state.bid;
  const [q, setQ] = useState(1);
  const [f, setF] = useState(2);
  // Keep the picker at the smallest legal raise when the bid changes.
  const bidKey = b ? `${b.q}x${b.f}:${state.round}` : `none:${state.round}`;
  const [seen, setSeen] = useState('');
  if (seen !== bidKey) {
    setSeen(bidKey);
    if (!b) {
      setQ(1);
      setF(low);
    } else if (b.f < 6) {
      setQ(b.q);
      setF(b.f + 1);
    } else {
      setQ(b.q + 1);
      setF(low);
    }
  }
  const legal = isRaise(state, q, f);

  const remaining = state.turnEnd ? Math.max(0, Math.ceil((state.turnEnd - now()) / 1000)) : null;
  const r = state.reveal;

  let status: string;
  if (state.phase === 'over') status = 'Oyun bitti';
  else if (state.phase === 'reveal' && r) {
    const verdict = r.call === 'tam' ? (r.gainer ? 'Tam bildi! Bir zar geri kazandı.' : 'Tam tutmadı.') : r.loser === r.bid.by ? 'Yalanmış!' : 'Doğruymuş!';
    // Spell out the jokers so "1 four on the table" does not look like a wrong count.
    const found = r.wild ? `${r.faces} tane ${faceName(r.bid.f)} + ${r.wild} joker ${faceName(1)} = ${r.count} tane` : `${r.count} tane`;
    status = `${name(r.caller)} "${r.call === 'tam' ? 'Tam!' : 'Yalan!'}" dedi: en az ${r.bid.q} tane ${faceName(r.bid.f)} istendi, ${found} çıktı. ${verdict}`;
  } else if (myTurn) status = b ? `Sıra sende: artır ya da "Yalan!" de` : 'Sıra sende: ilk teklifi ver';
  else if (state.turn) status = `${name(state.turn)} düşünüyor…`;
  else status = '';

  return (
    <div class="yz">
      <div class="yz-head">
        <span>Masada toplam <b>{total}</b> zar</span>
        {state.jokers && (
          <span class="yz-joker">
            <Die v={1} inline /> birler joker
          </span>
        )}
        {remaining !== null && state.phase === 'bid' && <span class={`yz-clock ${remaining <= 5 ? 'low' : ''}`}>⏱ {remaining}</span>}
      </div>

      <div class="yz-table">
        {state.order.map((p) => {
          const n = state.counts[p] ?? 0;
          const out = n === 0 || state.gone.includes(p);
          const shown = state.phase === 'reveal' ? r?.dice[p] : undefined;
          return (
            <div key={p} class={`yz-seat ${state.turn === p ? 'turn' : ''} ${out ? 'out' : ''}`} style={{ '--pc': color(p) } as any}>
              <div class="yz-name">
                <span class="dot" style={{ background: color(p) }} /> <b>{name(p)}</b>
                {r && r.loser === p && state.phase === 'reveal' && <span class="yz-tag bad">-1 zar</span>}
                {r && r.gainer === p && state.phase === 'reveal' && <span class="yz-tag ok">+1 zar</span>}
                {out && <span class="yz-tag">{state.gone.includes(p) ? 'ayrıldı' : 'elendi'}</span>}
              </div>
              <div class="yz-dice">
                {shown
                  ? shown.map((v, i) => {
                      const hit = !!r && (v === r.bid.f || (state.jokers && v === 1));
                      return <Die key={`r${state.round}-${i}`} v={v} i={i} hit={hit} miss={!hit} big={p === me} />;
                    })
                  : p === me && mine.length
                    ? mine.map((v, i) => <Die key={`${state.round}-${i}`} v={v} i={i} big />)
                    : Array.from({ length: n }, (_, i) => <Die key={`${state.round}-${i}`} v={0} i={i} hidden />)}
              </div>
              {state.phase === 'bid' && b?.by === p && (
                <div class="yz-said">
                  “{b.q} tane <Die v={b.f} inline />”
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div class="yz-bid">
        {b ? (
          <>
            Son teklif: <b style={{ color: color(b.by) }}>{name(b.by)}</b> → en az <b>{b.q}</b> tane <Die v={b.f} inline />
          </>
        ) : state.phase === 'bid' ? (
          'Henüz teklif yok'
        ) : null}
      </div>

      <p class={`status ${myTurn ? 'mine' : ''}`} aria-live="polite">
        {status}
      </p>
      {state.note && <p class="yz-note">{state.note}</p>}

      {myTurn && (
        <div class="yz-controls">
          <div class="yz-picker">
            <button type="button" class="btn small" onClick={() => setQ(Math.max(1, q - 1))} aria-label="Azalt">
              −
            </button>
            <b class="yz-q">{q}</b>
            <button type="button" class="btn small" onClick={() => setQ(Math.min(total, q + 1))} aria-label="Artır">
              +
            </button>
            <span>tane</span>
            {[1, 2, 3, 4, 5, 6]
              .filter((v) => v >= low)
              .map((v) => (
                <button key={v} type="button" class={`btn yz-pick ${f === v ? 'on' : ''}`} onClick={() => setF(v)} aria-label={`${v}`}>
                  <Die v={v} inline />
                </button>
              ))}
          </div>
          <div class="yz-buttons">
            <button type="button" class="btn primary" disabled={!legal} onClick={() => send({ t: 'bid', q, f })}>
              {q} tane <Die v={f} inline /> de
            </button>
            {b && (
              <button type="button" class="btn yz-liar" onClick={() => send({ t: 'yalan' })}>
                🤥 Yalan!
              </button>
            )}
            {b && state.exact && (
              <button type="button" class="btn" onClick={() => send({ t: 'tam' })}>
                🎯 Tam!
              </button>
            )}
          </div>
        </div>
      )}

      {live && state.phase === 'reveal' && !state.gone.includes(me) && state.order.includes(me) && (
        <div class="yz-buttons">
          <button type="button" class="btn primary" disabled={state.ready.includes(me)} onClick={() => send({ t: 'next' })}>
            {state.ready.includes(me) ? 'Bekleniyor…' : 'Sonraki tur'}
          </button>
        </div>
      )}
      {!seated && state.phase === 'bid' && state.order.includes(me) && <p class="yz-note">Zarların bitti: kalanların blöflerini izle.</p>}
    </div>
  );
}
