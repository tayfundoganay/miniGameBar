import { useEffect, useRef, useState } from 'preact/hooks';
import { TEAMS } from '../../core/teams';
import type { PlayerId, VersusViewProps } from '../../core/types';
import { TeamScore } from '../../ui/TeamBits';
import { CAPS_TO_WIN, H, MID, W, WALL_COOLDOWN_MS, active, flagHome, rock, type BayrakAction, type BayrakState, type Dir } from './logic';
import './style.css';

const KEYS: Record<string, Dir> = { ArrowUp: 'u', ArrowDown: 'd', ArrowLeft: 'l', ArrowRight: 'r', w: 'u', s: 'd', a: 'l', d: 'r', W: 'u', S: 'd', A: 'l', D: 'r' };
const px = (n: number) => `${(n * 100) / W}%`;
const py = (n: number) => `${(n * 100) / H}%`;

export function BayrakView({ state, me, players, send, live, now }: VersusViewProps<BayrakState, BayrakAction>) {
  const [, setT] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setT((x) => x + 1), 200);
    return () => clearInterval(t);
  }, []);
  const playing = live && active(state).includes(me);
  const r = state.runners[me];
  const t = now();

  const ref = useRef({ playing, dir: r?.dir ?? null, send });
  ref.current = { playing, dir: r?.dir ?? null, send };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const c = ref.current;
      if (!c.playing) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      const d = KEYS[e.key];
      if (d) {
        e.preventDefault();
        if (d !== c.dir) c.send({ t: 'dir', d });
      } else if (e.key === ' ' || e.key === 'q' || e.key === 'Q') {
        e.preventDefault();
        c.send({ t: 'wall' });
      } else if (e.key === 'x' || e.key === 'X') c.send({ t: 'dir', d: null });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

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
    if (d !== r?.dir) send({ t: 'dir', d });
  };

  const label = (id: PlayerId) => (players.find((x) => x.id === id)?.name ?? '?').slice(0, 1).toLocaleUpperCase('tr');
  const remaining = state.endAt ? Math.max(0, Math.ceil((state.endAt - t) / 1000)) : null;
  const countdown = state.startAt > t ? Math.ceil((state.startAt - t) / 1000) : 0;
  const stunned = r ? t < r.stunUntil : false;
  const wallLeft = r ? Math.max(0, r.wallReady - t) : 0;

  let status: string;
  if (countdown) status = `Hazırlan… ${countdown}`;
  else if (state.done) status = 'Oyun bitti!';
  else if (!playing) status = 'İzliyorsun';
  else if (stunned) status = '🚨 Yakalandın! Üssüne döndün';
  else if (r.flag) status = `🚩 Bayrak sende! ${r.team === 0 ? 'Sol' : 'Sağ'} kenardaki üssüne koş`;
  else if (!flagHome(state, r.team)) status = '⚠️ Bayrağınız kaçırılıyor! Taşıyanı kendi yarınızda yakalayın';
  else status = `Rakip bayrağı kap, kendi yarında rakiplere değ ve yakala`;

  const cells = [];
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) if (rock(state, x, y)) cells.push(<div key={`r${x},${y}`} class="bk-rock" style={{ left: px(x), top: py(y) }} />);

  return (
    <div class="bayrak" ref={root}>
      <div class="bk-head">
        <TeamScore teams={state.teams} score={state.score} me={me} label={`${CAPS_TO_WIN[state.level]} bayrak kazanır`} />
        <span class={`bk-timer ${remaining !== null && remaining <= 15 ? 'low' : ''}`}>
          ⏱ {remaining === null ? '…' : `${Math.floor(remaining / 60)}:${String(remaining % 60).padStart(2, '0')}`}
        </span>
      </div>
      <p class={`status ${playing && r?.flag ? 'mine' : ''}`} aria-live="polite">
        {status}
      </p>

      <div class="bk-board" onTouchStart={onTouchStart} onTouchEnd={onTouchEnd} role="application" aria-label="Bayrak Kapmaca sahası">
        <div class="bk-half red" style={{ left: 0, width: px(MID) }} />
        <div class="bk-half blue" style={{ left: px(MID + 1), width: px(W - MID - 1) }} />
        <div class="bk-base red" style={{ left: 0, width: px(2) }} />
        <div class="bk-base blue" style={{ left: px(W - 2), width: px(2) }} />
        {cells}
        {countdown > 0 && <div class="bk-count">{countdown}</div>}
        {state.walls.map((w) => (
          <div
            key={`w${w.x},${w.y}`}
            class={`bk-wall ${w.until - t < 1500 ? 'fading' : ''}`}
            style={{ left: px(w.x), top: py(w.y), '--tc': TEAMS[state.runners[w.by]?.team ?? 0].color } as any}
          />
        ))}
        {[0, 1].map((k) =>
          flagHome(state, k) ? (
            <div key={`f${k}`} class="bk-flag" style={{ left: px(state.homes[k][0]), top: py(state.homes[k][1]), '--tc': TEAMS[k].color } as any}>
              🚩
            </div>
          ) : (
            <div key={`f${k}`} class="bk-flag empty" style={{ left: px(state.homes[k][0]), top: py(state.homes[k][1]), '--tc': TEAMS[k].color } as any} />
          ),
        )}
        {state.fx
          .filter((f) => t - f.at < 900)
          .map((f) => (
            <div key={f.id} class={`bk-fx ${f.kind}`} style={{ left: px(f.x), top: py(f.y), '--tc': TEAMS[f.team].color } as any} />
          ))}
        {active(state).map((p) => {
          const h = state.runners[p];
          const st = t < h.stunUntil;
          return (
            <div
              key={p}
              class={`bk-runner ${p === me ? 'me' : ''} ${st ? 'stun' : ''}`}
              style={{ left: px(h.x), top: py(h.y), '--tc': TEAMS[h.team].color } as any}
              title={players.find((x) => x.id === p)?.name}
            >
              <span>{st ? '💫' : label(p)}</span>
              {h.flag && <b class="bk-carry">🚩</b>}
            </div>
          );
        })}
      </div>

      {playing && !state.done && (
        <div class="bk-controls">
          <div class="ks-pad" role="group" aria-label="Yön">
            <button type="button" class={`btn ks-up ${r.dir === 'u' ? 'on' : ''}`} onClick={() => send({ t: 'dir', d: 'u' })} aria-label="Yukarı">▲</button>
            <button type="button" class={`btn ks-left ${r.dir === 'l' ? 'on' : ''}`} onClick={() => send({ t: 'dir', d: 'l' })} aria-label="Sola">◀</button>
            <button type="button" class="btn ks-stop" onClick={() => send({ t: 'dir', d: null })} aria-label="Dur">■</button>
            <button type="button" class={`btn ks-right ${r.dir === 'r' ? 'on' : ''}`} onClick={() => send({ t: 'dir', d: 'r' })} aria-label="Sağa">▶</button>
            <button type="button" class={`btn ks-down ${r.dir === 'd' ? 'on' : ''}`} onClick={() => send({ t: 'dir', d: 'd' })} aria-label="Aşağı">▼</button>
          </div>
          <button
            type="button"
            class="btn ks-ability"
            disabled={wallLeft > 0 || stunned}
            onClick={() => send({ t: 'wall' })}
            style={{ '--cd': `${(wallLeft / WALL_COOLDOWN_MS) * 100}%` } as any}
          >
            🧱 Duvar <small>(boşluk)</small>
          </button>
        </div>
      )}
      <p class="bk-legend muted">
        Kendi yarında rakibe değersen yakalarsın, rakip yarıda dikkat et. Ortadaki sütun tarafsız. Bayrağı kendi kenarındaki üsse getir.
      </p>
    </div>
  );
}
