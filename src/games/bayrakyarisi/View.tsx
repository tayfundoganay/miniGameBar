import { useEffect, useRef, useState } from 'preact/hooks';
import { TEAMS, teamOf } from '../../core/teams';
import { capture, clean, type MirrorNode } from '../../core/mirror';
import type { LiveStream, PlayerId, RaceGame, VersusViewProps } from '../../core/types';
import { colorOf } from '../../ui/colors';
import { Mirror } from '../../ui/Mirror';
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
/** A runner's screen goes to the watchers at most this often (only when it changed). */
export const FRAME_MS = 250;

/** A runner's screen as the watchers get it. */
export interface RelayFrame {
  leg: number;
  f: MirrorNode[];
}

/** Checks a frame from another player; null if it is not a usable one. */
export function readFrame(data: unknown): RelayFrame | null {
  const d = data as Partial<RelayFrame> | null;
  if (!d || typeof d !== 'object' || !Number.isInteger(d.leg)) return null;
  const f = clean(d.f);
  return f ? { leg: d.leg as number, f } : null;
}

/** Sends the runner's screen to the watchers while the leg runs, and once more when it ends. */
function useBroadcast(stage: { current: HTMLElement | null }, index: number, running: boolean, stream: LiveStream | undefined) {
  const last = useRef('');
  useEffect(() => {
    if (!stream) return;
    const push = () => {
      const el = stage.current;
      if (!el) return;
      const frame: RelayFrame = { leg: index, f: capture(el) };
      const json = JSON.stringify(frame);
      if (json === last.current) return;
      last.current = json;
      stream.send(frame);
    };
    push();
    if (!running) return;
    const t = setInterval(push, FRAME_MS);
    return () => {
      clearInterval(t);
      push();
    };
  }, [stream, index, running]);
}

function Runner({ leg, index, level, running, send, stream }: { leg: Leg; index: number; level: number; running: boolean; send: (a: RelayAction) => void; stream?: LiveStream }) {
  const game = RACES[leg.gameId];
  const stage = useRef<HTMLDivElement>(null);
  useBroadcast(stage, index, running, stream);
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
  return (
    <div ref={stage}>
      <game.View seed={leg.seed} level={level} running={running} reportScore={report} finish={() => flush(true)} />
    </div>
  );
}

export function RelayView({ state, me, players, send, live, now, stream }: VersusViewProps<RelayState, RelayAction>) {
  const [, setT] = useState(0);
  // Latest screen of each runner (redrawn by the 200 ms tick below).
  const frames = useRef(new Map<PlayerId, RelayFrame>());
  useEffect(
    () =>
      stream?.on((from, data) => {
        const f = readFrame(data);
        if (f) frames.current.set(from, f);
      }),
    [stream],
  );
  const [watchPick, setWatch] = useState<number | null>(null);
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
  // Watchers follow their own team's runner unless they pick the other one.
  const watch = watchPick ?? (myTeam === 1 ? 1 : 0);
  const frame = leg ? frames.current.get(leg.runners[watch]) : undefined;
  const shown = frame && frame.leg === state.leg ? frame.f : null;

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
          <Runner key={state.leg} leg={leg} index={state.leg} level={state.level} running={iRun && runningNow} send={send} stream={stream} />
          {!(iRun && runningNow) && <div class="overlay-msg">Süre doldu! Rakip bekleniyor…</div>}
        </div>
      )}
      {state.phase === 'run' && leg && side < 0 && (
        <section class="rl-spectate">
          <p class="hint rl-watch">
            {myTeam >= 0 ? `📣 ${name(leg.runners[myTeam])} senin takımın için koşuyor!` : 'İki koşucu aynı anda aynı oyunu oynuyor.'}
          </p>
          <div class="rl-tabs" role="group" aria-label="Kimi izliyorsun?">
            {[0, 1].map((k) => (
              <button
                key={k}
                type="button"
                class={`rl-tab ${watch === k ? 'on' : ''}`}
                aria-pressed={watch === k}
                style={{ '--tc': TEAMS[k].color } as any}
                onClick={() => setWatch(k)}
              >
                {TEAMS[k].icon} {name(leg.runners[k])}
              </button>
            ))}
          </div>
          <div class="rl-mirror race-stage" style={{ '--tc': TEAMS[watch].color } as any}>
            <span class="rl-live">● CANLI · {name(leg.runners[watch])}</span>
            {shown ? <Mirror frame={shown} /> : <p class="hint rl-wait">Ekran bekleniyor…</p>}
            {leg.done[watch] && <div class="overlay-msg">{name(leg.runners[watch])} bitirdi ✔</div>}
          </div>
        </section>
      )}
      {state.phase === 'result' && leg && leg.winner !== null && (
        <p class="rl-result">
          {leg.winner === -1 ? '🤝 Bu ayak berabere!' : `${TEAMS[leg.winner].icon} ${name(leg.runners[leg.winner])} ayağı kazandı: ${leg.scores[leg.winner]}-${leg.scores[1 - leg.winner]}`}
        </p>
      )}
    </div>
  );
}
