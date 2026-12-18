import { useEffect, useState } from 'preact/hooks';
import { secondsLeft } from '../../core/ranking';
import type { PlayerId, VersusViewProps } from '../../core/types';
import { colorOf } from '../../ui/colors';
import { LEVELS, MAX_CATCH, active, type GolAction, type GolState } from './logic';
import './style.css';

export function OrtakGolView({ state, me, players, send, live, now }: VersusViewProps<GolState, GolAction>) {
  const [, setT] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setT((x) => x + 1), 250);
    return () => clearInterval(t);
  }, []);
  const [sent, setSent] = useState<{ round: number; n: number } | null>(null);
  const name = (id: PlayerId) => (id === me ? 'Sen' : (players.find((p) => p.id === id)?.name ?? '?'));
  const color = (id: PlayerId) => colorOf(players.find((p) => p.id === id)?.color);
  const playing = active(state).includes(me);
  const can = live && playing && state.phase === 'pick';
  const left = secondsLeft(state.phaseEnd, now());
  const last = state.history[state.history.length - 1];
  const mine = sent && sent.round === state.round && state.picked.includes(me) ? sent.n : null;
  const ranked = state.players.slice().sort((a, b) => state.scores[b] - state.scores[a]);
  const fill = Math.min(100, (state.fish / state.cap) * 100);
  const growth = LEVELS[state.level]?.growth ?? 1.5;
  const safe = Math.floor(state.fish - state.fish / growth);

  const pick = (n: number) => {
    if (!can) return;
    send({ catch: n });
    setSent({ round: state.round, n });
  };

  return (
    <div class="og">
      <div class="og-top">
        <div class="og-box">
          <small class="muted">Tur</small>
          <b>
            {Math.min(state.round, state.rounds)}/{state.rounds}
          </b>
        </div>
        <div class={`og-lake ${state.collapsed ? 'dead' : ''}`}>
          <div class="og-water" style={{ height: `${fill}%` }} />
          <div class="og-fish">
            <b>{state.collapsed ? '💀' : `🐟 ${state.fish}`}</b>
            <small>{state.collapsed ? 'Göl kurudu' : `balık (en çok ${state.cap})`}</small>
          </div>
        </div>
        <div class={`kv-timer ${left !== null && left <= 5 && state.phase === 'pick' ? 'low' : ''}`}>{state.phase === 'over' ? '🏁' : (left ?? '…')}</div>
      </div>

      <p class="hint og-rule">
        Kalan balık her tur ×{String(growth).replace('.', ',')} çoğalır. Toplam av gölü boşaltırsa oyun biter ve <b>herkesin balığı yarıya iner</b>.
        {state.phase === 'pick' && !state.collapsed && <> Bu tur herkes toplam ~{safe} balık tutarsa göl aynı kalır.</>}
      </p>

      {state.phase === 'pick' && playing && (
        <section class="og-pick">
          <h4>Bu tur kaç balık tutacaksın?</h4>
          <div class="og-nums">
            {Array.from({ length: MAX_CATCH + 1 }, (_, n) => (
              <button key={n} type="button" class={`og-num ${mine === n ? 'on' : ''}`} disabled={!can} onClick={() => pick(n)}>
                {n}
              </button>
            ))}
          </div>
          <p class="hint">{mine === null ? 'Seçimin herkes seçene kadar gizli.' : `Seçimin: ${mine}. Açılana kadar değiştirebilirsin.`}</p>
        </section>
      )}
      {state.phase === 'pick' && !playing && <p class="hint">İzliyorsun: balıkçılar ağlarını hazırlıyor.</p>}

      {last && (
        <section class={`og-reveal ${last.collapsed ? 'bad' : ''}`}>
          <h4>
            {last.round}. tur: {last.before} balıktan toplam <b>{last.total}</b> tutuldu → {last.collapsed ? 'göl kurudu! 💀' : `${last.after} balık kaldı`}
          </h4>
          {Object.keys(last.catches).length > 0 ? (
            <ul class="og-res">
              {Object.keys(last.catches)
                .sort((a, b) => last.catches[b] - last.catches[a])
                .map((id) => (
                  <li key={id}>
                    <span class="dot" style={{ background: color(id) }} /> {name(id)} <b>{last.catches[id]}</b>
                    {last.got[id] !== last.catches[id] && <span class="muted"> (aldığı {last.got[id]})</span>}
                  </li>
                ))}
            </ul>
          ) : (
            <p class="hint">Efsane seviyede kimin ne kadar tuttuğu gizli, sadece toplam görünür.</p>
          )}
        </section>
      )}

      {state.history.length > 0 && (
        <div class="og-chart" title="Göldeki balık, tur tur">
          {state.history.map((h) => (
            <span key={h.round} class={h.collapsed ? 'dead' : ''} style={{ height: `${Math.max(4, (h.after / state.cap) * 100)}%` }}>
              <small>{h.after}</small>
            </span>
          ))}
        </div>
      )}

      <section class="og-board">
        <h4>{state.phase === 'over' ? '🏁 Son durum' : 'Toplanan balık'}</h4>
        <ol>
          {ranked.map((id) => (
            <li key={id} class={state.gone.includes(id) ? 'away' : ''}>
              <span class="dot" style={{ background: color(id) }} />
              <span class="pname">{name(id)}</span>
              {state.phase === 'pick' && (state.picked.includes(id) ? <span title="Seçti">✅</span> : <span class="muted">…</span>)}
              <b>{state.scores[id]}</b>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
