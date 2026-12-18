import { useEffect, useRef, useState } from 'preact/hooks';
import type { PlayerId, VersusViewProps } from '../../core/types';
import { colorOf } from '../../ui/colors';
import { SIZE, rock, type Dir } from '../kaos/logic';
import '../kaos/style.css';
import { SHOCK_COOLDOWN_MS, WALL_COOLDOWN_MS, alive, type BombaAction, type BombaState } from './logic';
import { POWER_INFO } from '../kaos/powers';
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

export function BombaView({ state, me, players, send, live, now }: VersusViewProps<BombaState, BombaAction>) {
  const [, setT] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setT((x) => x + 1), 200);
    return () => clearInterval(t);
  }, []);
  const playing = live && alive(state).includes(me);
  const me_ = state.runners[me];
  const t = now();

  const ref = useRef({ playing, dir: me_?.dir ?? null, send });
  ref.current = { playing, dir: me_?.dir ?? null, send };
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
      } else if (e.key === 'x' || e.key === 'X') r.send({ t: 'dir', d: null });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Phones: bring the arena and the controls into view when the round starts.
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (window.innerWidth < 700) root.current?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }, []);

  const touch = useRef<[number, number] | null>(null);
  const onTouchStart = (e: TouchEvent) => {
    const p = e.touches[0];
    touch.current = [p.clientX, p.clientY];
  };
  const onTouchEnd = (e: TouchEvent) => {
    const start = touch.current;
    touch.current = null;
    if (!start || !playing) return;
    const p = e.changedTouches[0];
    const dx = p.clientX - start[0];
    const dy = p.clientY - start[1];
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 20) return;
    const d: Dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'r' : 'l') : dy > 0 ? 'd' : 'u';
    if (d !== me_?.dir) send({ t: 'dir', d });
  };

  const name = (id: PlayerId | null) => (id === me ? 'Sen' : (players.find((p) => p.id === id)?.name ?? '?'));
  const color = (id: PlayerId) => colorOf(players.find((p) => p.id === id)?.color);
  const cells = [];
  for (let y = 0; y < SIZE; y++)
    for (let x = 0; x < SIZE; x++) if (rock(state, x, y)) cells.push(<div key={`r${x},${y}`} class="ks-rock" style={{ left: pct(x), top: pct(y) }} />);

  const countdown = state.goAt > t ? Math.ceil((state.goAt - t) / 1000) : 0;
  const lit = Math.max(0, t - state.litAt);
  // The bomb ticks faster the longer it burns (the real fuse is secret).
  const heat = lit > 16_000 ? 'hot3' : lit > 10_000 ? 'hot2' : lit > 5_000 ? 'hot1' : '';
  const wallLeft = me_ ? Math.max(0, me_.wallReady - t) : 0;
  const shockLeft = me_ ? Math.max(0, me_.shockReady - t) : 0;
  const stunned = me_ ? t < me_.stunUntil : false;
  const lastBoom = state.fx.filter((f) => f.kind === 'boom').slice(-1)[0];
  const iHave = state.carrier === me;

  let status: string;
  if (state.done) status = 'Oyun bitti!';
  else if (countdown) status = lastBoom && t - lastBoom.at < 3_000 ? `💥 ${name(lastBoom.by)} patladı! Yeni bomba ${countdown} sn sonra` : `Hazırlan… ${countdown}`;
  else if (!state.order.includes(me) || state.gone.includes(me)) status = 'İzliyorsun';
  else if (state.out.includes(me)) status = 'Patladın 💥 Kalanları izle';
  else if (stunned) status = '💫 Şoklandın!';
  else if (t < me_.confusedUntil) status = iHave ? '🔀 Tuşların ters! Bomba hâlâ sende!' : '🔀 Tuşların ters çalışıyor!';
  else if (iHave) status = '💣 Bomba sende! Birine çarp ve kurtul!';
  else status = `💣 Bomba ${name(state.carrier)} elinde: kaç, duvar ör!`;

  const ordered = state.order.slice().sort((a, b) => Number(state.out.includes(a)) - Number(state.out.includes(b)));

  return (
    <div class="kaos bomba" ref={root}>
      <div class="ks-head">
        <div class="ks-timer">💣 {state.bomb}. bomba</div>
        <div class="ks-scores">
          {ordered.map((p) => (
            <span
              key={p}
              class={`ks-score ${p === me ? 'me' : ''} ${state.out.includes(p) || state.gone.includes(p) ? 'gone' : ''} ${state.carrier === p ? 'carrier' : ''}`}
              style={{ '--pc': color(p) } as any}
            >
              <span class="ks-chip" /> {name(p)} {state.carrier === p ? '💣' : state.out.includes(p) ? '💥' : ''}
            </span>
          ))}
        </div>
      </div>

      <p class={`status ${iHave && !countdown ? 'mine bm-alarm' : ''}`} aria-live="polite">
        {status}
      </p>

      <div class="ks-board" onTouchStart={onTouchStart} onTouchEnd={onTouchEnd} role="application" aria-label="Sıcak Bomba arenası">
        {cells}
        {countdown > 0 && <div class="ks-count">{countdown}</div>}
        {state.walls.map((w) => (
          <div key={`w${w.x},${w.y}`} class={`ks-wall ${w.until - t < 1500 ? 'fading' : ''}`} style={{ left: pct(w.x), top: pct(w.y), '--pc': color(w.by) } as any} />
        ))}
        {state.powers.map((pw) => (
          <div key={`p${pw.x},${pw.y}`} class="ks-power" style={{ left: pct(pw.x), top: pct(pw.y) }} title={`${POWER_INFO[pw.k].name}: ${POWER_INFO[pw.k].text}`}>
            {POWER_INFO[pw.k].icon}
          </div>
        ))}
        {state.fx
          .filter((f) => t - f.at < 900)
          .map((f) => (
            <div key={f.id} class={`ks-fx ${f.kind === 'shock' ? 'shock' : f.kind === 'boom' ? 'bm-boom' : 'bm-pass'}`} style={{ left: pct(f.x), top: pct(f.y), '--pc': color(f.by) } as any} />
          ))}
        {alive(state).map((p) => {
          const r = state.runners[p];
          const st = t < r.stunUntil;
          const label = (players.find((x) => x.id === p)?.name ?? '?').slice(0, 1).toLocaleUpperCase('tr');
          const carrier = state.carrier === p;
          return (
            <div
              key={p}
              class={`ks-hero ${p === me ? 'me' : ''} ${st ? 'stun' : ''} face-${r.face} ${carrier ? `bm-carrier ${heat}` : ''}`}
              style={{ left: pct(r.x), top: pct(r.y), '--pc': color(p) } as any}
              title={name(p)}
            >
              <span>{st ? '💫' : label}</span>
              {(t < r.speedUntil || t < r.shieldUntil || t < r.confusedUntil) && (
                <b class="ks-badges">
                  {t < r.speedUntil && '👟'}
                  {t < r.shieldUntil && '🛡️'}
                  {t < r.confusedUntil && '🔀'}
                </b>
              )}
              {carrier && <i class="bm-bomb">💣</i>}
            </div>
          );
        })}
      </div>

      {playing && !state.done && (
        <div class="ks-controls">
          <div class="ks-pad" role="group" aria-label="Yön">
            <button type="button" class={`btn ks-up ${me_.dir === 'u' ? 'on' : ''}`} onClick={() => send({ t: 'dir', d: 'u' })} aria-label="Yukarı">
              ▲
            </button>
            <button type="button" class={`btn ks-left ${me_.dir === 'l' ? 'on' : ''}`} onClick={() => send({ t: 'dir', d: 'l' })} aria-label="Sola">
              ◀
            </button>
            <button type="button" class="btn ks-stop" onClick={() => send({ t: 'dir', d: null })} aria-label="Dur">
              ■
            </button>
            <button type="button" class={`btn ks-right ${me_.dir === 'r' ? 'on' : ''}`} onClick={() => send({ t: 'dir', d: 'r' })} aria-label="Sağa">
              ▶
            </button>
            <button type="button" class={`btn ks-down ${me_.dir === 'd' ? 'on' : ''}`} onClick={() => send({ t: 'dir', d: 'd' })} aria-label="Aşağı">
              ▼
            </button>
          </div>
          <div class="ks-abilities">
            <button type="button" class="btn ks-ability" disabled={wallLeft > 0 || stunned} onClick={() => send({ t: 'wall' })} style={{ '--cd': `${(wallLeft / WALL_COOLDOWN_MS) * 100}%` } as any}>
              🧱 Duvar <small>(boşluk)</small>
            </button>
            <button type="button" class="btn ks-ability" disabled={shockLeft > 0 || stunned} onClick={() => send({ t: 'shock' })} style={{ '--cd': `${(shockLeft / SHOCK_COOLDOWN_MS) * 100}%` } as any}>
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
