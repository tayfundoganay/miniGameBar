import { useEffect, useState } from 'preact/hooks';
import type { VersusViewProps } from '../../core/types';
import { Cube, Head, Ready, Scores, pc, useBeat, usePeople } from '../parti/kit';
import { TEXT_LEN, active, type LafAction, type LafSecret, type LafState } from './logic';
import './style.css';

/** One prompt to answer. Sent with the button or Enter, and still editable afterwards. */
function Answer({ prompt, text, onSend, hurry }: { prompt: string; text: string; onSend: (t: string) => void; hurry: boolean }) {
  const [draft, setDraft] = useState(text);
  const clean = draft.trim();
  const saved = !!text && clean === text;
  // Time is nearly up: hand in what is there.
  useEffect(() => {
    if (hurry && clean && !saved) onSend(clean);
  }, [hurry]);
  return (
    <form
      class={`prt-panel lc-write ${saved ? 'ok' : ''}`}
      onSubmit={(e) => {
        e.preventDefault();
        if (clean && !saved) onSend(clean);
      }}
    >
      <p class="lc-prompt">{prompt}</p>
      <div class="prt-form">
        <input value={draft} maxLength={TEXT_LEN} placeholder="Komik cevabın…" aria-label={prompt} autocomplete="off" onInput={(e) => setDraft(e.currentTarget.value)} />
        <button type="submit" class="btn primary" disabled={!clean || saved}>
          {saved ? '✔' : 'Yolla'}
        </button>
      </div>
    </form>
  );
}

export function LafView({ state, me, players, send, live, now, secret }: VersusViewProps<LafState, LafAction>) {
  useBeat();
  const people = usePeople(players, me);
  const mine = secret as LafSecret | null;
  const ids = active(state);
  const playing = live && ids.includes(me);
  const { round: r, at: i, stage } = state;
  const author = mine?.author ?? -1;
  const left = state.phaseEnd ? state.phaseEnd - now() : Infinity;
  const open = state.phase === 'reveal' && stage?.votes;
  const canVote = playing && state.phase === 'vote' && author < 0;

  return (
    <div class="prt lc">
      <Head
        title={state.phase === 'over' ? '🎤 Gecenin en iyi lafları' : state.phase === 'write' ? `${r}/${state.rounds}. tur · Yaz` : `Düello ${i + 1}/${state.count}`}
        note={state.phase === 'write' ? `${state.done.length}/${ids.length} kişi bitirdi` : state.phase === 'vote' ? `${state.voted.length}/${state.need} oy verildi` : state.rounds > 1 && r === state.rounds && state.phase !== 'over' ? 'Son tur, puanlar 2 kat!' : undefined}
        end={state.phaseEnd}
        now={now()}
        hurry={state.phase !== 'reveal'}
      />

      {state.phase === 'write' && (
        <>
          {playing && mine?.mine.length ? (
            mine.mine.map((q) => <Answer key={`${r}-${q.i}-${q.prompt}`} prompt={q.prompt} text={q.text} hurry={left < 2500} onSend={(text) => send({ t: 'write', r, i: q.i, text })} />)
          ) : (
            <p class="status">{playing ? 'Soruların geliyor…' : 'Herkes komik cevaplar yazıyor…'}</p>
          )}
          {state.done.includes(me) && <p class="status">Hazırsın! Diğerleri yazarken cevabını değiştirebilirsin.</p>}
        </>
      )}

      {stage && state.phase !== 'write' && (
        <>
          <p class="prt-big lc-ask" key={stage.prompt}>
            {stage.prompt}
          </p>
          <div class="lc-duel">
            {([0, 1] as const).map((k) => {
              const fans = open ? Object.keys(stage.votes!).filter((p) => stage.votes![p] === k) : [];
              const won = open && stage.gained[k] > stage.gained[1 - k];
              const by = stage.by?.[k];
              return (
                <button key={k} type="button" class={`lc-card c${k} ${mine?.vote === k ? 'on' : ''} ${won ? 'won' : ''}`} disabled={!canVote} aria-pressed={mine?.vote === k} onClick={() => send({ t: 'vote', r, i, v: k })}>
                  <b>{stage.texts[k] || '(cevap gelmedi)'}</b>
                  {by && (
                    <span class="lc-by" style={pc(people.color(by))}>
                      <Cube id={by} people={people} />
                      {people.name(by)}
                      <strong>+{stage.gained[k]}</strong>
                    </span>
                  )}
                  {open && (
                    <span class="lc-fans">
                      {fans.map((p) => (
                        <i key={p} style={pc(people.color(p))}>
                          {people.name(p)}
                        </i>
                      ))}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
          {state.phase === 'vote' && <p class={`status ${canVote && mine?.vote == null ? 'mine' : ''}`}>{canVote ? (mine?.vote == null ? 'Hangisi daha komik? Dokun!' : 'Oyun gizli, değiştirebilirsin.') : playing ? 'Bu düelloda sen varsın, belli etme! 😏' : 'Oylar veriliyor…'}</p>}
          {state.phase === 'reveal' && <Ready done={state.ready} all={ids} me={live ? me : ''} onReady={() => send({ t: 'ready', r, i })} />}
        </>
      )}

      {state.phase === 'over' &&
        (state.hits.length ? (
          state.hits.map((h, k) => (
            <div key={h.prompt + h.by} class="prt-panel lc-hit">
              <small class="muted">
                {['🥇', '🥈', '🥉'][k]} {h.prompt}
              </small>
              <b>“{h.text}”</b>
              <small>
                {people.real(h.by)} · {h.votes}/{h.of} oy
              </small>
            </div>
          ))
        ) : (
          <p class="status">Bu gece kimse oy almadı.</p>
        ))}
      <Scores ids={state.players} scores={state.scores} gone={state.gone} people={people} me={me} mark={(p) => (state.phase === 'write' && state.done.includes(p) ? '✔' : state.asleep.includes(p) ? '😴' : null)} />
    </div>
  );
}
