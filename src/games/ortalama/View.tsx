import { useEffect, useState } from 'preact/hooks';
import type { PlayerId, VersusViewProps } from '../../core/types';
import { colorOf } from '../../ui/colors';
import { MAX_PICK, active, factorLabel, factorOf, type OrtalamaAction, type OrtalamaState, type Reveal } from './logic';
import './style.css';

function NumberLine({ r, color, name }: { r: Reveal; color: (id: PlayerId) => string; name: (id: PlayerId) => string }) {
  const ids = Object.keys(r.picks).sort((a, b) => r.picks[a] - r.picks[b]);
  return (
    <div class="oa-line">
      <div class="oa-axis">
        <span>0</span>
        <span>50</span>
        <span>100</span>
      </div>
      <div class="oa-avg" style={{ left: `${r.average}%` }} title={`Ortalama ${r.average}`}>
        <small>ort. {r.average}</small>
      </div>
      <div class="oa-target" style={{ left: `${r.target}%` }}>
        <b>🎯 {r.target}</b>
      </div>
      {ids.map((id, i) => (
        <div
          key={id}
          class={`oa-mark ${r.points[id] > 0 ? 'win' : ''} ${r.clashed.includes(id) ? 'clash' : ''}`}
          style={{ left: `${r.picks[id]}%`, '--c': color(id), '--row': i % 3 } as any}
          title={`${name(id)}: ${r.picks[id]}`}
        >
          <span>{r.picks[id]}</span>
        </div>
      ))}
    </div>
  );
}

export function OrtalamaView({ state, me, players, send, live, now }: VersusViewProps<OrtalamaState, OrtalamaAction>) {
  const [, setT] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setT((x) => x + 1), 250);
    return () => clearInterval(t);
  }, []);
  const [value, setValue] = useState(33);
  const [sent, setSent] = useState<{ round: number; n: number } | null>(null);
  const name = (id: PlayerId) => (id === me ? 'Sen' : (players.find((p) => p.id === id)?.name ?? '?'));
  const color = (id: PlayerId) => colorOf(players.find((p) => p.id === id)?.color);
  const playing = active(state).includes(me);
  const can = live && playing && state.phase === 'pick';
  const remaining = state.phaseEnd ? Math.max(0, Math.ceil((state.phaseEnd - now()) / 1000)) : null;
  const f = factorOf(state);
  const last = state.history[state.history.length - 1];
  const mySent = sent && sent.round === state.round && state.picked.includes(me) ? sent.n : null;
  const ranked = state.players.slice().sort((a, b) => state.scores[b] - state.scores[a]);

  const set = (n: number) => setValue(Math.max(0, Math.min(MAX_PICK, Math.round(n))));
  const submit = () => {
    if (!can) return;
    send({ pick: value });
    setSent({ round: state.round, n: value });
  };

  return (
    <div class="oa">
      <div class="oa-top">
        <div class="kv-round oa-box">
          <small class="muted">Tur</small>
          <b>
            {Math.min(state.round, state.rounds)}/{state.rounds}
          </b>
        </div>
        <div class="oa-rule">
          <span class="oa-factor">× {factorLabel(f)}</span>
          <div>
            <b>Hedef = herkesin ortalaması × {factorLabel(f)}</b>
            <small class="muted">
              En yakın sayıyı seçen 3 puan, ikinci en yakın 1 puan. Tam isabet +2.
              {state.level === 2 && ' Aynı sayıyı seçenler elenir!'}
            </small>
          </div>
        </div>
        <div class={`kv-timer ${remaining !== null && remaining <= 5 && state.phase === 'pick' ? 'low' : ''}`}>
          {state.phase === 'over' ? '🏁' : (remaining ?? '…')}
        </div>
      </div>

      {state.phase === 'pick' && playing && (
        <section class="oa-pick">
          <div class="oa-value">{value}</div>
          <input
            type="range"
            min={0}
            max={MAX_PICK}
            value={value}
            disabled={!can}
            onInput={(e) => set(Number((e.target as HTMLInputElement).value))}
            aria-label="Sayın"
          />
          <div class="oa-steps">
            {[-10, -1, 1, 10].map((d) => (
              <button key={d} type="button" class="btn small ghost" disabled={!can} onClick={() => set(value + d)}>
                {d > 0 ? `+${d}` : d}
              </button>
            ))}
            <button type="button" class="btn primary" disabled={!can || mySent === value} onClick={submit}>
              {mySent === null ? 'Gizlice seç' : 'Seçimi değiştir'}
            </button>
          </div>
          <p class="hint">
            {mySent !== null ? `Seçimin: ${mySent}. Herkes seçince ya da süre bitince açılır; o zamana kadar değiştirebilirsin.` : 'Seçimin herkes seçene kadar gizli kalır.'}
          </p>
        </section>
      )}
      {state.phase === 'pick' && !playing && <p class="hint">İzliyorsun: oyuncular gizlice sayı seçiyor.</p>}

      {last && (
        <section class="oa-reveal">
          <h4>
            {last.round}. tur sonucu <span class="muted">(× {factorLabel(last.factor)})</span>
          </h4>
          <NumberLine r={last} color={color} name={name} />
          <ul class="oa-res">
            {Object.keys(last.picks)
              .sort((a, b) => Math.abs(last.picks[a] - last.target) - Math.abs(last.picks[b] - last.target))
              .map((id) => (
                <li key={id}>
                  <span class="dot" style={{ background: color(id) }} /> {name(id)} <b>{last.picks[id]}</b>
                  {last.clashed.includes(id) && <span class="bad"> aynı sayı, elendi</span>}
                  {last.points[id] > 0 && <span class="gain"> +{last.points[id]}</span>}
                </li>
              ))}
            {Object.keys(last.picks).length === 0 && <li class="muted">Bu turda kimse seçmedi.</li>}
          </ul>
        </section>
      )}

      <section class="oa-board">
        <h4>{state.phase === 'over' ? '🏁 Son durum' : 'Puan durumu'}</h4>
        <ol>
          {ranked.map((id) => (
            <li key={id} class={state.gone.includes(id) ? 'away' : ''}>
              <span class="dot" style={{ background: color(id) }} />
              <span class="pname">{name(id)}</span>
              {state.phase === 'pick' && (state.picked.includes(id) ? <span title="Seçti">✅</span> : <span class="muted" title="Düşünüyor">…</span>)}
              <b>{state.scores[id]}</b>
            </li>
          ))}
        </ol>
        {state.history.length > 1 && (
          <p class="hint">Önceki hedefler: {state.history.map((h) => h.target).join(' → ')}</p>
        )}
      </section>
    </div>
  );
}
