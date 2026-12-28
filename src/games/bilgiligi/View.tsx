import { useEffect, useState } from 'preact/hooks';
import type { PlayerId, VersusViewProps } from '../../core/types';
import { colorOf } from '../../ui/colors';
import { formatWeight } from '../../core/scoring';
import { ASK_MS, STAKES, active, isFinal, maxBet, type BilgiAction, type BilgiState, type Mine } from './logic';
import { CATEGORIES, CATEGORY_ICONS } from './questions';
import './style.css';

const LETTERS = ['A', 'B', 'C', 'D'];

/** "×1,5" for a bet (position in STAKES). */
const stakeLabel = (bet: number) => formatWeight((STAKES[bet - 1] ?? STAKES[0]).x);
/** Scores can be negative: a real minus sign reads better than a hyphen. */
const num = (n: number) => (n < 0 ? `−${-n}` : `${n}`);

export function BilgiLigiView({ state, me, players, send, live, now, secret }: VersusViewProps<BilgiState, BilgiAction>) {
  const [, setT] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setT((x) => x + 1), 200);
    return () => clearInterval(t);
  }, []);
  const mine = (secret ?? null) as Mine | null;
  const qKey = `${state.n}:${state.epoch}`;
  const [local, setLocal] = useState<{ key: string; bet?: number; answer?: number }>({ key: '' });
  const loc = local.key === qKey ? local : { key: qKey };

  const name = (id: PlayerId) => (id === me ? 'Sen' : (players.find((p) => p.id === id)?.name ?? '?'));
  const color = (id: PlayerId) => colorOf(players.find((p) => p.id === id)?.color);
  const playing = state.order.includes(me) && !state.gone.includes(me);
  const t = now();
  const remainingMs = state.phaseEnd ? Math.max(0, state.phaseEnd - t) : 0;
  const remaining = state.phaseEnd ? Math.ceil(remainingMs / 1000) : null;
  const alive = active(state);
  const final = isFinal(state);
  const myBet = loc.bet ?? mine?.bet ?? state.bets[me] ?? 1;
  // After the reveal only what the host counted matters: a last-moment change may have come too late.
  const myAnswer = state.reveal ? (state.reveal.answers[me] ?? null) : (loc.answer ?? mine?.answer ?? null);
  const answered = state.answered.includes(me) || loc.answer !== undefined;
  const lastChance = state.phase === 'ask' && alive.every((p) => state.answered.includes(p));

  // Number keys: 1-3 (4 on the final) to stake, 1-4 to answer.
  useEffect(() => {
    if (!live || !playing) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA')) return;
      const n = Number(e.key);
      if (!Number.isInteger(n) || n < 1) return;
      if (state.phase === 'bet' && n <= maxBet(state)) bet(n);
      if (state.phase === 'ask' && n <= 4) {
        // Drop the focus ring of an option clicked before, or two options look picked.
        if (el?.classList.contains('bl-opt')) el.blur();
        answer(n - 1);
      }
    };
    const onEnter = (e: KeyboardEvent) => {
      if (e.key === 'Enter' && state.phase === 'reveal' && !(e.target as HTMLElement | null)?.closest('input, textarea, button')) next();
    };
    window.addEventListener('keydown', onEnter);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keydown', onEnter);
    };
  });

  function bet(v: number) {
    if (state.phase !== 'bet' || !live || !playing) return;
    setLocal({ key: qKey, bet: v });
    send({ t: 'bet', v });
  }
  function answer(i: number) {
    if (state.phase !== 'ask' || !live || !playing || myAnswer === i) return;
    setLocal({ key: qKey, answer: i, bet: loc.bet });
    send({ t: 'answer', i });
  }

  const ready = state.ready ?? [];
  const iAmReady = ready.includes(me);
  function next() {
    if (state.phase !== 'reveal' || !live || !playing || iAmReady) return;
    send({ t: 'next' });
  }

  const ranked = state.order.slice().sort((a, b) => state.scores[b] - state.scores[a]);
  const cat = state.category;
  const reveal = state.phase === 'reveal' ? state.reveal : null;

  return (
    <div class="bl">
      <div class="bl-top">
        <div class="bl-progress">
          <small class="muted">{final ? '🔥 FİNAL SORUSU' : `Soru ${Math.min(state.n + 1, state.plan.length)}/${state.plan.length}`}</small>
          <div class="bl-dots">
            {state.plan.map((_, i) => (
              <span key={i} class={`${i < state.n ? 'done' : ''} ${i === state.n && state.phase !== 'over' ? 'now' : ''} ${i === state.plan.length - 1 ? 'final' : ''}`} />
            ))}
          </div>
        </div>
        <div class={`bl-timer ${remaining !== null && remaining <= 5 && state.phase === 'ask' ? 'low' : ''}`}>
          {state.phase === 'over' ? '🏁' : (remaining ?? '…')}
        </div>
      </div>

      {state.phase === 'over' ? (
        <div class="bl-card">
          <h2>Lig tamamlandı!</h2>
          <ol class="bl-podium">
            {ranked.map((id, i) => (
              <li key={id}>
                <span class="bl-place">{['🥇', '🥈', '🥉'][i] ?? `${i + 1}.`}</span>
                <span class="dot" style={{ background: color(id) }} /> {name(id)}
                <span class="muted">
                  {state.rights[id]}/{state.plan.length} doğru
                </span>
                <b class={state.scores[id] < 0 ? 'bl-minus' : ''}>{num(state.scores[id])}</b>
              </li>
            ))}
          </ol>
        </div>
      ) : (
        <div class={`bl-card cat-${cat} ${final ? 'final' : ''}`}>
          <div class="bl-cat">
            <span class="bl-cat-icon">{CATEGORY_ICONS[cat]}</span>
            <b>{CATEGORIES[cat]}</b>
          </div>

          {state.phase === 'bet' && (
            <div class="bl-bet">
              <p>{final ? 'Son soru! Kategoriye ne kadar güveniyorsun?' : 'Soruyu görmeden bahsini koy.'}</p>
              <div class="bl-bets" role="radiogroup" aria-label="Bahis">
                {Array.from({ length: maxBet(state) }, (_, i) => i + 1).map((v) => (
                  <button
                    key={v}
                    type="button"
                    role="radio"
                    aria-checked={myBet === v}
                    class={`bl-chip ${myBet === v ? 'on' : ''}`}
                    disabled={!live || !playing}
                    onClick={() => bet(v)}
                  >
                    {stakeLabel(v)}
                    <small>+{STAKES[v - 1].win}</small>
                    <small>{num(-STAKES[v - 1].lose || 0)}</small>
                  </button>
                ))}
              </div>
              <p class="hint">
                {playing
                  ? `Bilirsen üstteki puan ve hız bonusu, bilemezsen alttaki ceza. Puan eksiye düşebilir. ${state.betDone.length}/${alive.length} kişi seçti.`
                  : 'Oyuncular bahis koyuyor…'}
              </p>
            </div>
          )}

          {(state.phase === 'ask' || state.phase === 'reveal') && state.question && (
            <>
              <h2 class="bl-q">{state.question}</h2>
              {state.phase === 'ask' && <div class="bl-bar" style={{ width: `${(remainingMs / ASK_MS) * 100}%` }} />}
              <div class="bl-options">
                {state.options.map((o, i) => {
                  const right = reveal?.right === i;
                  const wrongPick = reveal && myAnswer === i && !right;
                  const pickers = reveal ? Object.entries(reveal.answers).filter(([, a]) => a === i).map(([p]) => p) : [];
                  return (
                    <button
                      key={i}
                      type="button"
                      class={`bl-opt ${myAnswer === i ? 'picked' : ''} ${right ? 'right' : ''} ${wrongPick ? 'wrong' : ''}`}
                      disabled={state.phase !== 'ask' || !live || !playing}
                      aria-pressed={myAnswer === i}
                      onClick={() => answer(i)}
                    >
                      <span class="bl-letter">{LETTERS[i]}</span>
                      <span class="bl-otext">{o}</span>
                      {pickers.length > 0 && (
                        <span class="bl-pickers">
                          {pickers.map((p) => (
                            <span key={p} class="dot" title={name(p)} style={{ background: color(p) }} />
                          ))}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
              <p class="hint">
                {state.phase === 'ask'
                  ? playing
                    ? answered
                      ? lastChance
                        ? 'Herkes cevapladı, sonuç açılıyor. Değiştirmek için son saniyeler!'
                        : `Bahsin ${stakeLabel(myBet)} · Cevabını süre bitene kadar değiştirebilirsin · ${state.answered.length}/${alive.length} cevapladı`
                      : `Bahsin ${stakeLabel(myBet)} · 1-4 tuşlarıyla da seçebilirsin`
                    : `${state.answered.length}/${alive.length} cevapladı`
                  : reveal && reveal.gains[me] !== undefined
                    ? reveal.gains[me] > 0
                      ? `Doğru! +${reveal.gains[me]}`
                      : reveal.gains[me] < 0
                        ? `${myAnswer === null ? 'Cevap yok' : 'Yanlış'}: ${num(reveal.gains[me])}`
                        : 'Bu soruda puan yok.'
                    : 'Cevap açıklandı.'}
              </p>
              {state.phase === 'reveal' && (
                <div class="bl-next">
                  {playing && (
                    <button class="btn primary" type="button" disabled={!live || iAmReady} onClick={next}>
                      {iAmReady ? 'Bekleniyor…' : isFinal(state) ? 'Sonuçlara geç ⏭' : 'Sonraki soru ⏭'}
                    </button>
                  )}
                  <small class="muted">
                    {ready.length}/{alive.length} hazır · herkes basınca hemen geçilir
                  </small>
                </div>
              )}
            </>
          )}
        </div>
      )}

      <ol class="bl-table">
        {ranked.map((id, i) => {
          const p = players.find((x) => x.id === id);
          const g = reveal?.gains[id];
          return (
            <li key={id} class={`${id === me ? 'me' : ''} ${state.gone.includes(id) || (p && !p.connected) ? 'away' : ''}`}>
              <span class="muted">{i + 1}.</span>
              <span class="dot" style={{ background: color(id) }} />
              <span class="pname">
                {p?.name ?? '?'}
                {id === me && <em> (sen)</em>}
              </span>
              {state.phase === 'bet' && state.betDone.includes(id) && <span title="Bahis koydu">🎲</span>}
              {state.phase !== 'bet' && state.phase !== 'over' && state.bets[id] ? <span class="bl-stake">{stakeLabel(state.bets[id])}</span> : null}
              {state.phase === 'ask' && state.answered.includes(id) && <span title="Cevapladı">✍️</span>}
              {state.phase === 'reveal' && ready.includes(id) && <span title="Sonraki soruya hazır">✓</span>}
              {g !== undefined && <span class={`bl-gain ${g > 0 ? 'up' : g < 0 ? 'down' : ''}`}>{g > 0 ? `+${g}` : num(g)}</span>}
              <b class={state.scores[id] < 0 ? 'bl-minus' : ''}>{num(state.scores[id])}</b>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
