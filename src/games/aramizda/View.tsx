import { useEffect, useState } from 'preact/hooks';
import { secondsLeft } from '../../core/ranking';
import type { PlayerId, VersusViewProps } from '../../core/types';
import { colorOf } from '../../ui/colors';
import { active, type AramizdaAction, type AramizdaState } from './logic';
import './style.css';

export function AramizdaView({ state, me, players, send, live, now, secret }: VersusViewProps<AramizdaState, AramizdaAction>) {
  const [, setT] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setT((x) => x + 1), 250);
    return () => clearInterval(t);
  }, []);
  const [bet, setBet] = useState(false);
  const [pick, setPick] = useState<PlayerId | null>(null);
  // Fresh choice every round; a reload brings back what the host has.
  const saved = secret as { p: PlayerId; bet: boolean } | null;
  useEffect(() => {
    setBet(false);
    setPick(null);
  }, [state.round]);
  useEffect(() => {
    if (saved && !pick) {
      setPick(saved.p);
      setBet(saved.bet);
    }
  }, [saved?.p]);

  const color = (id: PlayerId) => colorOf(players.find((p) => p.id === id)?.color);
  const real = (id: PlayerId) => players.find((p) => p.id === id)?.name ?? '?';
  const name = (id: PlayerId) => (id === me ? 'Sen' : real(id));
  const ids = active(state);
  const playing = live && ids.includes(me);
  const canVote = playing && state.phase === 'vote';
  const left = secondsLeft(state.phaseEnd, now());
  const last = state.history[state.history.length - 1];
  const vote = (p: PlayerId, b: boolean) => {
    setPick(p);
    setBet(b);
    send({ t: 'vote', r: state.round, p, bet: b });
  };

  return (
    <div class="kim">
      <div class="kim-head">
        <span>
          Soru {state.round + 1}/{state.questions.length}
        </span>
        {left !== null && <span class={state.phase === 'vote' && left <= 5 ? 'kim-low' : ''}>⏱ {left}</span>}
      </div>

      {state.phase !== 'over' && (
        <h2 class="kim-q" key={state.round}>
          <small>Aramızda kim…</small>
          {state.questions[state.round]}
        </h2>
      )}

      {state.phase === 'vote' && (
        <>
          <div class="kim-grid" role="group" aria-label="Birini seç">
            {ids.map((p) => (
              <button
                key={p}
                type="button"
                class={`kim-card ${pick === p ? 'on' : ''}`}
                style={{ '--pc': color(p) } as any}
                disabled={!canVote}
                aria-pressed={pick === p}
                onClick={() => vote(p, bet)}
              >
                <span class="kim-face">{real(p).slice(0, 1).toLocaleUpperCase('tr')}</span>
                <span class="kim-name">{name(p)}</span>
                <small>{state.voted.includes(p) ? '✔ seçti' : 'düşünüyor…'}</small>
              </button>
            ))}
          </div>
          {canVote && (
            <button type="button" class={`btn kim-bet ${bet ? 'on' : ''}`} aria-pressed={bet} onClick={() => (pick ? vote(pick, !bet) : setBet(!bet))}>
              🙋 Kesin beni seçecekler <small>tutarsa +3, tutmazsa −1</small>
            </button>
          )}
          <p class={`status ${canVote && !pick ? 'mine' : ''}`}>
            {!playing ? 'İzliyorsun' : pick ? 'Seçimin gizli. Oylar açılana kadar değiştirebilirsin.' : 'Gizlice birini seç!'}
          </p>
        </>
      )}

      {state.phase === 'reveal' && last && (
        <>
          <div class="kim-grid" key={`r${state.round}`}>
            {ids
              .slice()
              .sort((a, b) => Number(last.top.includes(b)) - Number(last.top.includes(a)))
              .map((p) => {
                const by = Object.keys(last.votes).filter((v) => last.votes[v] === p);
                return (
                  <div key={p} class={`kim-card shown ${last.top.includes(p) ? 'top' : ''}`} style={{ '--pc': color(p) } as any}>
                    <span class="kim-face">{last.top.includes(p) ? '👑' : real(p).slice(0, 1).toLocaleUpperCase('tr')}</span>
                    <span class="kim-name">
                      {name(p)} {last.bets.includes(p) && (last.top.includes(p) ? '🙋✅' : '🙋❌')}
                    </span>
                    <span class="kim-by">
                      {by.map((v, i) => (
                        <i key={v} style={{ '--pc': color(v), animationDelay: `${i * 0.18}s` } as any}>
                          {name(v)}
                        </i>
                      ))}
                    </span>
                    <small>{by.length ? `${by.length} oy` : 'oy yok'}</small>
                  </div>
                );
              })}
          </div>
          <p class="status mine">
            {last.top.length ? `👑 ${last.top.map(name).join(' ve ')}!` : 'Kimsede anlaşamadınız!'}
            {playing && last.gained[me] !== undefined && ` Sana ${last.gained[me] > 0 ? '+' : ''}${last.gained[me]} puan.`}
          </p>
          {playing && (
            <button type="button" class="btn" disabled={state.skip.includes(me)} onClick={() => send({ t: 'next', r: state.round })}>
              {state.skip.includes(me) ? `Diğerleri bekleniyor (${state.skip.length}/${ids.length})` : 'Devam'}
            </button>
          )}
        </>
      )}

      {state.phase === 'over' && (
        <div class="kim-titles">
          <h3>👑 Bugünün unvanları</h3>
          <ul>
            {state.history
              .filter((h) => h.top.length)
              .map((h) => (
                <li key={h.question}>
                  <b>{h.top.map(real).join(' ve ')}</b> {h.question.replace(/\?$/, '')}
                </li>
              ))}
          </ul>
        </div>
      )}

      <div class="kim-scores">
        {state.players
          .slice()
          .sort((a, b) => state.scores[b] - state.scores[a])
          .map((p) => (
            <span key={p} class={`kim-score ${state.gone.includes(p) ? 'gone' : ''}`} style={{ '--pc': color(p) } as any}>
              {name(p)} <b>{state.scores[p]}</b>
            </span>
          ))}
      </div>
    </div>
  );
}
