import { useEffect, useState } from 'preact/hooks';
import type { PlayerId, VersusViewProps } from '../../core/types';
import { Cube, Head, Scores, pc, useBeat, usePeople } from '../parti/kit';
import { ASK_LEN, TURNS, active, type Answer, type KimimAction, type KimimState } from './logic';
import './style.css';

const LABEL: Record<Answer, string> = { evet: '👍 Evet', kismen: '🤏 Kısmen', hayir: '👎 Hayır' };

export function BenKimimView({ state, me, players, send, live, now, secret }: VersusViewProps<KimimState, KimimAction>) {
  useBeat();
  const people = usePeople(players, me);
  const names = (secret as Record<PlayerId, string> | null) ?? {};
  const [text, setText] = useState('');
  const [guess, setGuess] = useState('');
  const [quit, setQuit] = useState(false);
  const s = state.step;
  useEffect(() => {
    setText('');
    setGuess('');
    setQuit(false);
  }, [s]);
  const ids = active(state);
  const playing = live && ids.includes(me);
  const myTurn = playing && state.turn === me && !(state.phase === 'said');
  const mine = state.answers[me];
  const said = state.said;
  const who = people.real(state.turn);
  // Own answers first; while somebody else thinks, also what they know already.
  const logs = (state.phase === 'over' ? [] : [...new Set([me, state.turn])]).filter((p) => state.asked[p]?.length);

  const nameOf = (p: PlayerId) => state.solved[p] ?? names[p];

  return (
    <div class="prt bn">
      <Head
        title={state.phase === 'over' ? '🤔 Herkesin kimliği açıldı' : state.turn === me ? 'Sıra sende: sen kimsin?' : `Sıra ${who} oyuncusunda`}
        note={state.phase === 'over' ? undefined : `${state.turns[state.turn]}/${TURNS}. tur${state.phase === 'answer' ? ` · ${Object.keys(state.answers).length}/${ids.length - 1} cevap` : ''}`}
        end={state.phaseEnd}
        now={now()}
        hurry={state.phase !== 'said'}
      />

      <div class="bn-heads">
        {state.players.map((p) => (
          <div key={p} class={`bn-head ${state.turn === p && state.phase !== 'over' ? 'on' : ''} ${p in state.solved ? 'done' : ''} ${state.gone.includes(p) ? 'out' : ''}`} style={pc(people.color(p))}>
            <span class="bn-note">{nameOf(p) ?? (p === me ? '???' : '…')}</span>
            <Cube id={p} people={people} />
            <small>
              {people.name(p)}
              {state.asleep.includes(p) && ' 😴'}
              {p in state.solved && (state.scores[p] ? ' ✔' : ' 🏳️')}
            </small>
          </div>
        ))}
      </div>

      {state.phase === 'answer' && (
        <div class="prt-panel center">
          <p class="prt-big">{state.question ? `“${state.question}”` : `🎙️ ${who} sesli sordu`}</p>
          {playing && state.turn !== me && (
            <div class="prt-row">
              {(['evet', 'kismen', 'hayir'] as const).map((a) => (
                <button key={a} type="button" class={`btn bn-a ${a} ${mine === a ? 'on' : ''}`} aria-pressed={mine === a} onClick={() => send({ t: 'answer', a, s })}>
                  {LABEL[a]}
                </button>
              ))}
            </div>
          )}
          {playing && state.turn !== me && names[state.turn] && (
            <p class="muted">
              {who} = <b>{names[state.turn]}</b>
            </p>
          )}
          {state.turn === me && <p class="status">Arkadaşların cevaplıyor…</p>}
        </div>
      )}

      {state.phase === 'said' && said && (
        <div class={`prt-panel center bn-said ${said.kind === 'found' ? 'good' : said.r ?? ''}`} key={s}>
          {said.kind === 'answer' && (
            <>
              <p class="muted">{said.text ? `“${said.text}”` : '🎙️ Sesli soru'}</p>
              <p class="prt-big">{LABEL[said.r!]}</p>
            </>
          )}
          {said.kind === 'silent' && <p class="prt-big">Kimse cevap vermedi, sıra geçiyor.</p>}
          {said.kind === 'wrong' && <p class="prt-big">❌ {people.name(state.turn)}: “{said.text}” değil!</p>}
          {said.kind === 'found' && (
            <p class="prt-big">
              🎉 {people.real(state.turn)} buldu: {said.text}! +{state.scores[state.turn]}
            </p>
          )}
          {said.kind === 'giveup' && (
            <p class="prt-big">
              🏳️ {people.real(state.turn)} pes etti: {said.text}
            </p>
          )}
        </div>
      )}

      {myTurn && state.phase === 'ask' && (
        <div class="prt-panel">
          <form
            class="prt-form"
            onSubmit={(e) => {
              e.preventDefault();
              if (text.trim()) send({ t: 'ask', text, s });
            }}
          >
            <input value={text} maxLength={ASK_LEN} placeholder="Canlı mıyım?" aria-label="Evet-hayır sorun" autocomplete="off" onInput={(e) => setText(e.currentTarget.value)} />
            <button type="submit" class="btn primary" disabled={!text.trim()}>
              Sor
            </button>
          </form>
          <form
            class="prt-form"
            onSubmit={(e) => {
              e.preventDefault();
              if (guess.trim()) send({ t: 'guess', text: guess, s });
            }}
          >
            <input value={guess} maxLength={40} placeholder="Buldum! Ben…" aria-label="Tahminin" autocomplete="off" onInput={(e) => setGuess(e.currentTarget.value)} />
            <button type="submit" class="btn" disabled={!guess.trim()}>
              Tahmin et
            </button>
          </form>
          <div class="prt-row">
            <button type="button" class="btn small" onClick={() => send({ t: 'ask', text: '', s })}>
              🎙️ Sesli sordum
            </button>
            <button type="button" class={`btn small ${quit ? 'danger' : ''}`} onClick={() => (quit ? send({ t: 'giveup', s }) : setQuit(true))}>
              🏳️ {quit ? 'Gerçekten pes et' : 'Pes et'}
            </button>
          </div>
        </div>
      )}
      {state.phase === 'ask' && !myTurn && <p class="status">{who} sorusunu düşünüyor…</p>}

      {logs.map((p) => (
        <div key={p} class="bn-log">
          <b>{p === me ? 'Kendin hakkında bildiklerin' : `${people.real(p)} şunları öğrendi`}</b>
          <ul>
            {state.asked[p].map((h, i) => (
              <li key={i} class={h.r ?? ''}>
                <span>{h.guess ? `Tahmin: ${h.q}` : h.q || '🎙️ Sesli soru'}</span>
                <b>{h.guess ? '❌' : h.r && LABEL[h.r]}</b>
              </li>
            ))}
          </ul>
        </div>
      ))}
      <Scores ids={state.players} scores={state.scores} gone={state.gone} people={people} me={me} />
    </div>
  );
}
