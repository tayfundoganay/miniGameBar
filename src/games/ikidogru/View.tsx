import { useEffect, useState } from 'preact/hooks';
import type { VersusViewProps } from '../../core/types';
import { Cube, Head, Ready, Scores, pc, useBeat, usePeople } from '../parti/kit';
import { LEVELS, SURE, TEXT_LEN, active, voters, type IkiAction, type IkiSecret, type IkiState } from './logic';
import './style.css';

const IDEAS = [
  'Çocukken yaptığın bir yaramazlık',
  'Yediğin en garip şey',
  'Bir keresinde kaybolduğun yer',
  'Karşılaştığın ünlü biri',
  'Gizli bir yeteneğin',
  'Kırdığın bir kemik ya da eşya',
  'Hiç yapmadığın sıradan bir şey',
  'Kazandığın bir yarışma',
  'Korktuğun saçma bir şey',
  'Uyuyakaldığın en tuhaf yer',
  'Bir hayvanla yaşadığın olay',
  'Ailende kimsenin bilmediği huyun',
];

function Write({ onSend, sent, hurry }: { onSend: (truths: [string, string], lie: string) => void; sent: IkiSecret['entry']; hurry: boolean }) {
  const old = sent ? sent.texts.filter((_, i) => i !== sent.lie) : ['', ''];
  const [t1, setT1] = useState(old[0]);
  const [t2, setT2] = useState(old[1]);
  const [lie, setLie] = useState(sent ? sent.texts[sent.lie] : '');
  const [idea, setIdea] = useState(() => Math.floor(Math.random() * IDEAS.length));
  const full = !!(t1.trim() && t2.trim() && lie.trim());
  const same = full && !!sent && sent.texts[sent.lie] === lie.trim() && [t1, t2].every((t) => sent.texts.includes(t.trim()));
  useEffect(() => {
    if (hurry && full && !same) onSend([t1, t2], lie);
  }, [hurry]);
  const field = (label: string, value: string, set: (v: string) => void, cls = '') => (
    <label class={`ik-field ${cls}`}>
      <b>{label}</b>
      <input value={value} maxLength={TEXT_LEN} autocomplete="off" onInput={(e) => set(e.currentTarget.value)} />
    </label>
  );
  return (
    <form
      class="prt-panel"
      onSubmit={(e) => {
        e.preventDefault();
        if (full && !same) onSend([t1, t2], lie);
      }}
    >
      {field('✅ Doğru', t1, setT1)}
      {field('✅ Doğru', t2, setT2)}
      {field('🤥 Yalan', lie, setLie, 'lie')}
      <div class="ik-idea">
        <span class="muted">💡 {IDEAS[idea]}</span>
        <button type="button" class="btn small" onClick={() => setIdea((idea + 1) % IDEAS.length)}>
          Başka fikir
        </button>
      </div>
      <button type="submit" class="btn primary big" disabled={!full || same}>
        {same ? 'Gönderildi ✔ (değiştirebilirsin)' : sent ? 'Değiştir' : 'Hazırım'}
      </button>
    </form>
  );
}

export function IkiDogruView({ state, me, players, send, live, now, secret }: VersusViewProps<IkiState, IkiAction>) {
  useBeat();
  const people = usePeople(players, me);
  const mine = secret as IkiSecret | null;
  const [sure, setSure] = useState(false);
  useEffect(() => setSure(mine?.vote?.sure ?? false), [state.turn]);
  const ids = active(state);
  const playing = live && ids.includes(me);
  const onStage = state.phase === 'vote' ? state.todo[0] : undefined;
  const canVote = playing && state.phase === 'vote' && onStage !== me;
  const vote = mine?.vote ?? null;
  const last = state.phase === 'reveal' || state.phase === 'over' ? state.last : null;
  const left = state.phaseEnd ? state.phaseEnd - now() : Infinity;
  const who = onStage ?? last?.p;
  const pick = (v: number, s: boolean) => send({ t: 'vote', v, sure: s, n: state.turn });

  return (
    <div class="prt ik">
      <Head
        title={state.phase === 'write' ? 'İki doğru, bir yalan yaz' : state.phase === 'over' ? '🤥 Perde kapandı' : `Sahnede: ${people.name(who!)}`}
        note={state.phase === 'write' ? `${state.written.length}/${state.todo.length} kişi hazır` : state.phase === 'vote' ? `${state.voted.length}/${voters(state).length} oy verildi` : state.todo.length ? `Sırada ${state.todo.length} kişi var` : undefined}
        end={state.phaseEnd}
        now={now()}
        hurry={state.phase !== 'reveal'}
      />

      {state.phase === 'write' &&
        (playing && state.todo.includes(me) ? (
          <Write key={state.round} sent={mine?.entry ?? null} hurry={left < 2500} onSend={(truths, lie) => send({ t: 'write', truths, lie })} />
        ) : (
          <p class="status">Diğerleri yazıyor…</p>
        ))}

      {who && state.phase !== 'write' && (
        <>
          <div class="ik-stage" style={pc(people.color(who))}>
            <Cube id={who} people={people} />
            <b>{state.phase === 'vote' ? (who === me ? 'Yüzünden belli etme! 😐' : 'Hangisi yalan?') : `${people.real(who)} için yalan buydu:`}</b>
          </div>
          <div class="ik-list" key={`${state.turn}`}>
            {(last ? last.texts : state.texts).map((text, i) => {
              const fans = last ? Object.keys(last.votes).filter((p) => last.votes[p].v === i) : [];
              const cls = last ? (last.lie === i ? 'lie' : 'true') : vote?.v === i ? 'on' : '';
              return (
                <button key={i} type="button" class={`ik-card ${cls}`} disabled={!canVote} aria-pressed={vote?.v === i} onClick={() => pick(i, sure)}>
                  <span class="ik-n">{last ? (last.lie === i ? '🤥' : '✅') : i + 1}</span>
                  <span>
                    <b>{text}</b>
                    {fans.length > 0 && (
                      <span class="ik-fans">
                        {fans.map((p) => (
                          <i key={p} style={pc(people.color(p))}>
                            {people.name(p)}
                            {last!.votes[p].sure ? ' 💪' : ''}
                          </i>
                        ))}
                      </span>
                    )}
                  </span>
                </button>
              );
            })}
          </div>
          {canVote && LEVELS[state.level].sure && (
            <button
              type="button"
              class={`btn prt-ready ik-sure ${sure ? 'on' : ''}`}
              aria-pressed={sure}
              onClick={() => {
                setSure(!sure);
                if (vote) pick(vote.v, !sure);
              }}
            >
              💪 Eminim <small>bilirsem +{SURE}, yanılırsam −{SURE}</small>
            </button>
          )}
          {state.phase === 'vote' && <p class={`status ${canVote && !vote ? 'mine' : ''}`}>{canVote ? (vote ? 'Seçimin gizli, değiştirebilirsin.' : 'Yalan olduğunu düşündüğün cümleye dokun.') : playing ? 'Arkadaşların düşünüyor…' : 'İzliyorsun.'}</p>}
          {last && ids.includes(me) && last.gained[me] !== undefined && (
            <p class="status mine">
              {last.p === me ? `${Object.values(last.votes).filter((v) => v.v !== last.lie).length} kişiyi kandırdın` : last.votes[me].v === last.lie ? 'Yalanı yakaladın' : 'Yalanı yuttun'}: {last.gained[me] > 0 ? '+' : ''}
              {last.gained[me]} puan
            </p>
          )}
          {state.phase === 'reveal' && <Ready done={state.ready} all={ids} me={live ? me : ''} onReady={() => send({ t: 'ready', n: state.turn })} />}
        </>
      )}
      <Scores ids={state.players} scores={state.scores} gone={state.gone} people={people} me={me} mark={(p) => ((state.phase === 'write' && state.written.includes(p)) || (state.phase === 'vote' && state.voted.includes(p)) ? '✔' : state.asleep.includes(p) ? '😴' : null)} />
    </div>
  );
}
