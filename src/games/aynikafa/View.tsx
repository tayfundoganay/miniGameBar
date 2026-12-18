import { useEffect, useState } from 'preact/hooks';
import { TEAMS, teamOf } from '../../core/teams';
import type { PlayerId, VersusViewProps } from '../../core/types';
import { colorOf } from '../../ui/colors';
import { TeamScore } from '../../ui/TeamBits';
import { MAX_LEN, active, type AyniAction, type AyniState } from './logic';
import './style.css';

export function AyniView({ state, me, players, send, live, now }: VersusViewProps<AyniState, AyniAction>) {
  const [, setT] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setT((x) => x + 1), 250);
    return () => clearInterval(t);
  }, []);
  const [text, setText] = useState('');
  const [sent, setSent] = useState<{ round: number; text: string } | null>(null);
  const myTeam = teamOf(state.teams, me);
  const playing = live && active(state).includes(me);
  const can = playing && state.phase === 'write';
  const remaining = state.phaseEnd ? Math.max(0, Math.ceil((state.phaseEnd - now()) / 1000)) : null;
  const mySent = sent && sent.round === state.round && state.written.includes(me) ? sent.text : null;
  const last = state.history[state.history.length - 1];
  const name = (id: PlayerId) => (id === me ? 'Sen' : (players.find((p) => p.id === id)?.name ?? '?'));
  const color = (id: PlayerId) => colorOf(players.find((p) => p.id === id)?.color);

  useEffect(() => setText(''), [state.round]);

  const submit = (e: Event) => {
    e.preventDefault();
    const v = text.trim();
    if (!can || !v) return;
    send({ t: 'write', text: v });
    setSent({ round: state.round, text: v });
  };

  return (
    <div class="ayni">
      <div class="ak-top">
        <TeamScore teams={state.teams} score={state.score} me={me} />
        <span class="ak-round">
          Soru {Math.min(state.round, state.rounds)}/{state.rounds}
          {state.phase !== 'over' && <b class={remaining !== null && remaining <= 5 && state.phase === 'write' ? 'low' : ''}> ⏱ {remaining ?? '…'}</b>}
        </span>
      </div>

      {state.phase === 'write' && (
        <section class="ak-prompt" style={{ '--tc': TEAMS[Math.max(0, myTeam)].color } as any}>
          <small class="muted">Takım arkadaşların ne yazar?</small>
          <h3>{state.prompts[state.round - 1]}</h3>
          {playing ? (
            <form class="ak-form" onSubmit={submit}>
              <input
                value={text}
                maxLength={MAX_LEN}
                placeholder="Tek bir cevap yaz…"
                autoFocus
                onInput={(e) => setText((e.target as HTMLInputElement).value)}
                aria-label="Cevabın"
              />
              <button class="btn primary" type="submit" disabled={!text.trim() || mySent === text.trim()}>
                {mySent === null ? 'Gönder' : 'Değiştir'}
              </button>
            </form>
          ) : (
            <p class="hint">İzliyorsun.</p>
          )}
          {mySent !== null && <p class="hint">Cevabın: <b>{mySent}</b>. Herkes yazınca açılır.</p>}
          <div class="ak-status">
            {state.teams.map((t, i) => (
              <span key={i}>
                {TEAMS[i].icon}{' '}
                {t
                  .filter((p) => !state.gone.includes(p))
                  .map((p) => (
                    <span key={p} class={state.written.includes(p) ? 'done' : ''} title={state.written.includes(p) ? 'Yazdı' : 'Düşünüyor'}>
                      {name(p)} {state.written.includes(p) ? '✅' : '…'}
                    </span>
                  ))}
              </span>
            ))}
          </div>
        </section>
      )}

      {last && (
        <section class="ak-reveal">
          <h4>
            “{last.prompt}” <span class="muted">cevapları</span>
          </h4>
          <div class="ak-teams">
            {state.teams.map((t, i) => {
              const r = last.teams[i];
              return (
                <div key={i} class="ak-team" style={{ '--tc': TEAMS[i].color } as any}>
                  <h5>
                    {TEAMS[i].icon} {TEAMS[i].name}
                    <b class={r.points ? 'gain' : 'muted'}>{r.clash ? 'çakıştı, 0' : `+${r.points}`}</b>
                  </h5>
                  <ul>
                    {t.map((p) => (
                      <li key={p} class={r.group.includes(p) ? 'match' : ''}>
                        <span class="dot" style={{ background: color(p) }} /> {name(p)}: <b>{last.answers[p] ?? '—'}</b>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>
          {last.teams.some((r) => r.clash) && <p class="hint">Efsane: iki takım aynı cevabı yazdı, puanlar yandı!</p>}
        </section>
      )}
      <p class="hint ak-rule">
        Takımın hepsi aynı yazarsa +3, en az iki kişi aynı yazarsa +1.{state.level === 2 && ' Rakip takımla aynı cevap puanı yakar.'}
      </p>
    </div>
  );
}
