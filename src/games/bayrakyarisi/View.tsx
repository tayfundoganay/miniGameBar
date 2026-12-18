import { useEffect, useRef, useState } from 'preact/hooks';
import { TEAMS, teamOf } from '../../core/teams';
import type { PlayerId, RaceGame, VersusViewProps } from '../../core/types';
import { colorOf } from '../../ui/colors';
import { TeamScore } from '../../ui/TeamBits';
import { hafizaZinciri } from '../hafizazinciri';
import { hedef } from '../hedef';
import { hizHesap } from '../hizhesap';
import { kule } from '../kule';
import { refleks } from '../refleks';
import { renkTuzagi } from '../renktuzagi';
import { yilan } from '../yilan';
import { current, runEnd, type Leg, type RelayAction, type RelayState } from './logic';
import './style.css';

const RACES: Record<string, RaceGame> = Object.fromEntries(
  [hizHesap, hedef, renkTuzagi, kule, yilan, hafizaZinciri, refleks].map((g) => [g.id, g]),
);

/** Score updates a runner sends at most this often. */
const SEND_MS = 700;

function Runner({ leg, index, level, running, send }: { leg: Leg; index: number; level: number; running: boolean; send: (a: RelayAction) => void }) {
  const game = RACES[leg.gameId];
  const last = useRef({ at: 0, score: 0, done: false });
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const flush = (done: boolean) => {
    clearTimeout(timer.current);
    timer.current = undefined;
    if (last.current.done) return;
    last.current = { ...last.current, at: Date.now(), done };
    send({ t: 'score', leg: index, score: last.current.score, done });
  };
  const report = (score: number) => {
    if (last.current.done) return;
    last.current.score = score;
    const wait = SEND_MS - (Date.now() - last.current.at);
    if (wait <= 0) flush(false);
    else if (!timer.current) timer.current = setTimeout(() => flush(false), wait);
  };
  // Time is up: send the final score once.
  useEffect(() => {
    if (!running && last.current.at > 0) flush(true);
  }, [running]);
  useEffect(() => () => clearTimeout(timer.current), []);
  if (!game) return null;
  return <game.View seed={leg.seed} level={level} running={running} reportScore={report} finish={() => flush(true)} />;
}

export function RelayView({ state, me, players, send, live, now }: VersusViewProps<RelayState, RelayAction>) {
  const [, setT] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setT((x) => x + 1), 200);
    return () => clearInterval(t);
  }, []);
  const t = now();
  const leg = current(state);
  const game = leg ? RACES[leg.gameId] : undefined;
  const name = (id: PlayerId) => (id === me ? 'Sen' : (players.find((p) => p.id === id)?.name ?? '?'));
  const color = (id: PlayerId) => colorOf(players.find((p) => p.id === id)?.color);
  const side = leg ? leg.runners.indexOf(me) : -1;
  const runningNow = state.phase === 'run' && t < runEnd(state);
  const iRun = live && side >= 0 && !state.gone.includes(me) && state.phase === 'run' && !leg!.done[side];
  const left = state.phaseEnd ? Math.max(0, Math.ceil(((state.phase === 'run' ? runEnd(state) : state.phaseEnd) - t) / 1000)) : null;
  const myTeam = teamOf(state.teams, me);

  return (
    <div class="relay">
      <TeamScore teams={state.teams} score={state.won} me={me} label="ayak" />
      <ol class="rl-legs" aria-label="Ayaklar">
        {state.legs.map((l, i) => (
          <li key={i} class={`${i === state.leg && state.phase !== 'over' ? 'now' : ''} ${l.winner !== null ? 'done' : ''}`} style={{ '--tc': l.winner !== null && l.winner >= 0 ? TEAMS[l.winner].color : undefined } as any} title={RACES[l.gameId]?.name}>
            <span>{RACES[l.gameId]?.icon}</span>
            <small>{i + 1}. ayak</small>
            {l.winner !== null && <b>{l.winner === -1 ? '🤝' : TEAMS[l.winner].icon}</b>}
          </li>
        ))}
      </ol>

      {leg && state.phase !== 'over' && (
        <section class="rl-duel">
          {[0, 1].map((k) => (
            <div key={k} class={`rl-runner ${leg.winner === k ? 'win' : ''}`} style={{ '--tc': TEAMS[k].color } as any}>
              <span class="dot" style={{ background: color(leg.runners[k]) }} />
              <b>{name(leg.runners[k])}</b>
              <span class="rl-score">{leg.scores[k]}</span>
              {leg.done[k] && state.phase === 'run' && <small class="muted">bitti ✔</small>}
            </div>
          ))}
          <div class="rl-vs">
            <span>{game?.icon}</span>
            <small>{game?.name}</small>
            <b class={left !== null && left <= 5 && state.phase === 'run' ? 'low' : ''}>{state.phase === 'run' ? `⏱ ${left}` : ''}</b>
          </div>
        </section>
      )}

      {state.phase === 'intro' && leg && (
        <section class="rl-intro">
          <h3>
            {state.leg + 1}. ayak: {game?.icon} {game?.name}
          </h3>
          <p>{game?.howTo.goal}</p>
          <p class="hint">
            {side >= 0
              ? `Sıra sende! ${TEAMS[side].name} takımı için koş.`
              : myTeam >= 0
                ? `${name(leg.runners[myTeam])} koşacak: tezahürata hazır ol!`
                : 'İzliyorsun.'}
          </p>
          {left !== null && left <= 3 && <div class="rl-count">{left || 'Başla!'}</div>}
        </section>
      )}

      {state.phase === 'run' && leg && side >= 0 && (
        <div class="rl-stage race-stage">
          <Runner key={state.leg} leg={leg} index={state.leg} level={state.level} running={iRun && runningNow} send={send} />
          {!(iRun && runningNow) && <div class="overlay-msg">Süre doldu! Rakip bekleniyor…</div>}
        </div>
      )}
      {state.phase === 'run' && leg && side < 0 && (
        <p class="hint rl-watch">
          {myTeam >= 0 ? `📣 ${name(leg.runners[myTeam])} senin takımın için koşuyor!` : 'İki koşucu aynı anda aynı oyunu oynuyor.'}
        </p>
      )}
      {state.phase === 'result' && leg && leg.winner !== null && (
        <p class="rl-result">
          {leg.winner === -1 ? '🤝 Bu ayak berabere!' : `${TEAMS[leg.winner].icon} ${name(leg.runners[leg.winner])} ayağı kazandı: ${leg.scores[leg.winner]}-${leg.scores[1 - leg.winner]}`}
        </p>
      )}
    </div>
  );
}
