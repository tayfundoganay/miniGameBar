import { useEffect, useState } from 'preact/hooks';
import { secondsLeft } from '../../core/ranking';
import type { PlayerId, VersusViewProps } from '../../core/types';
import { colorOf } from '../../ui/colors';
import { active, type SecimAction, type SecimState } from './logic';
import './style.css';

export function SecimView({ state, me, players, send, live, now }: VersusViewProps<SecimState, SecimAction>) {
  const [, setT] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setT((x) => x + 1), 250);
    return () => clearInterval(t);
  }, []);
  const [plan, setPlan] = useState<{ round: number; spend: number[] }>({ round: state.round, spend: state.cities.map(() => 0) });
  const [sentRound, setSentRound] = useState(0);
  const spend = plan.round === state.round ? plan.spend : state.cities.map(() => 0);
  const name = (id: PlayerId) => (id === me ? 'Sen' : (players.find((p) => p.id === id)?.name ?? '?'));
  const color = (id: PlayerId | null) => (id ? colorOf(players.find((p) => p.id === id)?.color) : 'transparent');
  const playing = active(state).includes(me);
  const can = live && playing && state.phase === 'pick';
  const left = secondsLeft(state.phaseEnd, now());
  const budget = state.budget[me] ?? 0;
  const used = spend.reduce((a, b) => a + b, 0);
  const last = state.history[state.history.length - 1];
  const showLast = state.phase !== 'pick' && last;
  const ranked = state.players.slice().sort((a, b) => state.scores[b] - state.scores[a]);
  const sent = sentRound === state.round && state.ready.includes(me);

  const change = (i: number, d: number) => {
    if (!can) return;
    const next = spend.slice();
    next[i] = Math.max(0, next[i] + d);
    if (next.reduce((a, b) => a + b, 0) > budget) return;
    setPlan({ round: state.round, spend: next });
  };
  const submit = () => {
    if (!can) return;
    send({ spend });
    setSentRound(state.round);
  };

  return (
    <div class="sc">
      <div class="sc-top">
        <div class="og-box">
          <small class="muted">Tur</small>
          <b>
            {Math.min(state.round, state.rounds)}/{state.rounds}
          </b>
        </div>
        {state.phase === 'pick' && playing ? (
          <div class="sc-budget">
            💰 Bütçe: <b>{budget - used}</b> / {budget}
            {state.level === 2 && <small class="muted"> (harcamadığın para sonraki tura kalır)</small>}
          </div>
        ) : (
          <div class="sc-budget">{state.phase === 'over' ? '🏁 Sandıklar kapandı' : showLast ? `${last.round}. tur sonuçları` : 'Adaylar bütçe dağıtıyor…'}</div>
        )}
        <div class={`kv-timer ${left !== null && left <= 5 && state.phase === 'pick' ? 'low' : ''}`}>{state.phase === 'over' ? '🏁' : (left ?? '…')}</div>
      </div>

      <div class="sc-map">
        {state.cities.map((c, i) => {
          const h = state.holder[i];
          const win = showLast ? last.winners[i] : null;
          return (
            <div key={c.name} class={`sc-city ${win ? 'won' : ''}`} style={{ '--own': color(showLast ? win : h) } as any}>
              <div class="sc-head">
                <b>{c.name}</b>
                <span class="sc-votes">🗳️ {c.votes}</span>
              </div>
              {h && !showLast && <small class="muted">Elinde: {name(h)} (eşitlikte kazanır)</small>}
              {showLast ? (
                <div class="sc-bars">
                  {Object.keys(last.spend)
                    .filter((p) => last.spend[p][i] > 0)
                    .sort((a, b) => last.spend[b][i] - last.spend[a][i])
                    .map((p) => (
                      <span key={p} class={last.winners[i] === p ? 'top' : ''}>
                        <i class="dot" style={{ background: color(p) }} /> {name(p)} {last.spend[p][i]}
                      </span>
                    ))}
                  {!win && <small class="muted">Kimse alamadı</small>}
                </div>
              ) : (
                state.phase === 'pick' &&
                playing && (
                  <div class="sc-ctrl">
                    <button type="button" class="btn small ghost" disabled={!can || spend[i] === 0} onClick={() => change(i, -1)}>
                      −
                    </button>
                    <b>{spend[i]}</b>
                    <button type="button" class="btn small ghost" disabled={!can || used >= budget} onClick={() => change(i, 1)}>
                      +
                    </button>
                  </div>
                )
              )}
            </div>
          );
        })}
      </div>

      {state.phase === 'pick' && playing && (
        <div class="sc-send">
          <button type="button" class="btn primary" disabled={!can} onClick={submit}>
            {sent ? 'Planı güncelle' : 'Kampanyayı gönder'}
          </button>
          <span class="hint">{sent ? 'Gönderildi. Süre bitene kadar değiştirebilirsin.' : 'Her şehri en çok harcayan alır. Planın gizli kalır.'}</span>
        </div>
      )}

      <section class="og-board">
        <h4>{state.phase === 'over' ? '🏁 Son durum' : 'Oy toplamı'}</h4>
        <ol>
          {ranked.map((id) => (
            <li key={id} class={state.gone.includes(id) ? 'away' : ''}>
              <span class="dot" style={{ background: color(id) }} />
              <span class="pname">{name(id)}</span>
              {state.phase === 'pick' && (state.ready.includes(id) ? <span title="Hazır">✅</span> : <span class="muted">…</span>)}
              {showLast && last.points[id] > 0 && <span class="gain">+{last.points[id]}</span>}
              <b>{state.scores[id]}</b>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
