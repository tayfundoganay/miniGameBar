import { useEffect, useState } from 'preact/hooks';
import type { PlayerId, VersusViewProps } from '../../core/types';
import { colorOf } from '../../ui/colors';
import { MAX_FAKE, PTS, active, type Mine, type UydurmacaAction, type UydurmacaState } from './logic';
import './style.css';

export function UydurmacaView({ state, me, players, send, live, now, secret }: VersusViewProps<UydurmacaState, UydurmacaAction>) {
  const [, setT] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setT((x) => x + 1), 250);
    return () => clearInterval(t);
  }, []);
  const mine = (secret ?? null) as Mine | null;
  const roundKey = `${state.round}:${state.epoch}`;
  const [draft, setDraft] = useState({ key: '', text: '' });
  const text = draft.key === roundKey ? draft.text : '';
  const [picked, setPicked] = useState<{ key: string; i: number } | null>(null);

  const name = (id: PlayerId) => (id === me ? 'Sen' : (players.find((p) => p.id === id)?.name ?? '?'));
  const color = (id: PlayerId) => colorOf(players.find((p) => p.id === id)?.color);
  const playing = state.order.includes(me) && !state.gone.includes(me);
  const remaining = state.phaseEnd ? Math.max(0, Math.ceil((state.phaseEnd - now()) / 1000)) : null;
  const alive = active(state);
  const iWrote = state.written.includes(me);
  const myVote = mine?.vote ?? (picked?.key === roundKey ? picked.i : null);
  const iVoted = state.voted.includes(me);

  const submit = (e: Event) => {
    e.preventDefault();
    if (!text.trim() || !live || !playing) return;
    send({ t: 'write', text: text.trim() });
  };

  let status: string;
  if (state.phase === 'write')
    status = !playing ? 'Oyuncular sahte anlam yazıyor…' : iWrote ? `Yazdın (değiştirebilirsin) · ${state.written.length}/${alive.length} hazır` : 'Bu kelimeye inandırıcı bir anlam uydur';
  else if (state.phase === 'vote')
    status = !playing ? 'Oylama sürüyor' : iVoted ? `Oyun verildi · ${state.voted.length}/${alive.length}` : 'Sence gerçek anlam hangisi?';
  else if (state.phase === 'reveal') status = 'Kim kimi kandırdı?';
  else status = 'Oyun bitti!';

  const ranked = state.order.slice().sort((a, b) => state.scores[b] - state.scores[a]);

  return (
    <div class="ud">
      <div class="ud-top">
        <div class={`ud-timer ${remaining !== null && remaining <= 10 && state.phase !== 'reveal' ? 'low' : ''}`}>
          {state.phase === 'over' ? '🏁' : (remaining ?? '…')}
        </div>
        <div class="ud-word-box">
          <small class="muted">
            Kelime {Math.min(state.round + 1, state.rounds)}/{state.rounds}
          </small>
          <h2 class="ud-word">{state.phase === 'over' ? 'Sözlük kapandı' : state.word}</h2>
        </div>
      </div>

      <p class={`status ${playing && ((state.phase === 'write' && !iWrote) || (state.phase === 'vote' && !iVoted)) ? 'mine' : ''}`} aria-live="polite">
        {status}
      </p>

      <div class="ud-main">
        <div class="ud-play">
          {state.phase === 'write' && playing && (
            <form class="ud-write" onSubmit={submit}>
              <textarea
                value={text}
                maxLength={MAX_FAKE}
                rows={3}
                disabled={!live}
                placeholder={`"${state.word}" ne demek? Sözlükte yazıyormuş gibi yaz…`}
                onInput={(e) => setDraft({ key: roundKey, text: (e.target as HTMLTextAreaElement).value })}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) submit(e);
                }}
                aria-label="Sahte anlam"
              />
              <div class="ud-write-row">
                <small class="muted">
                  {text.length}/{MAX_FAKE}
                </small>
                <button class="btn primary" type="submit" disabled={!live || !text.trim() || text.trim() === mine?.fake}>
                  {iWrote ? 'Güncelle' : 'Gönder'}
                </button>
              </div>
              {mine?.fake && (
                <p class="hint">
                  Senin uydurman: <i>{mine.fake}</i>
                </p>
              )}
            </form>
          )}

          {(state.phase === 'vote' || state.phase === 'reveal') && (
            <ol class="ud-options">
              {state.choices.map((c, i) => {
                const rev = state.revealed?.[i];
                const own = mine?.own === i;
                const canPick = state.phase === 'vote' && live && playing && !iVoted && !own;
                return (
                  <li key={i} class={`${rev?.real ? 'real' : ''} ${myVote === i ? 'picked' : ''} ${own ? 'own' : ''}`}>
                    <button
                      type="button"
                      class="ud-option"
                      disabled={!canPick}
                      onClick={() => {
                        setPicked({ key: roundKey, i });
                        send({ t: 'vote', i });
                      }}
                    >
                      <span class="ud-letter">{String.fromCharCode(65 + i)}</span>
                      <span class="ud-text">{c}</span>
                      {own && state.phase === 'vote' && <em class="muted">(senin)</em>}
                      {myVote === i && <span class="ud-check">✔</span>}
                    </button>
                    {rev && (
                      <div class="ud-meta">
                        {rev.real ? (
                          <b class="ud-truth">✅ Gerçek anlam</b>
                        ) : (
                          <span>
                            Uyduran:{' '}
                            {rev.by.map((id) => (
                              <b key={id} style={{ color: color(id) }}>
                                {name(id)}{' '}
                              </b>
                            ))}
                          </span>
                        )}
                        {rev.real && rev.by.length > 0 && <span class="muted"> (doğrusunu yazan: {rev.by.map(name).join(', ')})</span>}
                        {rev.votes.length > 0 && (
                          <span class="ud-voters">
                            ← {rev.votes.map((v) => (
                              <span key={v} class="ud-chip" style={{ borderColor: color(v) }}>
                                {name(v)}
                              </span>
                            ))}
                          </span>
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
            </ol>
          )}

          {state.phase === 'reveal' && (
            <p class="hint">
              Gerçeği bulan +{PTS.truth}, kandırdığın her oyuncu için +{PTS.fooled}.
            </p>
          )}
        </div>

        <ol class="ud-scores">
          {ranked.map((id, i) => {
            const p = players.find((x) => x.id === id);
            const busy = state.phase === 'write' ? state.written.includes(id) : state.phase === 'vote' ? state.voted.includes(id) : false;
            return (
              <li key={id} class={`${id === me ? 'me' : ''} ${state.gone.includes(id) || (p && !p.connected) ? 'away' : ''}`}>
                <span class="muted">{i + 1}.</span>
                <span class="dot" style={{ background: color(id) }} />
                <span class="pname">
                  {p?.name ?? '?'}
                  {id === me && <em> (sen)</em>}
                </span>
                {busy && <span title="Hazır">✓</span>}
                {state.phase === 'reveal' && state.gains[id] ? <span class="ud-gain">+{state.gains[id]}</span> : null}
                <b>{state.scores[id]}</b>
              </li>
            );
          })}
        </ol>
      </div>
    </div>
  );
}
