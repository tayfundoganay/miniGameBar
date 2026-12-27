import { useEffect, useState } from 'preact/hooks';
import { TEAMS, teamOf } from '../../core/teams';
import type { PlayerId, VersusViewProps } from '../../core/types';
import { TeamRoster, TeamScore } from '../../ui/TeamBits';
import { ROPE_END, question, type HalatAction, type HalatState } from './logic';
import { press } from '../arena/kit';
import './style.css';

export function HalatView({ state, me, players, send, live, now }: VersusViewProps<HalatState, HalatAction>) {
  const [, setT] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setT((x) => x + 1), 150);
    return () => clearInterval(t);
  }, []);
  const [sentFor, setSentFor] = useState(-1);
  const t = now();
  const myTeam = teamOf(state.teams, me);
  const playing = live && myTeam >= 0 && !state.gone.includes(me) && !state.done;
  const qi = state.qi[me] ?? 0;
  const q = myTeam >= 0 ? question(state.seed, me, qi, state.level) : null;
  const locked = t < (state.lockUntil[me] ?? 0);
  const countdown = state.startAt > t ? Math.ceil((state.startAt - t) / 1000) : 0;
  const remaining = state.endAt ? Math.max(0, Math.ceil((state.endAt - t) / 1000)) : null;
  const can = playing && !countdown && !locked && sentFor !== qi;
  const name = (id: PlayerId) => (id === me ? 'Sen' : (players.find((p) => p.id === id)?.name ?? '?'));
  // Knot: 50% is the middle; positive rope pulls it left toward red.
  const knot = 50 - (state.rope / ROPE_END) * 45;
  const lastWrong = state.log.filter((l) => l.by === me && !l.ok).pop();

  const answer = (c: number) => {
    if (!can) return;
    setSentFor(qi);
    send({ t: 'ans', i: qi, c });
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const n = Number(e.key);
      if (q && n >= 1 && n <= 4) answer(q.choices[n - 1]);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  return (
    <div class="halat">
      <div class="hl-top">
        <TeamScore teams={state.teams} score={state.pulls.map((n) => Math.round(n))} me={me} label="çekiş" />
        <span class={`hl-timer ${remaining !== null && remaining <= 10 ? 'low' : ''}`}>⏱ {state.done ? '🏁' : (remaining ?? '…')}</span>
      </div>

      <div class="hl-field" aria-label="Halat">
        <div class="hl-zone red" style={{ '--tc': TEAMS[0].color } as any}>
          {state.teams[0].map((id) => (
            <span key={id} class={`hl-puller ${state.gone.includes(id) ? 'gone' : ''}`}>
              {state.log.some((l) => l.by === id && l.ok && t - l.at < 600) ? '💪' : '🧍'}
            </span>
          ))}
        </div>
        <div class="hl-rope">
          <div class="hl-line l" />
          <div class="hl-line r" />
          <div class="hl-mid" />
          <div class="hl-knot" style={{ left: `${knot}%` }}>
            🎀
          </div>
        </div>
        <div class="hl-zone blue" style={{ '--tc': TEAMS[1].color } as any}>
          {state.teams[1].map((id) => (
            <span key={id} class={`hl-puller ${state.gone.includes(id) ? 'gone' : ''}`}>
              {state.log.some((l) => l.by === id && l.ok && t - l.at < 600) ? '💪' : '🧍'}
            </span>
          ))}
        </div>
      </div>
      <TeamRoster teams={state.teams} players={players} me={me} gone={state.gone} />

      {countdown > 0 && <div class="hl-count">{countdown}</div>}
      {playing && !countdown && q && (
        <section class={`hl-q ${locked ? 'locked' : ''}`} style={{ '--tc': TEAMS[myTeam].color } as any}>
          <div class="hl-text">{q.text} = ?</div>
          <div class="hl-choices">
            {q.choices.map((c, i) => (
              <button key={`${qi}-${c}`} type="button" class="btn hl-choice" disabled={!can} {...press(() => answer(c))}>
                <small>{i + 1}</small> {c}
              </button>
            ))}
          </div>
          <p class="hint">
            {locked
              ? `❌ Yanlış! ${lastWrong ? 'Bir an bekle…' : ''}`
              : `Her doğru cevap halatı ${TEAMS[myTeam].name} tarafa çeker. Bilgisayarda 1-4 tuşları.`}
          </p>
        </section>
      )}
      {!playing && !state.done && myTeam < 0 && <p class="hint">İzliyorsun: iki takım halat çekiyor.</p>}

      <ul class="hl-log">
        {state.log
          .slice()
          .reverse()
          .slice(0, 5)
          .map((l) => (
            <li key={l.id} class={l.ok ? 'ok' : 'bad'}>
              {TEAMS[teamOf(state.teams, l.by)]?.icon} {name(l.by)} {l.ok ? 'çekti 💪' : 'yanlış ❌'}
            </li>
          ))}
      </ul>
    </div>
  );
}
