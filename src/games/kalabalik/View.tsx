import { useEffect, useRef, useState } from 'preact/hooks';
import type { PlayerId, VersusViewProps } from '../../core/types';
import { colorOf } from '../../ui/colors';
import { DIRS, at, press, useArenaControls, type Dir } from '../arena/kit';
import { CATCH_COOLDOWN_MS, DWELL, EXPOSED_MS, LEVELS, PLACES, REACH, STEP_MS, W, active, dist, isOpen, isTree, type KalabalikAction, type KalabalikState, type Mine, type News } from './logic';
import './style.css';

const SHIRTS = ['#ef6f6c', '#4cc9f0', '#ffd166', '#7bd389'];
const HATS = ['#2b2d42', '#f4f1de', '#9d4edd'];

/** One passer-by. Everything about the look comes from the shared outfit number. */
function Person({ look }: { look: number }) {
  return (
    <svg viewBox="0 0 24 30" aria-hidden="true">
      <ellipse cx="12" cy="28" rx="7" ry="1.8" fill="#0003" />
      <path d="M5 27v-7a7 7 0 0 1 14 0v7z" fill={SHIRTS[look % SHIRTS.length]} stroke="#0005" stroke-width="0.8" />
      <circle cx="12" cy="9.5" r="5.6" fill="#f2c9a1" stroke="#0005" stroke-width="0.8" />
      <circle cx="10" cy="10" r="0.8" fill="#222" />
      <circle cx="14" cy="10" r="0.8" fill="#222" />
      <path d="M5.4 7.6a6.7 6.7 0 0 1 13.2 0z" fill={HATS[Math.floor(look / SHIRTS.length) % HATS.length]} stroke="#0005" stroke-width="0.6" />
      <rect x="4" y="6.9" width="16" height="1.7" rx="0.85" fill={HATS[Math.floor(look / SHIRTS.length) % HATS.length]} stroke="#0005" stroke-width="0.5" />
    </svg>
  );
}

export function KalabalikView({ state, me, players, send, live, now, secret }: VersusViewProps<KalabalikState, KalabalikAction>) {
  const [, setT] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setT((x) => x + 1), 200);
    return () => clearInterval(t);
  }, []);
  const [aim, setAim] = useState(false);
  const [goal, setGoal] = useState<number | null>(null);
  const board = useRef<HTMLDivElement>(null);
  const mine = secret as Mine | null;
  const t = now();
  const L = LEVELS[state.level];
  const countdown = state.startAt > t ? Math.ceil((state.startAt - t) / 1000) : 0;
  const seated = active(state).includes(me);
  const playing = live && !state.done && seated && !!mine;
  const canAct = playing && !countdown;
  const remaining = state.endAt ? Math.max(0, Math.ceil((state.endAt - t) / 1000)) : null;
  const name = (id: PlayerId | undefined) => (id === me ? 'Sen' : (players.find((p) => p.id === id)?.name ?? '?'));
  const color = (id: PlayerId) => colorOf(players.find((p) => p.id === id)?.color);
  const cooldown = Math.max(0, (state.ready[me] ?? 0) - t);
  const here = mine ? state.pos[mine.c] : -1;

  // The flag you planted disappears once you are there, or in a new body.
  const body = mine?.c;
  useEffect(() => setGoal(null), [body]);
  useEffect(() => {
    if (goal !== null && here === goal) setGoal(null);
  }, [here, goal]);
  useEffect(() => {
    if (!canAct || cooldown > 0) setAim(false);
  }, [canAct, cooldown > 0]);

  const go = (cell: number) => {
    if (!canAct) return;
    setAim(false);
    setGoal(isOpen(state, cell) ? cell : null);
    send({ t: 'go', cell });
  };
  const walkDir = (d: Dir | null) => {
    if (!d || here < 0) return;
    let cell = here;
    for (let i = 0; i < 3; i++) {
      const x = (cell % W) + DIRS[d][0];
      const y = Math.floor(cell / W) + DIRS[d][1];
      if (x < 0 || y < 0 || x >= W || y >= W || !isOpen(state, y * W + x)) break;
      cell = y * W + x;
    }
    if (cell !== here) go(cell);
  };
  const toggleAim = () => canAct && cooldown <= 0 && setAim((a) => !a);
  useArenaControls({ playing: canAct, dir: null, onDir: walkDir, keys: { Space: toggleAim, e: toggleAim } });

  const grab = (c: number) => {
    setAim(false);
    send({ t: 'catch', c });
  };
  const tap = (e: MouseEvent) => {
    const box = board.current?.getBoundingClientRect();
    if (!box || !canAct) return;
    if (aim) {
      // The nearest highlighted person as drawn right now: they move between steps.
      let best = -1;
      let gap = (box.width / W) * 1.1;
      board.current!.querySelectorAll<HTMLElement>('[data-near]').forEach((el) => {
        const r = el.getBoundingClientRect();
        const d = Math.hypot(r.left + r.width / 2 - e.clientX, r.top + r.height / 2 - e.clientY);
        if (d < gap) [gap, best] = [d, Number(el.dataset.near)];
      });
      return best >= 0 ? grab(best) : setAim(false);
    }
    const x = Math.floor(((e.clientX - box.left) / box.width) * W);
    const y = Math.floor(((e.clientY - box.top) / box.height) * W);
    if (x >= 0 && y >= 0 && x < W && y < W) go(y * W + x);
  };

  const exposed = new Map<number, PlayerId>();
  if (!state.done) for (const n of state.news) if (n.kind === 'yanlis' && n.c !== undefined && n.by && t - n.at < EXPOSED_MS) exposed.set(n.c, n.by);
  const who = new Map<number, PlayerId>(Object.entries(state.reveal ?? {}).map(([p, c]) => [c, p]));

  const line = (n: News) => {
    if (n.kind === 'gorev') return n.place === undefined ? '🤫 Bir yerde gizli görev yapıldı' : `🤫 ${PLACES[n.place].icon} ${PLACES[n.place].name} yanında gizli görev yapıldı`;
    if (n.kind === 'yakala') return n.by === me ? `🫳 ${name(n.who)} adlı oyuncuyu yakaladın!` : n.who === me ? `🫳 ${name(n.by)} seni yakaladı!` : `🫳 ${name(n.by)} yakaladı: ${name(n.who)}`;
    if (n.kind === 'yanlis') return n.by === me ? '😳 Yanlış kişiyi tuttun, yerin belli oldu' : `😳 ${name(n.by)} yanlış kişiyi tuttu, yeri belli oldu`;
    return '🎭 Oda sahibi değişti, herkes yeni kılığa girdi';
  };
  const lastCatch = state.news.filter((n) => n.kind === 'yakala' && t - n.at < 3500 && (n.by === me || n.who === me)).pop();

  let status: string;
  if (state.done) status = 'Maskeler düştü! İşte gerçek oyuncular';
  else if (!playing) status = seated ? 'Kılığın hazırlanıyor…' : 'İzliyorsun. Oyuncuları bulabilir misin?';
  else if (countdown) status = 'Parlayan sensin, sadece sen görüyorsun!';
  else if (lastCatch) status = lastCatch.who === me ? '😱 Yakalandın! Yeni kılığına geçtin' : '🎉 Yakaladın! Sen de yeni kılığa geçtin';
  else if (aim) status = 'Kimi yakalayacaksın? Halkalı birine dokun';
  else if (exposed.has(mine!.c)) status = '😳 Yanlış kişi! Herkes seni görüyor';
  else if (mine!.busy) status = `🤫 ${PLACES[mine!.busy.place].icon} Görev sürüyor, kıpırdama…`;
  else status = 'Meydana dokun, yürü. Görevini belli etme';

  const ranked = state.order.slice().sort((a, b) => state.scores[b] - state.scores[a]);
  const near = (c: number) => aim && !!mine && c !== mine.c && dist(state.pos[c], here) <= REACH;
  const size = { width: at(1, W), height: at(1, W) };
  const spot = (cell: number) => ({ left: at(cell % W, W), top: at(Math.floor(cell / W), W) });

  return (
    <div class="ar kls">
      <div class="ar-head">
        <div class={`ar-timer ${remaining !== null && remaining <= 15 ? 'low' : ''}`}>⏱ {remaining ?? '…'}</div>
        <div class="ar-scores">
          {ranked.map((p) => (
            <span key={p} class={`ar-score ${p === me ? 'me' : ''} ${state.gone.includes(p) ? 'gone' : ''}`} style={{ '--pc': color(p) } as any}>
              <span class="ar-chip" /> {name(p)} <b>{state.scores[p]}</b>
            </span>
          ))}
        </div>
      </div>
      <p class={`status kls-status ${lastCatch || aim ? 'mine' : ''}`}>{status}</p>
      <div data-fit ref={board} class={`ar-board kls-board ${aim ? 'aim' : ''}`} onClick={tap as any} role="application" aria-label="Kalabalık meydan">
        {Array.from({ length: W * W }, (_, c) => c)
          .filter(isTree)
          .map((c) => (
            <div key={`t${c}`} class="ar-c kls-tree" style={{ ...spot(c), ...size }}>
              🌳
            </div>
          ))}
        {state.places.map((c, i) => (
          <div key={`p${i}`} class={`ar-c kls-place ${mine?.tasks.includes(i) && !state.done ? 'task' : ''}`} style={{ ...spot(c), ...size }} title={PLACES[i].name}>
            <span>{PLACES[i].icon}</span>
          </div>
        ))}
        {goal !== null && canAct && <div class="ar-c kls-goal" style={{ ...spot(goal), ...size }} />}
        {state.pos.map((cell, c) => {
          const p = who.get(c) ?? exposed.get(c);
          const isMe = mine?.c === c && !state.done;
          return (
            <div
              key={c}
              data-near={near(c) ? c : undefined}
              class={`ar-c kls-person ${isMe ? 'me' : ''} ${near(c) ? 'near' : ''} ${p ? 'known' : ''} ${state.done && !p ? 'extra' : ''}`}
              style={{ ...spot(cell), ...size, zIndex: 10 + Math.floor(cell / W) + (isMe || p ? 20 : 0), '--pc': p ? color(p) : '#fff', transitionDuration: `${STEP_MS}ms` } as any}
            >
              <Person look={state.looks[c]} />
              {p && <b class="kls-name">{name(p)}</b>}
              {isMe && !p && <b class="kls-you">▼</b>}
            </div>
          );
        })}
        {countdown > 0 && <div class="kls-count">{countdown}</div>}
      </div>
      {playing && (
        <div class="kls-controls" data-fit-end>
          <div class="kls-tasks" role="group" aria-label="Gizli görevlerin">
            {mine!.tasks.map((k) => {
              const busy = mine!.busy?.place === k ? mine!.busy : null;
              const done = busy ? Math.min(100, Math.max(0, 100 - ((busy.until - t) / (DWELL * STEP_MS)) * 100)) : 0;
              return (
                <button key={k} type="button" class={`btn kls-task ${busy ? 'busy' : ''}`} disabled={!canAct} {...press(() => go(state.places[k]))} style={{ '--done': `${done}%` } as any}>
                  <span>{PLACES[k].icon}</span>
                  <small>{PLACES[k].name}</small>
                </button>
              );
            })}
          </div>
          <button type="button" class={`btn kls-catch ${aim ? 'primary' : ''}`} disabled={!canAct || cooldown > 0} {...press(toggleAim)} style={{ '--cd': `${(cooldown / CATCH_COOLDOWN_MS) * 100}%` } as any}>
            {cooldown > 0 ? `⏳ ${Math.ceil(cooldown / 1000)}` : aim ? '✕ Vazgeç' : '🫳 Yakala'}
          </button>
        </div>
      )}
      <ul class="kls-news" aria-live="polite">
        {state.news
          .slice(-3)
          .reverse()
          .map((n) => (
            <li key={n.id}>{line(n)}</li>
          ))}
      </ul>
      <p class="hint">
        Görev: yanına git, 3 saniye dur (+2). Yakala: {REACH} kare yakınındaki bir oyuncuyu bul (+3, o −2). Yanlış kişi −1 ve yerin belli olur.
        {!L.tellsPlace && ' Bu seviyede herkes aynı giyinir, görevin yeri duyurulmaz.'}
      </p>
    </div>
  );
}
