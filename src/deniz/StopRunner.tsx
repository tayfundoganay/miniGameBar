import type { ComponentType } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { RaceViewProps } from '../core/types';
import { useFitBoard } from '../ui/fit';
import { usePhone, usePlayingPage, useWakeLock } from '../ui/mobile';
import { starsFor } from './rules';

const COUNTDOWN_MS = 3000;
/** How long the end stays on the screen before the result comes. */
const LINGER_MS = 1100;

interface Props {
  title: string;
  icon: string;
  goal: string;
  sec: number;
  /** Scores for the stars; a boss has none. */
  at?: readonly number[];
  /** Most stars this try can pay. */
  maxStars?: number;
  seed: number;
  level: number;
  View: ComponentType<RaceViewProps>;
  onDone: (score: number) => void;
}

/** Plays one stop: countdown, clock and star targets around the game's own view. */
export function StopRunner({ title, icon, goal, sec, at, maxStars = 3, seed, level, View, onDone }: Props) {
  const [start] = useState(() => Date.now() + COUNTDOWN_MS);
  const [now, setNow] = useState(Date.now());
  const [score, setScore] = useState(0);
  const [ended, setEnded] = useState(false);
  const best = useRef(0);
  const over = useRef(false);
  const stage = useRef<HTMLDivElement>(null);
  const phone = usePhone();
  usePlayingPage(true);
  useWakeLock(true);
  useFitBoard(stage, phone);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 100);
    window.scrollTo(0, 0);
    return () => clearInterval(t);
  }, []);

  const finish = () => {
    if (over.current) return;
    over.current = true;
    setEnded(true);
  };
  useEffect(() => {
    if (!ended) return;
    const t = setTimeout(() => onDone(best.current), LINGER_MS);
    return () => clearTimeout(t);
  }, [ended]);

  const endAt = start + sec * 1000;
  useEffect(() => {
    if (now >= endAt) finish();
  }, [now]);

  const report = (s: number) => {
    if (over.current) return;
    best.current = s;
    setScore(s);
    if (at && s >= at[maxStars - 1]) finish();
  };

  const left = Math.max(0, Math.ceil((endAt - now) / 1000));
  const stars = at ? Math.min(maxStars, starsFor(score, at)) : 0;
  const nextGoal = at?.slice(0, maxStars).find((x) => score < x);

  return (
    <div class="room focused dz-play">
      <header class="focus-bar">
        <span class="focus-title">
          <b>
            {icon} {title}
          </b>
        </span>
      </header>
      <h2 class="dz-play-title">
        {icon} {title}
      </h2>
      <div class="race dz-race stage" ref={stage}>
        <div class="race-main">
          <div class="race-bar">
            <span class={`timer ${left <= 5 ? 'warn' : ''}`}>⏱ {now < start ? sec : left} sn</span>
            {at ? (
              <div class="dz-goal" title="Yıldız hedefleri">
                <span class="dz-goal-stars">
                  {at.map((x, i) => (
                    <i key={x} class={`${i < stars ? 'got' : ''} ${i >= maxStars ? 'shut' : ''}`}>
                      ★
                    </i>
                  ))}
                </span>
                <span class="dz-goal-text">{nextGoal ? `${score} / ${nextGoal}` : 'Tamam!'}</span>
              </div>
            ) : (
              <div class="grow" />
            )}
            <button type="button" class="btn small" disabled={ended || now < start} onClick={finish} title="Süreyi beklemeden bitir">
              {at && stars === 0 ? 'Vazgeç' : 'Bitir'}
            </button>
          </div>
          <div class="race-stage">
            <View seed={seed} level={level} running={now >= start && !ended && now < endAt} reportScore={report} finish={finish} />
            {now < start && (
              <div class="countdown">
                <span>{Math.ceil((start - now) / 1000)}</span>
                <p class="countdown-goal">🎯 {goal}</p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
