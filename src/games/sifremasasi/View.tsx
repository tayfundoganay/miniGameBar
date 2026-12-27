import { useEffect, useState } from 'preact/hooks';
import { TEAMS, teamOf } from '../../core/teams';
import type { VersusViewProps } from '../../core/types';
import { Head, pc, useBeat, usePeople } from '../parti/kit';
import { BOMB, CLUE_LEN, LEVELS, NEUTRAL, STOP, clueProblem, faceDown, needed, type Kind, type MasaAction, type MasaState } from './logic';
import './style.css';

const CLS = ['red', 'blue', 'empty', 'bomb'];
const WHY = { hepsi: 'bütün kelimelerini buldu', bomba: 'kazandı, rakip bombaya bastı 💣', sure: 'önde bitirdi', ayrildi: 'kazandı, rakip takım dağıldı' };

export function SifreMasasiView({ state, me, players, send, live, now, secret }: VersusViewProps<MasaState, MasaAction>) {
  useBeat();
  const people = usePeople(players, me);
  const s = state.step;
  const [word, setWord] = useState('');
  const [n, setN] = useState(2);
  useEffect(() => {
    setWord('');
    setN(2);
  }, [state.turns, state.phase]);

  const team = teamOf(state.teams, me);
  const key = state.key ?? (secret as Kind[] | null);
  const turn = TEAMS[state.turn];
  const here = live && team >= 0 && !state.gone.includes(me);
  const captain = state.captains.includes(me);
  const telling = here && captain && team === state.turn && state.phase === 'clue';
  const guessing = here && !captain && team === state.turn && state.phase === 'guess';
  const clue = state.phase === 'guess' ? state.clues[state.clues.length - 1] : null;
  const problem = word.trim() ? clueProblem(word, faceDown(state)) : null;
  const at = (i: number) => Object.keys(state.points).filter((p) => state.points[p] === i);
  const stops = at(STOP);

  const status = () => {
    if (state.phase === 'over') return '';
    if (telling) return 'Kendi kelimelerinden birkaçını tek kelimeyle bağla.';
    if (state.phase === 'clue') return `${people.real(state.captains[state.turn])} ipucu düşünüyor…`;
    if (guessing) return needed(state) > 1 ? `Kelimeye dokun; ${needed(state)} kişi aynı kelimede buluşunca açılır.` : 'Dokunduğun kelime hemen açılır!';
    return `${turn.icon} ${turn.name} takım arıyor…`;
  };

  return (
    <div class="prt masa">
      <Head
        title={state.phase === 'over' ? (state.winner === null ? '🤝 Berabere!' : `${TEAMS[state.winner].icon} ${TEAMS[state.winner].name} takım ${state.why ? WHY[state.why] : 'kazandı'}`) : `Sıra ${turn.icon} ${turn.name} takımda`}
        note={state.phase === 'over' ? 'Bütün kelimeler açıldı' : captain ? 'Kaptansın: renkleri sadece kaptanlar görüyor' : undefined}
        end={state.phaseEnd}
        now={now()}
      />

      <div class="masa-teams">
        {[0, 1].map((t) => (
          <div key={t} class={`masa-team ${CLS[t]} ${state.turn === t && state.phase !== 'over' ? 'on' : ''}`}>
            <b>{state.left[t]}</b>
            <span>
              {state.teams[t].map((p) => (
                <i key={p} class={state.gone.includes(p) ? 'gone' : ''}>
                  {state.captains[t] === p ? '👑 ' : ''}
                  {people.name(p)}
                  {state.asleep.includes(p) && ' 😴'}
                </i>
              ))}
            </span>
          </div>
        ))}
      </div>

      {telling ? (
        <form
          class="prt-panel"
          onSubmit={(e) => {
            e.preventDefault();
            if (word.trim() && !problem) send({ t: 'clue', word, n, s });
          }}
        >
          <div class="prt-form">
            <input value={word} maxLength={CLUE_LEN} placeholder="Tek kelimelik ipucu" aria-label="İpucu" autocomplete="off" onInput={(e) => setWord(e.currentTarget.value)} />
            <button type="submit" class="btn primary" disabled={!word.trim() || !!problem}>
              Söyle
            </button>
          </div>
          <div class="prt-row" role="group" aria-label="Kaç kelime?">
            {[1, 2, 3, 4, 5].map((x) => (
              <button key={x} type="button" class={`btn small ${n === x ? 'primary' : ''}`} aria-pressed={n === x} onClick={() => setN(x)}>
                {x}
              </button>
            ))}
            <span class="muted">kelime</span>
          </div>
          {problem && <p class="error">{problem}</p>}
        </form>
      ) : (
        <div class={`masa-clue ${CLS[state.turn]}`}>
          {clue ? (
            <>
              <b>“{clue.word}”</b>
              <strong>{clue.n}</strong>
              <small>{state.tries} hak kaldı</small>
            </>
          ) : (
            <span>{state.phase === 'over' ? 'Oyun bitti' : 'İpucu bekleniyor…'}</span>
          )}
        </div>
      )}

      <div class={`masa-grid ${state.words.length === 20 ? 'small' : ''}`}>
        {state.words.map((w, i) => {
          const open = state.open[i];
          const known = open ?? key?.[i] ?? null;
          const who = at(i);
          return (
            <button key={w} type="button" class={`masa-word ${known !== null ? CLS[known] : ''} ${open !== null ? 'open' : known !== null ? 'peek' : ''} ${who.includes(me) ? 'on' : ''}`} disabled={!guessing || open !== null} onClick={() => send({ t: 'point', i, s })} lang="tr">
              {known === BOMB && <em>💣</em>}
              {w}
              {who.length > 0 && (
                <span class="masa-who">
                  {who.map((p) => (
                    <i key={p} style={pc(people.color(p))}>
                      {people.real(p).slice(0, 1).toLocaleUpperCase('tr')}
                    </i>
                  ))}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {guessing && clue && clue.hits.length > 0 && (
        <button type="button" class={`btn prt-ready ${stops.includes(me) ? 'primary' : ''}`} onClick={() => send({ t: 'point', i: STOP, s })}>
          ✋ Yeter, sıra geçsin {stops.length > 0 && `(${stops.length}/${needed(state)})`}
        </button>
      )}
      <p class={`status ${telling || guessing ? 'mine' : ''}`}>{status()}</p>

      {state.clues.length > 0 && (
        <ul class="masa-log" aria-label="Eski ipuçları">
          {state.clues.map((c, i) => (
            <li key={i} class={CLS[c.team]}>
              {c.word} {c.n} <span>{c.hits.map((h) => (state.open[h] === c.team ? '✔' : state.open[h] === NEUTRAL ? '·' : '✖')).join('')}</span>
            </li>
          ))}
        </ul>
      )}
      {LEVELS[state.level].bombs > 0 && state.phase !== 'over' && !captain && <p class="hint">💣 Masada {LEVELS[state.level].bombs} bomba saklı.</p>}
    </div>
  );
}
