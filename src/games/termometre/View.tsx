import { useEffect, useState } from 'preact/hooks';
import { secondsLeft } from '../../core/ranking';
import type { PlayerId, VersusViewProps } from '../../core/types';
import { colorOf } from '../../ui/colors';
import { LEVELS, MAX_CLUE, active, type TermoAction, type TermoState } from './logic';
import './style.css';

export function TermometreView({ state, me, players, send, live, now, secret }: VersusViewProps<TermoState, TermoAction>) {
  const [, setT] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setT((x) => x + 1), 250);
    return () => clearInterval(t);
  }, []);
  const [text, setText] = useState('');
  const name = (id: PlayerId) => (id === me ? 'Sen' : (players.find((p) => p.id === id)?.name ?? '?'));
  const color = (id: PlayerId) => colorOf(players.find((p) => p.id === id)?.color);
  const playing = active(state).includes(me);
  const can = live && playing && state.phase === 'play';
  const left = secondsLeft(state.phaseEnd, now());
  const myNumber = (secret as { number?: number } | null)?.number;
  const theme = state.themes[Math.min(state.round, state.rounds) - 1];
  const last = state.history[state.history.length - 1];
  const showing = state.phase !== 'play' && last;
  const order = showing ? last.order : state.order;
  const words = LEVELS[state.level]?.words ?? 0;
  const iLocked = state.locked.includes(me);

  const submitClue = (e: Event) => {
    e.preventDefault();
    if (!can || !text.trim()) return;
    send({ t: 'clue', text });
  };
  const move = (id: PlayerId, to: number) => can && send({ t: 'move', id, to });

  return (
    <div class="tm">
      <div class="tm-top">
        <div class="og-box">
          <small class="muted">Tur</small>
          <b>
            {Math.min(state.round, state.rounds)}/{state.rounds}
          </b>
        </div>
        <div class="tm-scale">
          <b>🌡️ {showing ? last.theme.name : theme.name}</b>
          <div class="tm-bar">
            <span>1 · {(showing ? last.theme : theme).low}</span>
            <span>{(showing ? last.theme : theme).high} · 100</span>
          </div>
        </div>
        <div class={`kv-timer ${left !== null && left <= 10 && state.phase === 'play' ? 'low' : ''}`}>{state.phase === 'over' ? '🏁' : (left ?? '…')}</div>
      </div>

      {state.phase === 'play' && playing && (
        <section class="tm-me">
          <div class="tm-num" title="Gizli sayın">
            <small>Gizli sayın</small>
            <b>{myNumber ?? '?'}</b>
          </div>
          <form class="tm-clue" onSubmit={submitClue}>
            <label>
              <span class="muted">
                {theme.name} ölçeğinde {myNumber ?? '?'} olan bir şey yaz{words ? ` (en çok ${words} kelime)` : ''}. Sayı söylemek yasak!
              </span>
              <div class="tm-row">
                <input value={text} maxLength={MAX_CLUE} disabled={!can} placeholder="ör. Karanlıkta çıtırdayan merdiven" onInput={(e) => setText((e.target as HTMLInputElement).value)} />
                <button class="btn primary" type="submit" disabled={!can || !text.trim()}>
                  {state.clues[me] ? 'Güncelle' : 'Yaz'}
                </button>
              </div>
            </label>
          </form>
        </section>
      )}
      {state.phase === 'play' && !playing && <p class="hint">İzliyorsun: takım ipuçlarını sıraya diziyor.</p>}

      <section class="tm-line">
        <div class="tm-ends">
          <span>1 · en düşük ({(showing ? last.theme : theme).low})</span>
          {showing && (
            <b class="tm-result">
              {last.pairs}/{Math.max(1, last.order.length - 1)} doğru komşu
            </b>
          )}
        </div>
        <ol>
          {order.map((id, i) => {
            const ok = showing && i > 0 && last.numbers[order[i - 1]] < last.numbers[id];
            const bad = showing && i > 0 && !ok;
            const clue = showing ? last.clues[id] : state.clues[id];
            return (
              <li key={id} class={`tm-card ${id === me ? 'me' : ''} ${ok ? 'ok' : ''} ${bad ? 'bad' : ''}`} style={{ '--c': color(id) } as any}>
                <span class="tm-pos">{i + 1}</span>
                <div class="tm-body">
                  <b>{clue ?? <span class="muted">yazıyor…</span>}</b>
                  <small>
                    {name(id)}
                    {state.phase === 'play' && state.locked.includes(id) && ' ✅'}
                  </small>
                </div>
                {showing ? (
                  <span class="tm-reveal">{last.numbers[id]}</span>
                ) : (
                  can && (
                    <span class="tm-move">
                      <button type="button" class="btn small ghost" disabled={i === 0} onClick={() => move(id, i - 1)} aria-label="Yukarı taşı (daha düşük)">
                        ▲
                      </button>
                      <button type="button" class="btn small ghost" disabled={i === order.length - 1} onClick={() => move(id, i + 1)} aria-label="Aşağı taşı (daha yüksek)">
                        ▼
                      </button>
                    </span>
                  )
                )}
              </li>
            );
          })}
        </ol>
        <div class="tm-ends">
          <span>100 · en yüksek ({(showing ? last.theme : theme).high})</span>
        </div>
        {state.phase === 'play' && playing && (
          <div class="tm-lock">
            <button type="button" class={`btn ${iLocked ? 'ghost' : 'primary'}`} disabled={!can || !state.clues[me]} onClick={() => send({ t: 'lock', on: !iLocked })}>
              {iLocked ? 'Fikrimi değiştirdim' : '✅ Sıralama tamam'}
            </button>
            <span class="hint">
              {state.locked.length}/{active(state).length} hazır. Herkes onaylayınca sayılar açılır. Sıra değişirse onaylar sıfırlanır.
            </span>
          </div>
        )}
      </section>

      <section class="og-board">
        <h4>{state.phase === 'over' ? '🏁 Takımın skoru' : 'Puanlar'}</h4>
        <ol>
          {state.players
            .slice()
            .sort((a, b) => state.scores[b] - state.scores[a])
            .map((id) => (
              <li key={id} class={state.gone.includes(id) ? 'away' : ''}>
                <span class="dot" style={{ background: color(id) }} />
                <span class="pname">{name(id)}</span>
                {showing && last.points[id] !== undefined && <span class="gain">+{last.points[id]}</span>}
                <b>{state.scores[id]}</b>
              </li>
            ))}
        </ol>
        <p class="hint">Her doğru komşu çifti herkese 1 puan. Kendi kartı tam doğru sıradaysa +1.</p>
      </section>
    </div>
  );
}
