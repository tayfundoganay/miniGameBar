import { useEffect, useRef, useState } from 'preact/hooks';
import type { PlayerId, VersusViewProps } from '../../core/types';
import { colorOf } from '../../ui/colors';
import { Pad, press, at, useArenaControls } from '../arena/kit';
import { BATTERY, LEVELS, SIZE, active, sees, wall, type KaranlikAction, type KaranlikState } from './logic';
import './style.css';

export function KaranlikView({ state, me, players, send, live, now }: VersusViewProps<KaranlikState, KaranlikAction>) {
  const [, setT] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setT((x) => x + 1), 200);
    return () => clearInterval(t);
  }, []);
  const playing = live && active(state).includes(me) && !state.done;
  const hero = state.heroes[me];
  const t = now();
  const toggle = () => hero && send({ t: 'light', on: !hero.lit });
  const ctl = useArenaControls({ playing, dir: hero?.dir ?? null, onDir: (d) => send({ t: 'dir', d }), keys: { Space: toggle, e: toggle, f: toggle } });
  const name = (id: PlayerId) => (id === me ? 'Sen' : (players.find((p) => p.id === id)?.name ?? '?'));
  const color = (id: PlayerId) => colorOf(players.find((p) => p.id === id)?.color);
  const remaining = state.endAt ? Math.max(0, Math.ceil((state.endAt - t) / 1000)) : null;
  const countdown = state.startAt > t ? Math.ceil((state.startAt - t) / 1000) : 0;
  const ranked = state.order.slice().sort((a, b) => state.heroes[b].gems - state.heroes[a].gems);
  const cell = { width: at(1, SIZE), height: at(1, SIZE) };
  // Spectators and the end of the round see everything.
  const all = !hero || state.done || !active(state).includes(me);
  const L = LEVELS[state.level];

  // Cells this player has seen, kept on this device (the map of your memory).
  const seen = useRef(new Set<number>());
  if (hero) for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) if (sees(state, hero, x, y)) seen.current.add(y * SIZE + x);

  const tiles = [];
  for (let y = 0; y < SIZE; y++)
    for (let x = 0; x < SIZE; x++) {
      const k = y * SIZE + x;
      const visible = all || sees(state, hero, x, y);
      const known = visible || L.showMaze || seen.current.has(k);
      if (!known) continue;
      tiles.push(<div key={k} class={`ar-c kl-${wall(state, x, y) ? 'wall' : 'floor'} ${visible ? 'lit' : ''}`} style={{ left: at(x, SIZE), top: at(y, SIZE), ...cell }} />);
    }

  let status: string;
  if (countdown) status = `Hazırlan… ${countdown}`;
  else if (state.done) status = 'Süre bitti, ışıklar yandı!';
  else if (!playing) status = 'İzliyorsun (her şeyi görüyorsun)';
  else if (t < hero.stunUntil) status = '😵 Yakalandın! Bir taşını kaptırdın';
  else if (hero.lit) status = '🔦 Fenerin açık: uzağı görüyorsun ama herkes seni görüyor!';
  else status = '🌑 Karanlıktasın: kimse seni göremez. Fener için Boşluk';

  return (
    <div class="ar kl">
      <div class="ar-head">
        <div class={`ar-timer ${remaining !== null && remaining <= 10 ? 'low' : ''}`}>⏱ {remaining ?? '…'}</div>
        <div class="ar-scores">
          {ranked.map((p) => (
            <span key={p} class={`ar-score ${p === me ? 'me' : ''} ${state.gone.includes(p) ? 'gone' : ''}`} style={{ '--pc': color(p) } as any}>
              <span class="ar-chip" /> {name(p)} <b>{state.heroes[p].gems}</b>
            </span>
          ))}
        </div>
      </div>
      <p class={`status ${playing && !hero?.dir ? 'mine' : ''}`}>{status}</p>
      <div data-fit class="ar-board kl-board" {...(ctl as any)}>
        {tiles}
        {countdown > 0 && <div class="ar-c ar-count">{countdown}</div>}
        {state.gems
          .filter((k) => all || sees(state, hero, k % SIZE, Math.floor(k / SIZE)))
          .map((k) => (
            <div key={`g${k}`} class="ar-c kl-gem" style={{ left: at(k % SIZE, SIZE), top: at(Math.floor(k / SIZE), SIZE), ...cell }}>
              💎
            </div>
          ))}
        {state.catches
          .filter((c) => t - c.at < 800 && (all || sees(state, hero, c.x, c.y)))
          .map((c) => (
            <div key={c.id} class="ar-c kl-catch" style={{ left: at(c.x, SIZE), top: at(c.y, SIZE), ...cell }}>
              ✋
            </div>
          ))}
        {active(state).map((p) => {
          const h = state.heroes[p];
          if (!all && p !== me && !h.lit && !sees(state, hero, h.x, h.y)) return null;
          const label = (players.find((x) => x.id === p)?.name ?? '?').slice(0, 1).toLocaleUpperCase('tr');
          return (
            <div
              key={p}
              class={`ar-c ar-hero ${p === me ? 'me' : ''} ${h.lit ? 'torch' : ''} ${t < h.stunUntil ? 'stun' : ''}`}
              style={{ left: at(h.x, SIZE), top: at(h.y, SIZE), ...cell, '--pc': color(p) } as any}
              title={name(p)}
            >
              <span>{label}</span>
            </div>
          );
        })}
      </div>
      {playing && (
        <Pad dir={hero.dir} onDir={(d) => send({ t: 'dir', d })}>
          <button type="button" class={`btn ar-ability ${hero.lit ? 'primary' : ''}`} disabled={!hero.lit && hero.battery <= 0} {...press(toggle)} style={{ '--cd': `${(hero.battery / BATTERY) * 100}%` } as any}>
            {hero.lit ? '🔦 Feneri kapat' : '🔦 Feneri aç'} <small>(boşluk)</small>
          </button>
          <small class="muted">Pil: {Math.round((hero.battery / BATTERY) * 100)}%</small>
        </Pad>
      )}
      <p class="hint">Fener açıkken uzağı görürsün ama herkes seni haritada görür. Birinin üstüne yürürsen bir 💎 kaparsın.</p>
    </div>
  );
}
