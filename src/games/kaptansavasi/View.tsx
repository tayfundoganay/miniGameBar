import { useEffect, useRef, useState } from 'preact/hooks';
import { secondsLeft } from '../../core/ranking';
import { TEAMS, teamLabel } from '../../core/teams';
import type { PlayerId, VersusViewProps } from '../../core/types';
import { TeamScore } from '../../ui/TeamBits';
import { colorOf } from '../../ui/colors';
import {
  CANNON_RANGE,
  ORDERS,
  START_HP,
  distance,
  liveTeam,
  middle,
  stageBonus,
  stageDef,
  teamIndex,
  type SavasAction,
  type SavasState,
  type SeaMap,
} from './logic';
import { press } from '../arena/kit';
import './style.css';

const ARROWS = ['⬆', '➡', '⬇', '⬅'];
const KEYS = ['ArrowUp', 'ArrowRight', 'ArrowDown', 'ArrowLeft'];
const DIR_NAMES = ['Kuzey', 'Doğu', 'Güney', 'Batı'];

export function KaptanSavasiView({ state, me, players, send, live, now, secret }: VersusViewProps<SavasState, SavasAction>) {
  const [, setT] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setT((x) => x + 1), 250);
    return () => clearInterval(t);
  }, []);
  const name = (id: PlayerId | null) => (id === me ? 'Sen' : (players.find((p) => p.id === id)?.name ?? '?'));
  const color = (id: PlayerId) => colorOf(players.find((p) => p.id === id)?.color);
  const myTeam = teamIndex(state, me);
  const playing = myTeam >= 0 && !state.gone.includes(me);
  const def = stageDef(state.stage);
  // During a stage only the captains get the chart; afterwards it is public.
  const chart = (secret as SeaMap | null) ?? state.map;
  const isCaptain = playing && state.captains[myTeam] === me;
  const myOars = state.oars[me] ?? [];
  const t = now();
  const ready = state.phase === 'sail' && state.startAt > t;
  const myShip = playing ? state.ships[myTeam] : null;
  const sailing = live && playing && state.phase === 'sail' && !ready && !!myShip && !myShip.sunk;
  const left = secondsLeft(ready ? state.startAt : state.phaseEnd, t);
  const n = state.n;
  const foe = playing ? state.ships[1 - myTeam] : null;
  const inRange = !!myShip && !!foe && !foe.sunk && distance(n, myShip.pos, foe.pos) <= CANNON_RANGE;
  const reloadLeft = myShip ? Math.max(0, Math.ceil((myShip.reload - t) / 1000)) : 0;
  const canFire = sailing && isCaptain && def.cannon && reloadLeft === 0;

  const rowRef = useRef((_d: number) => {});
  rowRef.current = (d: number) => sailing && myOars.includes(d) && send({ t: 'row', d });
  const fireRef = useRef(() => {});
  fireRef.current = () => canFire && send({ t: 'fire' });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT' || (e.target as HTMLElement)?.tagName === 'TEXTAREA') return;
      const d = KEYS.indexOf(e.key);
      if (d >= 0) {
        e.preventDefault();
        rowRef.current(d);
      } else if (e.key === 'f' || e.key === 'F') fireRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const rocks = new Set(chart ? chart.rocks : state.hitRocks);
  const hit = new Set(state.hitRocks);
  const treasures = new Set(chart ? chart.treasures : []);
  const whirls = new Set(chart ? chart.whirls : state.hitWhirls);
  const mid = middle(n);
  const shipAt = (i: number) => [0, 1].find((k) => state.ships[k].pos === i);
  const myOrder = playing ? state.orders[myTeam] : null;
  const shot = state.shot && t - state.shot.at < 1500 ? state.shot : null;
  const lastLog = state.log[state.log.length - 1];

  let status: string;
  if (state.phase === 'over') {
    const w = state.score[0] === state.score[1] ? -1 : state.score[0] > state.score[1] ? 0 : 1;
    status = w < 0 ? `🏁 Savaş bitti: berabere ${state.score[0]}-${state.score[1]}` : `🏁 ${teamLabel(w)} takım kazandı!`;
  } else if (state.phase === 'pause') {
    const nd = stageDef(state.stage + 1);
    const w = lastLog?.winner ?? -1;
    status = `${w < 0 ? '🤝 Aşama berabere' : `🏆 Aşamayı ${teamLabel(w)} aldı (+${stageBonus(state.stage)})`}. Sıradaki: ${nd.icon} ${nd.name}`;
  } else if (!playing) status = '👀 İzliyorsun';
  else if (myShip?.sunk) status = '💥 Geminiz battı! Bu aşamada rakibi izliyorsunuz.';
  else if (ready) status = isCaptain ? '🧭 Kaptansın: haritayı incele, birazdan kürekler açılıyor!' : '🚣 Hazırlan: kaptanın haritaya bakıyor…';
  else if (isCaptain) status = `🧭 Kaptansın: tayfana komut ver${def.cannon ? ', rakip yaklaşınca 💣 ateş et' : ''}!`;
  else if (myOars.length === 4) status = '🚣 Bütün kürekler sende. Kaptanını dinle!';
  else status = `🚣 ${myOars.map((d) => DIR_NAMES[d]).join(' ve ')} küreği sende. Kaptanını dinle!`;

  return (
    <div class="ks">
      <div class="ks-top">
        <div class="og-box">
          <small class="muted">Aşama</small>
          <b>
            {state.stage}/{state.stages}
          </b>
        </div>
        <TeamScore teams={state.teams} score={state.score} me={me} />
        <div class={`kv-timer ${left !== null && left <= 10 && state.phase === 'sail' && !ready ? 'low' : ''}`}>
          {state.phase === 'over' ? '🏁' : ready ? `⏳${left ?? ''}` : (left ?? '…')}
        </div>
      </div>
      <div class="ks-stages">
        {Array.from({ length: state.stages }, (_, k) => {
          const d = stageDef(k + 1);
          const lg = state.log.find((l) => l.stage === k + 1);
          const cls = lg ? `done w${lg.winner}` : k + 1 === state.stage && state.phase === 'sail' ? 'now' : '';
          return (
            <span key={k} class={`ks-stage ${cls}`} title={lg ? `${lg.pts[0]}-${lg.pts[1]}` : ''}>
              {d.icon} {d.name}
              {lg && <b> {lg.winner < 0 ? '🤝' : TEAMS[lg.winner].icon}</b>}
            </span>
          );
        })}
      </div>
      <p class={`status ${sailing ? 'mine' : ''}`}>{status}</p>

      <div class="ks-main">
        <div class="ks-sea-wrap">
          {myOrder && state.phase === 'sail' && (
            <div key={myOrder.n} class="ks-order">
              🧭 {name(state.captains[myTeam])}: <b>{ORDERS[myOrder.o]}</b>
            </div>
          )}
          {shot && (
            <div key={shot.n} class={`ks-shot ${shot.hit ? 'hit' : ''}`}>
              {TEAMS[shot.by].icon} 💣 {shot.hit ? 'İsabet!' : 'Iska!'}
            </div>
          )}
          {ready && (
            <div class="ks-intro">
              <span class="big">{def.icon}</span>
              <b>
                {state.stage}. aşama: {def.name}
              </b>
              <small>
                Hazine {state.stage} puan, 💎 {state.stage * 3} puan{def.cannon ? ' · 💣 toplar açık' : ''}
                {def.whirls ? ' · 🌀 girdaplar' : ''}
              </small>
            </div>
          )}
          <div data-fit class={`ks-sea ${chart ? 'chart' : 'fog'} st${Math.min(state.stage, 4)}`} style={{ '--n': n } as any}>
            {Array.from({ length: n * n }, (_, i) => {
              const s = shipAt(i);
              const owner = state.taken[i];
              let icon = '';
              if (s !== undefined) icon = state.ships[s].sunk ? '💥' : '🚢';
              else if (owner !== undefined) icon = '✨';
              else if (rocks.has(i)) icon = '🪨';
              else if (whirls.has(i)) icon = '🌀';
              else if (treasures.has(i)) icon = i === mid ? '💎' : '💰';
              const style: Record<string, string> = {};
              if (s !== undefined) style['--tc'] = TEAMS[s].color;
              else if (owner !== undefined) style['--tc'] = TEAMS[owner].color;
              const port = i === 0 ? 0 : i === n * n - 1 ? 1 : -1;
              if (port >= 0 && s === undefined) style['--pc'] = TEAMS[port as 0 | 1].color;
              return (
                <span
                  key={i}
                  class={`ks-cell ${hit.has(i) ? 'hit' : ''} ${s !== undefined ? 'ship' : ''} ${owner !== undefined && s === undefined ? 'taken' : ''} ${port >= 0 ? 'port' : ''} ${s !== undefined && s === myTeam ? 'mine' : ''}`}
                  style={style as any}
                >
                  {icon}
                </span>
              );
            })}
          </div>
        </div>
        <div class="ks-side">
          {[0, 1].map((k) => {
            const sh = state.ships[k];
            return (
              <div key={k} class={`ks-ship ${k === myTeam ? 'mine' : ''}`} style={{ '--tc': TEAMS[k].color } as any}>
                <b>
                  {TEAMS[k].icon} {TEAMS[k].name}
                </b>
                <span>{sh.sunk ? '💥 battı' : '❤️'.repeat(Math.max(0, sh.hp)) + '🖤'.repeat(Math.max(0, START_HP - sh.hp))}</span>
                <span>+{state.stagePts[k]}</span>
              </div>
            );
          })}
          {isCaptain && state.phase === 'sail' && (
            <>
              {def.cannon && (
                <button type="button" class={`btn ks-fire ${inRange ? 'primary' : ''}`} disabled={!canFire} {...press(() => send({ t: 'fire' }))}>
                  💣 Ateş{reloadLeft ? ` (${reloadLeft})` : inRange ? ' — menzilde!' : ''}
                </button>
              )}
              <div data-fit-end class="ks-orders">
                {ORDERS.map((o, i) => (
                  <button key={o} type="button" class="btn small" disabled={!live || myShip?.sunk} {...press(() => send({ t: 'order', o: i }))}>
                    {o}
                  </button>
                ))}
              </div>
            </>
          )}
          {playing && myOars.length > 0 && state.phase === 'sail' && (
            <div data-fit-end class="ks-oars">
              {[0, 1, 2, 3].map((d) => (
                <button key={d} type="button" class={`btn ks-d${d} ${myOars.includes(d) ? 'primary' : 'ghost'}`} disabled={!sailing || !myOars.includes(d)} {...press(() => send({ t: 'row', d }))}>
                  {ARROWS[d]}
                </button>
              ))}
            </div>
          )}
          {[0, 1].map((k) => (
            <ul key={k} class="ks-crew" style={{ '--tc': TEAMS[k].color } as any}>
              {liveTeam(state, k).map((id) => (
                <li key={id}>
                  <span class="dot" style={{ background: color(id) }} />
                  <span class="pname">{name(id)}</span>
                  <span>{id === state.captains[k] ? '🧭' : ''} {(state.oars[id] ?? []).map((d) => ARROWS[d]).join('')}</span>
                </li>
              ))}
            </ul>
          ))}
          <p class="hint">
            İlk ulaşan hazineyi alır. Kayaya çarpmak bir can götürür, üç çarpmada gemi batar ve rakip bonus alır.
            {def.cannon ? ` Kaptanlar ${CANNON_RANGE} kare yakındaki rakibe top atabilir.` : ''} Aşamayı kazanan takım +{stageBonus(state.stage)}.
          </p>
        </div>
      </div>
    </div>
  );
}
