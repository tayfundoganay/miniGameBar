import { useEffect, useState } from 'preact/hooks';
import { secondsLeft } from '../../core/ranking';
import type { PlayerId, VersusViewProps } from '../../core/types';
import { colorOf } from '../../ui/colors';
import { SPOTS, active, tips, torque, value, type TeraziAction, type TeraziState } from './logic';
import './style.css';

export function TeraziView({ state, me, players, send, live, now }: VersusViewProps<TeraziState, TeraziAction>) {
  const [, setT] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setT((x) => x + 1), 250);
    return () => clearInterval(t);
  }, []);
  const [sel, setSel] = useState<number | null>(null);
  const name = (id: PlayerId | null) => (id === me ? 'Sen' : (players.find((p) => p.id === id)?.name ?? '?'));
  const color = (id: PlayerId | null) => (id ? colorOf(players.find((p) => p.id === id)?.color) : '#8a8aa0');
  const turnId = state.seats[state.turn];
  const myTurn = live && state.phase === 'play' && turnId === me;
  const hand = state.hands[me] ?? [];
  const w = sel !== null && hand.includes(sel) ? sel : null;
  const t = torque(state.board);
  const tilt = Math.max(-14, Math.min(14, (t / state.limit) * 10)) + (state.phase !== 'play' && state.tipped ? Math.sign(t) * 8 : 0);
  const left = secondsLeft(state.phaseEnd, now());
  const ranked = state.seats.slice().sort((a, b) => state.scores[b] - state.scores[a]);

  const placeAt = (pos: number) => {
    if (!myTurn || w === null) return;
    send({ w, pos });
    setSel(null);
  };

  let status: string;
  if (state.phase === 'over') status = '🏁 Oyun bitti';
  else if (state.phase === 'pause') status = state.tipped ? `💥 ${name(state.tipped)} teraziyi devirdi! Bu turun puanları yandı.` : `⚖️ Terazi dengede kaldı! Herkese +5`;
  else if (myTurn) status = w === null ? 'Sıra sende: bir ağırlık seç' : `${w} kg: koyacağın yeri seç`;
  else status = `${name(turnId)} düşünüyor…`;

  return (
    <div class="tz">
      <div class="tz-top">
        <div class="og-box">
          <small class="muted">Tur</small>
          <b>
            {state.round}/{state.rounds}
          </b>
        </div>
        <p class={`status ${myTurn ? 'mine' : ''}`}>{status}</p>
        <div class={`kv-timer ${left !== null && left <= 5 ? 'low' : ''}`}>{state.phase === 'over' ? '🏁' : (left ?? '…')}</div>
      </div>

      <div class="tz-meter">
        <span style={{ left: `${50 + (t / state.limit) * 50}%` }} class={Math.abs(t) > state.limit ? 'bad' : ''} />
        <small class="l">−{state.limit}</small>
        <small class="r">+{state.limit}</small>
        <small class="c">denge: {t > 0 ? `+${t}` : t}</small>
      </div>

      <div class="tz-stage">
        <div class="tz-plank" style={{ transform: `rotate(${tilt}deg)` }}>
          {SPOTS.map((pos) => {
            const stack = state.board.filter((b) => b.pos === pos);
            const danger = w !== null && tips(state, w, pos);
            return (
              <button
                key={pos}
                type="button"
                class={`tz-spot ${w !== null && myTurn ? (danger ? 'danger' : 'ok') : ''}`}
                disabled={!myTurn || w === null}
                onClick={() => placeAt(pos)}
                title={w !== null ? `${w} kg buraya: ${value(w, pos)} puan${danger ? ', DEVRİLİR!' : ''}` : undefined}
              >
                <span class="tz-stack">
                  {stack.map((b, i) => (
                    <i key={i} class={`tz-w ${state.lastMove === b ? 'new' : ''}`} style={{ background: color(b.by), height: `${10 + b.w * 5}px` }}>
                      {b.w}
                    </i>
                  ))}
                </span>
                <small>{Math.abs(pos)}</small>
                {w !== null && myTurn && <em>{danger ? '💥' : `+${value(w, pos)}`}</em>}
              </button>
            );
          })}
        </div>
        <div class="tz-pivot" />
      </div>

      {active(state).includes(me) && state.phase === 'play' && (
        <div data-fit-end class="tz-hand">
          <span class="muted">Ağırlıkların:</span>
          {hand.map((x, i) => (
            <button key={i} type="button" class={`tz-hw ${w === x ? 'on' : ''}`} disabled={!myTurn} onClick={() => setSel(x)} style={{ background: color(me) }}>
              {x}
            </button>
          ))}
          {hand.length === 0 && <span class="muted">bitti</span>}
        </div>
      )}

      <section class="og-board">
        <h4>Puanlar</h4>
        <ol>
          {ranked.map((id) => (
            <li key={id} class={state.gone.includes(id) ? 'away' : ''}>
              <span class="dot" style={{ background: color(id) }} />
              <span class="pname">
                {name(id)} <small class="muted">({(state.hands[id] ?? []).join(' ') || '–'})</small>
              </span>
              {state.phase === 'play' && <span class="muted">bu tur +{state.roundPts[id] ?? 0}</span>}
              <b>{state.scores[id]}</b>
            </li>
          ))}
        </ol>
        <p class="hint">Bir ağırlık, ağırlık × uzaklık puan getirir ama tur sonuna kadar kasada bekler. Teraziyi deviren bu turun puanını kaybeder.</p>
      </section>
    </div>
  );
}
