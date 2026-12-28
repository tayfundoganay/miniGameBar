import { useEffect, useRef, useState } from 'preact/hooks';
import type { PlayerId, VersusViewProps } from '../../core/types';
import { colorOf } from '../../ui/colors';
import {
  MAX_RINGS,
  SHOCK_COOLDOWN_MS,
  SHRINK_WARN_MS,
  SIZE,
  STAR_VALUE,
  WALL_COOLDOWN_MS,
  active,
  inRings,
  rock,
  type Dir,
  type KaosAction,
  type KaosState,
} from './logic';
import { POWER_INFO } from './powers';
import { press, useSwipe } from '../arena/kit';
import './style.css';

const KEYS: Record<string, Dir> = {
  ArrowUp: 'u',
  ArrowDown: 'd',
  ArrowLeft: 'l',
  ArrowRight: 'r',
  w: 'u',
  s: 'd',
  a: 'l',
  d: 'r',
  W: 'u',
  S: 'd',
  A: 'l',
  D: 'r',
};

const pct = (n: number) => `${(n * 100) / SIZE}%`;

export function KaosView({ state, me, players, send, live, now }: VersusViewProps<KaosState, KaosAction>) {
  const [, setT] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setT((x) => x + 1), 200);
    return () => clearInterval(t);
  }, []);
  const playing = live && active(state).includes(me);
  const hero = state.heroes[me];
  const t = now();

  // Latest values for the key handler without re-binding it.
  const ref = useRef({ playing, dir: hero?.dir ?? null, send });
  ref.current = { playing, dir: hero?.dir ?? null, send };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const r = ref.current;
      if (!r.playing) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      const d = KEYS[e.key];
      if (d) {
        e.preventDefault();
        if (d !== r.dir) r.send({ t: 'dir', d });
      } else if (e.key === ' ' || e.key === 'q' || e.key === 'Q') {
        e.preventDefault();
        r.send({ t: 'wall' });
      } else if (e.key === 'e' || e.key === 'E' || e.key === 'Shift') {
        e.preventDefault();
        r.send({ t: 'shock' });
      } else if (e.key === 'x' || e.key === 'X') {
        r.send({ t: 'dir', d: null });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const swipe = useSwipe({ playing, dir: hero?.dir ?? null, onDir: (d) => send({ t: 'dir', d }) });

  const name = (id: PlayerId) => (id === me ? 'Sen' : (players.find((p) => p.id === id)?.name ?? '?'));
  const color = (id: PlayerId) => colorOf(players.find((p) => p.id === id)?.color);
  const remaining = state.endAt ? Math.max(0, Math.ceil((state.endAt - t) / 1000)) : null;
  const ranked = state.order.slice().sort((a, b) => state.heroes[b].score - state.heroes[a].score);

  const cells = [];
  for (let y = 0; y < SIZE; y++)
    for (let x = 0; x < SIZE; x++) if (rock(state, x, y)) cells.push(<div key={`r${x},${y}`} class={inRings(x, y, state.ring) ? 'ks-lost' : 'ks-rock'} style={{ left: pct(x), top: pct(y) }} />);

  const shrinking = !state.done && state.nextShrink > 0 && state.nextShrink - t <= SHRINK_WARN_MS;
  if (shrinking)
    for (let y = 0; y < SIZE; y++)
      for (let x = 0; x < SIZE; x++)
        if (inRings(x, y, state.ring + 1) && !inRings(x, y, state.ring)) cells.push(<div key={`s${x},${y}`} class="ks-warn" style={{ left: pct(x), top: pct(y) }} />);

  const wallLeft = hero ? Math.max(0, hero.wallReady - t) : 0;
  const shockLeft = hero ? Math.max(0, hero.shockReady - t) : 0;
  const stunned = hero ? t < hero.stunUntil : false;

  const countdown = state.startAt > t ? Math.ceil((state.startAt - t) / 1000) : 0;
  let status: string;
  if (countdown) status = `Hazırlan… ${countdown}`;
  else if (state.done) status = 'Süre bitti!';
  else if (!playing) status = 'İzliyorsun';
  else if (shrinking && inRings(hero.x, hero.y, state.ring + 1)) status = '🔥 Bulunduğun yer çöküyor, içeri kaç!';
  else if (stunned) status = '💫 Şoklandın! Bir an hareket edemezsin';
  else if (t < hero.confusedUntil) status = '🔀 Tuşların ters çalışıyor!';
  else if (!hero.dir) status = 'Bir yön seç: ok tuşları / WASD, telefonda kaydır ya da yön tuşları';
  else status = 'Taş topla, rakiplerin yolunu kes!';

  return (
    <div class="kaos">
      <div class="ks-head">
        <div class={`ks-timer ${remaining !== null && remaining <= 10 ? 'low' : ''}`}>⏱ {remaining ?? '…'}</div>
        {state.nextShrink > 0 && !state.done && (
          <div class={`ks-shrink ${shrinking ? 'soon' : ''}`} title={`Meydan ${MAX_RINGS - state.ring} kez daha daralacak`}>
            🔥 Daralma: {Math.max(0, Math.ceil((state.nextShrink - t) / 1000))} sn
          </div>
        )}
        <div class="ks-scores">
          {ranked.map((p) => (
            <span key={p} class={`ks-score ${p === me ? 'me' : ''} ${state.gone.includes(p) ? 'gone' : ''}`} style={{ '--pc': color(p) } as any}>
              <span class="ks-chip" /> {name(p)} <b>{state.heroes[p].score}</b>
            </span>
          ))}
        </div>
      </div>

      <p class={`status ${playing && !hero?.dir && !state.done ? 'mine' : ''}`} aria-live="polite">
        {status}
      </p>

      <div data-fit class="ks-board" {...(swipe as any)} role="application" aria-label="Kaos Meydanı arenası">
        {cells}
        {countdown > 0 && <div class="ks-count">{countdown}</div>}
        {state.walls.map((w) => (
          <div
            key={`w${w.x},${w.y}`}
            class={`ks-wall ${w.until - t < 1500 ? 'fading' : ''}`}
            style={{ left: pct(w.x), top: pct(w.y), '--pc': color(w.by) } as any}
            title={`${name(w.by)} duvarı`}
          />
        ))}
        {state.gems.map((g) => (
          <div key={`g${g.x},${g.y}`} class={`ks-gem ${g.v === STAR_VALUE ? 'star' : ''}`} style={{ left: pct(g.x), top: pct(g.y) }}>
            {g.v === STAR_VALUE ? '🌟' : '💎'}
          </div>
        ))}
        {state.powers.map((pw) => (
          <div key={`p${pw.x},${pw.y}`} class="ks-power" style={{ left: pct(pw.x), top: pct(pw.y) }} title={`${POWER_INFO[pw.k].name}: ${POWER_INFO[pw.k].text}`}>
            {POWER_INFO[pw.k].icon}
          </div>
        ))}
        {state.fx
          .filter((f) => t - f.at < 900)
          .map((f) => (
            <div key={f.id} class={`ks-fx ${f.kind}`} style={{ left: pct(f.x), top: pct(f.y), '--pc': color(f.by) } as any} />
          ))}
        {active(state).map((p) => {
          const h = state.heroes[p];
          const st = t < h.stunUntil;
          const label = (players.find((x) => x.id === p)?.name ?? '?').slice(0, 1).toLocaleUpperCase('tr');
          return (
            <div
              key={p}
              class={`ks-hero ${p === me ? 'me' : ''} ${st ? 'stun' : ''} face-${h.face}`}
              style={{ left: pct(h.x), top: pct(h.y), '--pc': color(p) } as any}
              title={name(p)}
            >
              <span>{st ? '💫' : label}</span>
              {(t < h.speedUntil || t < h.shieldUntil || t < h.confusedUntil) && (
                <b class="ks-badges">
                  {t < h.speedUntil && '👟'}
                  {t < h.shieldUntil && '🛡️'}
                  {t < h.confusedUntil && '🔀'}
                </b>
              )}
            </div>
          );
        })}
      </div>

      {playing && !state.done && (
        <div data-fit-end class="ks-controls">
          <div class="ks-pad" role="group" aria-label="Yön">
            <button type="button" class={`btn ks-up ${hero.dir === 'u' ? 'on' : ''}`} {...press(() => send({ t: 'dir', d: 'u' }))} aria-label="Yukarı">
              ▲
            </button>
            <button type="button" class={`btn ks-left ${hero.dir === 'l' ? 'on' : ''}`} {...press(() => send({ t: 'dir', d: 'l' }))} aria-label="Sola">
              ◀
            </button>
            <button type="button" class="btn ks-stop" {...press(() => send({ t: 'dir', d: null }))} aria-label="Dur">
              ■
            </button>
            <button type="button" class={`btn ks-right ${hero.dir === 'r' ? 'on' : ''}`} {...press(() => send({ t: 'dir', d: 'r' }))} aria-label="Sağa">
              ▶
            </button>
            <button type="button" class={`btn ks-down ${hero.dir === 'd' ? 'on' : ''}`} {...press(() => send({ t: 'dir', d: 'd' }))} aria-label="Aşağı">
              ▼
            </button>
          </div>
          <div class="ks-abilities">
            <button
              type="button"
              class="btn ks-ability"
              disabled={wallLeft > 0 || stunned}
              {...press(() => send({ t: 'wall' }))}
              style={{ '--cd': `${(wallLeft / WALL_COOLDOWN_MS) * 100}%` } as any}
            >
              🧱 Duvar <small>(boşluk)</small>
            </button>
            <button
              type="button"
              class="btn ks-ability"
              disabled={shockLeft > 0 || stunned}
              {...press(() => send({ t: 'shock' }))}
              style={{ '--cd': `${(shockLeft / SHOCK_COOLDOWN_MS) * 100}%` } as any}
            >
              ⚡ Şok <small>(E)</small>
            </button>
          </div>
        </div>
      )}
      <p class="ks-legend muted">
        Güç kartları: {(['hiz', 'kalkan', 'ters'] as const).map((k) => `${POWER_INFO[k].icon} ${POWER_INFO[k].name} (${POWER_INFO[k].text})`).join(' · ')}
      </p>
    </div>
  );
}
