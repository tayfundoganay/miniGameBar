import { useEffect, useRef, useState } from 'preact/hooks';
import { fold } from '../../core/text';
import type { PlayerId, VersusViewProps } from '../../core/types';
import { colorOf } from '../../ui/colors';
import { MAX_ANSWER, active, autoValid, roundPoints, sameAs, vetoKey, vetoed, type IsimAction, type IsimState } from './logic';
import './style.css';

export function IsimSehirView({ state, me, players, send, live, now, secret }: VersusViewProps<IsimState, IsimAction>) {
  const [, setT] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setT((x) => x + 1), 250);
    return () => clearInterval(t);
  }, []);
  const name = (id: PlayerId) => (id === me ? 'Sen' : (players.find((p) => p.id === id)?.name ?? '?'));
  const color = (id: PlayerId) => colorOf(players.find((p) => p.id === id)?.color);
  const playing = active(state).includes(me);
  const roundKey = `${state.round}:${state.epoch}`;
  const saved = (secret as { answers: string[] } | null)?.answers ?? [];

  const [draft, setDraft] = useState<{ key: string; list: string[] }>({ key: '', list: [] });
  const list = draft.key === roundKey ? draft.list : state.cats.map((_, c) => saved[c] ?? '');
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const latest = useRef(list);
  latest.current = list;
  const flush = () => {
    clearTimeout(timer.current);
    if (live && playing && state.phase === 'write') send({ t: 'answers', list: latest.current });
  };
  const edit = (c: number, v: string) => {
    const next = list.slice();
    next[c] = v;
    setDraft({ key: roundKey, list: next });
    latest.current = next;
    clearTimeout(timer.current);
    timer.current = setTimeout(flush, 700);
  };
  useEffect(() => () => clearTimeout(timer.current), []);

  const remaining = state.phaseEnd ? Math.max(0, Math.ceil((state.phaseEnd - now()) / 1000)) : null;
  // Send the last words just before the time is up.
  useEffect(() => {
    if (state.phase === 'write' && remaining !== null && remaining <= 1) flush();
  }, [remaining, state.phase]);

  const full = list.every((a) => a.trim().length > 0);
  const alive = active(state);
  const preview = state.phase === 'review' ? roundPoints(state) : state.gains;
  const ranked = state.order.slice().sort((a, b) => state.scores[b] - state.scores[a]);

  let status: string;
  if (state.phase === 'write')
    status = state.stoppedBy ? `🛑 ${name(state.stoppedBy)} "Dur!" dedi: son saniyeler!` : playing ? `"${state.letter}" harfiyle başlayan kelimeler yaz` : 'Oyuncular yazıyor…';
  else if (state.phase === 'review')
    status =
      remaining !== null
        ? `Çoğunluk hazır: ${remaining} sn sonra puanlar hesaplanacak`
        : playing
          ? 'Yanlış bulduğun cevaba dokun ve itiraz et (çoğunluk itiraz ederse puan almaz). Herkes hazır olunca geçilir.'
          : 'Cevaplar kontrol ediliyor';
  else if (state.phase === 'score') status = 'Tur puanları';
  else status = 'Oyun bitti!';

  return (
    <div class="is">
      <div class="is-top">
        <div class={`is-letter ${state.phase === 'write' ? 'live' : ''}`}>{state.phase === 'over' ? '🏁' : state.letter}</div>
        <div class="is-info">
          <small class="muted">
            Tur {Math.min(state.round + 1, state.rounds)}/{state.rounds}
          </small>
          {state.phase === 'review' && remaining === null ? (
            <div class="is-timer" title="Süre yok: herkes hazır olunca ya da çoğunluk hazır olunca geri sayım başlar">
              ✋ {state.ready.length}/{alive.length}
            </div>
          ) : (
            <div class={`is-timer ${remaining !== null && remaining <= 10 && (state.phase === 'write' || state.phase === 'review') ? 'low' : ''}`}>⏱ {remaining ?? '…'}</div>
          )}
        </div>
        <div class="is-board">
          {ranked.map((p) => (
            <span key={p} class={`is-chip ${state.gone.includes(p) ? 'gone' : ''}`} style={{ '--pc': color(p) } as any}>
              {name(p)} <b>{state.scores[p]}</b>
              {state.phase === 'write' && <small> ✏️{state.filled[p] ?? 0}/{state.cats.length}</small>}
            </span>
          ))}
        </div>
      </div>

      <p class={`status ${playing && state.phase === 'write' ? 'mine' : ''}`} aria-live="polite">
        {status}
      </p>

      {state.phase === 'write' && playing && (
        <form
          class="is-form"
          onSubmit={(e) => {
            e.preventDefault();
            flush();
          }}
        >
          {state.cats.map((cat, c) => (
            <label key={cat} class={`is-field ${list[c] && !autoValidText(list[c], state.letter) ? 'bad' : ''}`}>
              <span>{cat}</span>
              <input
                value={list[c]}
                maxLength={MAX_ANSWER}
                disabled={!live}
                placeholder={`${state.letter}…`}
                autoComplete="off"
                autoCapitalize="words"
                onInput={(e) => edit(c, (e.target as HTMLInputElement).value)}
                onBlur={flush}
              />
            </label>
          ))}
          <div class="is-row">
            <button type="submit" class="btn">
              Kaydet
            </button>
            <button
              type="button"
              class="btn primary"
              disabled={!full || !!state.stoppedBy || !live}
              onClick={() => {
                flush();
                setTimeout(() => send({ t: 'stop' }), 50);
              }}
              title="Hepsini doldurduysan herkese 5 sn kalsın"
            >
              🛑 Dur!
            </button>
          </div>
        </form>
      )}

      {(state.phase === 'review' || state.phase === 'score' || state.phase === 'over') && state.cats.length > 0 && Object.keys(state.answers).length > 0 && (
        <div class="is-table-wrap">
          <table class="is-table">
            <thead>
              <tr>
                <th />
                {state.cats.map((c) => (
                  <th key={c}>{c}</th>
                ))}
                <th>Tur</th>
              </tr>
            </thead>
            <tbody>
              {alive.map((p) => (
                <tr key={p} class={p === me ? 'me' : ''}>
                  <th>
                    <span class="dot" style={{ background: color(p) }} /> {name(p)}
                  </th>
                  {state.cats.map((_, c) => {
                    const text = state.answers[p]?.[c] ?? '';
                    const ok = autoValid(state, p, c);
                    const v = vetoed(state, p, c);
                    const mine = (state.vetoes[vetoKey(p, c)] ?? []).includes(me);
                    const n = (state.vetoes[vetoKey(p, c)] ?? []).length;
                    const pts = preview[p]?.[c] ?? 0;
                    // Spelled differently but counted as the same: show with which word.
                    const twin = sameAs(state, p, c)
                      .map((q) => state.answers[q][c])
                      .find((w) => fold(w) !== fold(text));
                    const canVeto = state.phase === 'review' && live && playing && p !== me && ok;
                    return (
                      <td key={c} class={`${!ok ? 'bad' : v ? 'vetoed' : ''} ${mine ? 'objected' : ''}`}>
                        <button type="button" class="is-cell" disabled={!canVeto} onClick={() => send({ t: 'veto', p, c })} title={canVeto ? (mine ? 'İtirazı geri al' : 'İtiraz et') : undefined}>
                          <span class="is-word">{text || '—'}</span>
                          <span class="is-pts">
                            {pts > 0 ? `+${pts}` : '0'}
                            {n > 0 && <i> ✋{n}</i>}
                          </span>
                          {twin && <small class="is-twin">= {twin}</small>}
                        </button>
                      </td>
                    );
                  })}
                  <td>
                    <b>{(preview[p] ?? []).reduce((a, b) => a + b, 0)}</b>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {live && playing && (state.phase === 'review' || state.phase === 'score') && (
        <div class="is-row">
          <button type="button" class="btn primary" disabled={state.ready.includes(me)} onClick={() => send({ t: 'ready' })}>
            {state.ready.includes(me) ? `Bekleniyor (${state.ready.length}/${alive.length})` : state.phase === 'review' ? 'Kontrol tamam' : state.round + 1 >= state.rounds ? 'Sonuçlara geç' : 'Sonraki harf'}
          </button>
        </div>
      )}
    </div>
  );
}

function autoValidText(word: string, letter: string): boolean {
  return autoValid({ answers: { x: [word] }, letter } as unknown as IsimState, 'x', 0);
}
