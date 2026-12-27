import { useEffect, useRef, useState } from 'preact/hooks';
import { secondsLeft } from '../../core/ranking';
import type { PlayerId, VersusViewProps } from '../../core/types';
import { colorOf } from '../../ui/colors';
import { CASE_POINTS, MAX_TEXT, active, jurors, type MahkemeAction, type MahkemeState } from './logic';
import './style.css';

const SIDE_LABEL = { savunma: '🛡️ Savunma', iddia: '⚔️ İddia', juri: '🙋 Jüri', info: '' } as const;

export function MahkemeView({ state, me, players, send, live, now }: VersusViewProps<MahkemeState, MahkemeAction>) {
  const [, setT] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setT((x) => x + 1), 250);
    return () => clearInterval(t);
  }, []);
  const [text, setText] = useState('');
  const [myVote, setMyVote] = useState<{ turn: number; v: string } | null>(null);
  const box = useRef<HTMLOListElement>(null);
  const lastN = state.log[state.log.length - 1]?.n ?? 0;
  useEffect(() => {
    if (box.current) box.current.scrollTop = box.current.scrollHeight;
  }, [lastN]);

  const name = (id: PlayerId | null) => (id === me ? 'Sen' : (players.find((p) => p.id === id)?.name ?? '?'));
  const color = (id: PlayerId | null) => colorOf(players.find((p) => p.id === id)?.color);
  const left = secondsLeft(state.phaseEnd, now());
  const playing = active(state).includes(me);
  const role = me === state.defendant ? 'sanık' : me === state.prosecutor ? 'savcı' : playing ? 'jüri' : 'izleyici';
  const isJuror = jurors(state).includes(me);
  const canSay = live && playing && state.phase === 'trial';
  const voted = myVote?.turn === state.turn && state.voted.includes(me) ? myVote.v : null;

  const say = (e: Event) => {
    e.preventDefault();
    if (!canSay || !text.trim()) return;
    send({ t: 'say', text });
    setText('');
  };
  const vote = (v: 'suclu' | 'sucsuz') => {
    send({ t: 'vote', v });
    setMyVote({ turn: state.turn, v });
  };

  let status: string;
  if (state.phase === 'over') status = '🏁 Mahkeme dağıldı';
  else if (state.phase === 'trial')
    status = role === 'sanık' ? 'Sen sanıksın: kendini savun!' : role === 'savcı' ? 'Sen savcısın: suçu kanıtla!' : 'Dinle, soru sor, sonra oyla.';
  else if (state.phase === 'vote') status = isJuror ? (voted ? 'Oyun verildi, diğer jüriler bekleniyor…' : 'Kararını ver!') : 'Jüri oyluyor…';
  else status = 'Karar açıklandı';

  return (
    <div class="mh">
      <div class="kb-top">
        <div class={`kb-timer ${left !== null && left <= 10 && state.phase !== 'over' ? 'low' : ''}`}>{state.phase === 'over' ? '🏁' : (left ?? '…')}</div>
        <div class="kb-mid">
          <p class="kb-status">{status}</p>
          <small class="muted">
            Dava {Math.min(state.turn + 1, state.rounds)}/{state.rounds} · Rolün: <b>{role}</b>
          </small>
        </div>
      </div>

      {state.phase !== 'over' && (
        <section class="mh-case">
          <div class="mh-people">
            <span class="mh-role def" style={{ '--c': color(state.defendant) } as any}>
              🧑‍⚖️ Sanık: <b>{name(state.defendant)}</b>
            </span>
            <span class="mh-role pro" style={{ '--c': color(state.prosecutor) } as any}>
              ⚖️ Savcı: <b>{name(state.prosecutor)}</b>
            </span>
          </div>
          <h3 class="mh-charge">“{state.charge}”</h3>
          <p class="mh-evidence">
            🔎 Deliller: {state.evidence.map((e) => <b key={e}>{e}</b>)}
          </p>
        </section>
      )}

      {state.phase === 'vote' && isJuror && (
        <div class="mh-vote">
          <button type="button" class={`btn big ${voted === 'suclu' ? 'primary' : ''}`} disabled={!live} onClick={() => vote('suclu')}>
            🔨 Suçlu
          </button>
          <button type="button" class={`btn big ${voted === 'sucsuz' ? 'primary' : ''}`} disabled={!live} onClick={() => vote('sucsuz')}>
            🕊️ Suçsuz
          </button>
          <span class="hint">
            {state.voted.length}/{jurors(state).length} jüri oy verdi
          </span>
        </div>
      )}

      {state.phase === 'verdict' && state.verdict && (
        <section class={`mh-verdict ${state.verdict.outcome}`}>
          <h2>{state.verdict.outcome === 'suclu' ? '🔨 SUÇLU!' : state.verdict.outcome === 'sucsuz' ? '🕊️ SUÇSUZ!' : '🤷 Jüri bölündü'}</h2>
          <p>
            {state.verdict.guilty} suçlu · {state.verdict.innocent} suçsuz
          </p>
          <ul>
            {Object.keys(state.verdict.votes).map((p) => (
              <li key={p}>
                <span class="dot" style={{ background: color(p) }} /> {name(p)}: {state.verdict!.votes[p] === 'suclu' ? '🔨' : '🕊️'}
              </li>
            ))}
          </ul>
        </section>
      )}

      <div class="kb-main">
        <div class="kb-chat mh-log">
          <ol ref={box} aria-live="polite">
            {state.log.map((l) => (
              <li key={l.n} class={l.side}>
                {l.side === 'info' ? (
                  <>
                    {l.by && <b>{name(l.by)} </b>}
                    {l.text}
                  </>
                ) : (
                  <>
                    <small>{SIDE_LABEL[l.side]}</small> <b style={{ color: color(l.by) }}>{name(l.by)}:</b> {l.text}
                  </>
                )}
              </li>
            ))}
          </ol>
          <form onSubmit={say}>
            <input
              value={text}
              maxLength={MAX_TEXT}
              disabled={!canSay}
              placeholder={canSay ? (role === 'sanık' ? 'Savunmanı yaz…' : role === 'savcı' ? 'İddianı yaz…' : 'Soru sor ya da yorum yap…') : 'Şu an yazılamaz'}
              onInput={(e) => setText((e.target as HTMLInputElement).value)}
              autocomplete="off"
            />
            <button class="btn small primary" type="submit" disabled={!canSay || !text.trim()}>
              Gönder
            </button>
          </form>
        </div>
        <section class="og-board">
          <h4>Puanlar</h4>
          <ol>
            {state.order
              .slice()
              .sort((a, b) => state.scores[b] - state.scores[a])
              .map((id) => (
                <li key={id} class={state.gone.includes(id) ? 'away' : ''}>
                  <span class="dot" style={{ background: color(id) }} />
                  <span class="pname">
                    {id === state.defendant ? '🧑‍⚖️ ' : id === state.prosecutor ? '⚖️ ' : ''}
                    {name(id)}
                  </span>
                  {state.phase === 'vote' && jurors(state).includes(id) && (state.voted.includes(id) ? '✅' : '…')}
                  {state.phase === 'verdict' && state.verdict?.points[id] ? <span class="gain">+{state.verdict.points[id]}</span> : null}
                  <b>{state.scores[id]}</b>
                </li>
              ))}
          </ol>
          <p class="hint">Her dava {CASE_POINTS} puan: sanık "suçsuz", savcı "suçlu" oylarının payını alır. Çoğunlukla aynı oyu veren jüri +1.</p>
        </section>
      </div>
    </div>
  );
}
