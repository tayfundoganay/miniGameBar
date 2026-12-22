import { useEffect, useState } from 'preact/hooks';
import type { PlayerId, VersusViewProps } from '../../core/types';
import { colorOf } from '../../ui/colors';
import { Pad, press, at, useArenaControls } from '../arena/kit';
import { FLIP_COOLDOWN_MS, SIZE, active, ground, points, type MiknatisAction, type MiknatisState } from './logic';
import './style.css';

export function MiknatisView({ state, me, players, send, live, now }: VersusViewProps<MiknatisState, MiknatisAction>) {
  const [, setT] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setT((x) => x + 1), 200);
    return () => clearInterval(t);
  }, []);
  const playing = live && active(state).includes(me) && !state.done;
  const hero = state.heroes[me];
  const t = now();
  const ctl = useArenaControls({
    playing,
    dir: hero?.dir ?? null,
    onDir: (d) => send({ t: 'dir', d }),
    keys: { Space: () => send({ t: 'flip' }), e: () => send({ t: 'flip' }) },
  });
  const name = (id: PlayerId) => (id === me ? 'Sen' : (players.find((p) => p.id === id)?.name ?? '?'));
  const color = (id: PlayerId) => colorOf(players.find((p) => p.id === id)?.color);
  const remaining = state.endAt ? Math.max(0, Math.ceil((state.endAt - t) / 1000)) : null;
  const countdown = state.startAt > t ? Math.ceil((state.startAt - t) / 1000) : 0;
  const ranked = state.order.slice().sort((a, b) => points(state.heroes[b]) - points(state.heroes[a]));
  const flipLeft = hero ? Math.max(0, hero.flipReady - t) : 0;

  const tiles = [];
  for (let y = 0; y < SIZE; y++)
    for (let x = 0; x < SIZE; x++)
      if (ground(state, x, y)) tiles.push(<div key={`g${x},${y}`} class="ar-c mk-tile" style={{ left: at(x, SIZE), top: at(y, SIZE), width: at(1, SIZE), height: at(1, SIZE) }} />);

  let status: string;
  if (countdown) status = `Hazırlan… ${countdown}`;
  else if (state.done) status = 'Süre bitti!';
  else if (!playing) status = 'İzliyorsun';
  else if (hero.outUntil) status = '💦 Suya düştün! Birazdan geri geliyorsun';
  else status = `Kutbun: ${hero.pole === 0 ? '🔴 N' : '🔵 S'} · aynı kutuplar iter, zıtlar çeker. Boşluk ile çevir!`;

  return (
    <div class="ar mk">
      <div class="ar-head">
        <div class={`ar-timer ${remaining !== null && remaining <= 10 ? 'low' : ''}`}>⏱ {remaining ?? '…'}</div>
        <div class="ar-scores">
          {ranked.map((p) => (
            <span key={p} class={`ar-score ${p === me ? 'me' : ''} ${state.gone.includes(p) ? 'gone' : ''}`} style={{ '--pc': color(p) } as any}>
              <span class="ar-chip" /> {name(p)} <b>{points(state.heroes[p])}</b>
              <small class="muted">
                ({state.heroes[p].kos}💥 {state.heroes[p].falls}💦)
              </small>
            </span>
          ))}
        </div>
      </div>
      <p class={`status ${playing && !hero?.dir ? 'mine' : ''}`}>{status}</p>
      <div data-fit class="ar-board mk-board" {...(ctl as any)}>
        {tiles}
        {countdown > 0 && <div class="ar-c ar-count">{countdown}</div>}
        {state.splashes
          .filter((s) => t - s.at < 900)
          .map((s) => (
            <div key={s.id} class="ar-c mk-splash" style={{ left: at(s.x, SIZE), top: at(s.y, SIZE), width: at(1, SIZE), height: at(1, SIZE) }}>
              💦
            </div>
          ))}
        {active(state).map((p) => {
          const h = state.heroes[p];
          if (h.outUntil) return null;
          const label = (players.find((x) => x.id === p)?.name ?? '?').slice(0, 1).toLocaleUpperCase('tr');
          return (
            <div
              key={p}
              class={`ar-c ar-hero mk-hero pole-${h.pole} ${p === me ? 'me' : ''}`}
              style={{ left: at(h.x, SIZE), top: at(h.y, SIZE), width: at(1, SIZE), height: at(1, SIZE), '--pc': color(p) } as any}
              title={name(p)}
            >
              <span>{label}</span>
              <i>{h.pole === 0 ? 'N' : 'S'}</i>
            </div>
          );
        })}
      </div>
      {playing && (
        <Pad dir={hero.dir} onDir={(d) => send({ t: 'dir', d })}>
          <button
            type="button"
            class={`btn ar-ability mk-flip pole-${hero.pole}`}
            disabled={flipLeft > 0 || !!hero.outUntil || countdown > 0}
            {...press(() => send({ t: 'flip' }))}
            style={{ '--cd': `${(flipLeft / FLIP_COOLDOWN_MS) * 100}%` } as any}
          >
            🧲 Kutup çevir <small>(boşluk)</small>
          </button>
        </Pad>
      )}
      <p class="hint">Birini suya düşüren 2 puan alır, düşen 1 puan kaybeder. Yanındaki rakiple aynı kutba geçince ikiniz de savrulursunuz: sırtını adanın ortasına ver!</p>
    </div>
  );
}
