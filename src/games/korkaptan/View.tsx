import { useEffect, useRef, useState } from 'preact/hooks';
import { secondsLeft } from '../../core/ranking';
import type { PlayerId, VersusViewProps } from '../../core/types';
import { colorOf } from '../../ui/colors';
import { ORDERS, START_HP, active, mvp, voyageName, type KaptanAction, type KaptanState, type SeaMap } from './logic';
import { press } from '../arena/kit';
import './style.css';

const ARROWS = ['⬆', '➡', '⬇', '⬅'];
const KEYS = ['ArrowUp', 'ArrowRight', 'ArrowDown', 'ArrowLeft'];
const DIR_NAMES = ['Kuzey', 'Doğu', 'Güney', 'Batı'];

export function KorKaptanView({ state, me, players, send, live, now, secret }: VersusViewProps<KaptanState, KaptanAction>) {
  const [, setT] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setT((x) => x + 1), 250);
    return () => clearInterval(t);
  }, []);
  const name = (id: PlayerId) => (id === me ? 'Sen' : (players.find((p) => p.id === id)?.name ?? '?'));
  const color = (id: PlayerId) => colorOf(players.find((p) => p.id === id)?.color);
  const chart = secret as SeaMap | null;
  const isCaptain = state.captain === me;
  const myOars = state.oars[me] ?? [];
  const sailing = live && state.phase === 'sail' && active(state).includes(me);
  const left = secondsLeft(state.phaseEnd, now());
  const n = state.n;

  const rowRef = useRef((_d: number) => {});
  rowRef.current = (d: number) => sailing && myOars.includes(d) && send({ t: 'row', d });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const d = KEYS.indexOf(e.key);
      if (d < 0) return;
      e.preventDefault();
      rowRef.current(d);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const rocks = new Set(chart ? chart.rocks : state.hitRocks);
  const hit = new Set(state.hitRocks);
  const treasures = new Set(chart ? chart.treasures : []);
  const whirls = new Set(chart ? [...chart.whirls] : state.hitWhirls);
  const got = new Set(state.collected);

  let status: string;
  const starText = (n: number) => '⭐'.repeat(n) + '☆'.repeat(Math.max(0, 3 - n));
  const best = mvp(state);
  if (state.phase === 'over') status = `🏁 Seferler bitti: takım ${state.team} puan, ${state.stars ?? 0} ⭐${best ? ` · 🏅 MVP: ${name(best)}` : ''}`;
  else if (state.phase === 'pause')
    status = `${state.last?.sunk ? `💥 Gemi battı! ${state.last.treasures} hazine` : `⚓ Sefer bitti: ${state.last?.treasures ?? 0} hazine${state.last?.bonus ? `, +${state.last.bonus} bonus` : ''}`} ${starText(state.last?.stars ?? 0)} · Sıradaki: ${voyageName(state.round + 1)}`;
  else if (isCaptain) status = '🧭 Kaptansın: haritayı sadece sen görüyorsun, komut ver!';
  else status = `🚣 Tayfasın: ${myOars.map((d) => DIR_NAMES[d]).join(' ve ')} küreği sende. Kaptanı dinle!`;

  return (
    <div class="kk2">
      <div class="tz-top">
        <div class="og-box">
          <small class="muted">Sefer</small>
          <b>
            {state.round}/{state.rounds}
          </b>
          <small>{voyageName(state.round)}</small>
        </div>
        <p class={`status ${sailing ? 'mine' : ''}`}>{status}</p>
        <div class={`kv-timer ${left !== null && left <= 10 && state.phase === 'sail' ? 'low' : ''}`}>{state.phase === 'over' ? '🏁' : (left ?? '…')}</div>
      </div>

      <div class="kp-main">
        <div class="kp-sea-wrap">
          {state.order && state.phase === 'sail' && (
            <div key={state.order.n} class="kp-order">
              🧭 {name(state.captain)}: <b>{ORDERS[state.order.o]}</b>
            </div>
          )}
          <div data-fit class={`kp-sea ${chart ? 'chart' : 'fog'}`} style={{ '--n': n } as any}>
            {Array.from({ length: n * n }, (_, i) => {
              let icon = '';
              if (i === state.ship) icon = '⛵';
              else if (got.has(i)) icon = '✨';
              else if (rocks.has(i)) icon = '🪨';
              else if (whirls.has(i)) icon = '🌀';
              else if (treasures.has(i)) icon = '💰';
              return (
                <span key={i} class={`kp-cell ${hit.has(i) ? 'hit' : ''} ${i === state.ship ? 'ship' : ''}`}>
                  {icon}
                </span>
              );
            })}
          </div>
        </div>
        <div class="kp-side">
          <div class="kp-stats">
            <span>
              💰 {state.collected.length}/{state.treasureCount}
            </span>
            <span>{'❤️'.repeat(Math.max(0, state.hp)) + '🖤'.repeat(Math.max(0, START_HP - state.hp))}</span>
            <span>Takım: {state.team}</span>
            <span>⭐ {state.stars ?? 0}</span>
          </div>
          {isCaptain && state.phase === 'sail' && (
            <div data-fit-end class="kp-orders">
              {ORDERS.map((o, i) => (
                <button key={o} type="button" class="btn small" disabled={!sailing} {...press(() => send({ t: 'order', o: i }))}>
                  {o}
                </button>
              ))}
            </div>
          )}
          {!isCaptain && state.phase === 'sail' && active(state).includes(me) && (
            <div data-fit-end class="kp-oars">
              {[0, 1, 2, 3].map((d) => (
                <button key={d} type="button" class={`btn kp-d${d} ${myOars.includes(d) ? 'primary' : 'ghost'}`} disabled={!sailing || !myOars.includes(d)} {...press(() => send({ t: 'row', d }))}>
                  {ARROWS[d]}
                </button>
              ))}
            </div>
          )}
          <ul class="kp-crew">
            {active(state).map((id) => (
              <li key={id}>
                <span class="dot" style={{ background: color(id) }} />
                <span class="pname">
                  {name(id)}
                  {id === best && ' 🏅'}
                </span>
                <span>{id === state.captain ? '🧭 kaptan' : (state.oars[id] ?? []).map((d) => ARROWS[d]).join(' ')}</span>
                <span class="kp-mine">{(state.mine?.[id] ?? 0) >= 0 ? '+' : ''}{state.mine?.[id] ?? 0}</span>
              </li>
            ))}
          </ul>
          <p class="hint">Kayaya çarpmak bir can götürür, üç çarpmada gemi batar. {state.level === 2 && 'Girdaplar gemiyi limana geri savurur. '}Bütün hazineleri toplarsanız kalan can ve süre bonus olur. Her sefer bir öncekinden zor. ⭐ yarı hazine, ⭐⭐ hepsi, ⭐⭐⭐ hepsi ve hiç çarpmadan. Kişisel puan: hazineye kürek çeken +2, kayaya süren −1, kaptan yıldız kadar.</p>
        </div>
      </div>
    </div>
  );
}
