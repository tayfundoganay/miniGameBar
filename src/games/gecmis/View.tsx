import { useEffect, useState } from 'preact/hooks';
import type { PlayerId, VersusViewProps } from '../../core/types';
import { colorOf } from '../../ui/colors';
import { Pad, at, useArenaControls } from '../arena/kit';
import { SIZE, STAR_VALUE, active, ghosts, type GecmisAction, type GecmisState } from './logic';
import './style.css';

export function GecmisView({ state, me, players, send, live, now }: VersusViewProps<GecmisState, GecmisAction>) {
  const [, setT] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setT((x) => x + 1), 200);
    return () => clearInterval(t);
  }, []);
  const playing = live && active(state).includes(me) && !state.done;
  const hero = state.heroes[me];
  const t = now();
  const ctl = useArenaControls({ playing, dir: hero?.dir ?? null, onDir: (d) => send({ t: 'dir', d }) });
  const name = (id: PlayerId) => (id === me ? 'Sen' : (players.find((p) => p.id === id)?.name ?? '?'));
  const color = (id: PlayerId) => colorOf(players.find((p) => p.id === id)?.color);
  const remaining = state.endAt ? Math.max(0, Math.ceil((state.endAt - t) / 1000)) : null;
  const countdown = state.startAt > t ? Math.ceil((state.startAt - t) / 1000) : 0;
  const ranked = state.order.slice().sort((a, b) => state.heroes[b].coins - state.heroes[a].coins);
  const cell = { width: at(1, SIZE), height: at(1, SIZE) };

  let status: string;
  if (countdown) status = `Hazırlan… ${countdown}`;
  else if (state.done) status = 'Süre bitti!';
  else if (!playing) status = 'İzliyorsun';
  else if (t < hero.stunUntil) status = '👻 Bir hayalete çarptın! Paraların saçıldı';
  else status = 'Para topla, hayaletlerden (kendi geçmişin dahil) uzak dur!';

  return (
    <div class="ar gc">
      <div class="ar-head">
        <div class={`ar-timer ${remaining !== null && remaining <= 10 ? 'low' : ''}`}>⏱ {remaining ?? '…'}</div>
        <div class="ar-scores">
          {ranked.map((p) => (
            <span key={p} class={`ar-score ${p === me ? 'me' : ''} ${state.gone.includes(p) ? 'gone' : ''}`} style={{ '--pc': color(p) } as any}>
              <span class="ar-chip" /> {name(p)} <b>{state.heroes[p].coins}</b>
            </span>
          ))}
        </div>
      </div>
      <p class={`status ${playing && !hero?.dir ? 'mine' : ''}`}>{status}</p>
      <div data-fit class="ar-board gc-board" {...(ctl as any)}>
        {state.rocks.map((k) => (
          <div key={`r${k}`} class="ar-c gc-rock" style={{ left: at(k % SIZE, SIZE), top: at(Math.floor(k / SIZE), SIZE), ...cell }} />
        ))}
        {countdown > 0 && <div class="ar-c ar-count">{countdown}</div>}
        {state.coins.map((c) => (
          <div key={`c${c.x},${c.y}`} class={`ar-c gc-coin ${c.v === STAR_VALUE ? 'star' : ''}`} style={{ left: at(c.x, SIZE), top: at(c.y, SIZE), ...cell }}>
            {c.v === STAR_VALUE ? '🌟' : '🪙'}
          </div>
        ))}
        {active(state).flatMap((p) =>
          ghosts(state, p).map(([x, y], i) => (
            <div key={`gh${p}${i}`} class="ar-c ar-hero gc-ghost" style={{ left: at(x, SIZE), top: at(y, SIZE), ...cell, '--pc': color(p) } as any}>
              <span>👻</span>
            </div>
          )),
        )}
        {state.hits
          .filter((h) => t - h.at < 800)
          .map((h) => (
            <div key={h.id} class="ar-c gc-hit" style={{ left: at(h.x, SIZE), top: at(h.y, SIZE), ...cell }}>
              💥
            </div>
          ))}
        {active(state).map((p) => {
          const h = state.heroes[p];
          const label = (players.find((x) => x.id === p)?.name ?? '?').slice(0, 1).toLocaleUpperCase('tr');
          return (
            <div
              key={p}
              class={`ar-c ar-hero ${p === me ? 'me' : ''} ${t < h.stunUntil ? 'stun' : ''} ${t < h.safeUntil ? 'safe' : ''}`}
              style={{ left: at(h.x, SIZE), top: at(h.y, SIZE), ...cell, '--pc': color(p) } as any}
              title={name(p)}
            >
              <span>{label}</span>
            </div>
          );
        })}
      </div>
      {playing && <Pad dir={hero.dir} onDir={(d) => send({ t: 'dir', d })} />}
      <p class="hint">Her oyuncunun yolu birkaç saniye sonra renkli bir 👻 hayalet olarak tekrar yürünür. Hayalete çarpan 2 parasını düşürür.</p>
    </div>
  );
}
