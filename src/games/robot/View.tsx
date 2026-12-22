import { useEffect, useRef, useState } from 'preact/hooks';
import type { PlayerId, VersusViewProps } from '../../core/types';
import { colorOf } from '../../ui/colors';
import {
  CMDS,
  LEVELS,
  MAX_LASERS,
  ROUNDS,
  SHOW_TAIL_MS,
  STAR_VALUE,
  STEP_SHOW_MS,
  active,
  cell,
  execute,
  turnOrder,
  type Bot,
  type Cmd,
  type Gem,
  type RobotAction,
  type RobotEvent,
  type RobotState,
  type Shot,
} from './logic';
import './style.css';

export const CMD_INFO: Record<Cmd, { icon: string; name: string }> = {
  f1: { icon: '⬆', name: 'İleri' },
  f2: { icon: '⏫', name: '2 İleri' },
  b1: { icon: '⬇', name: 'Geri' },
  tl: { icon: '↺', name: 'Sola dön' },
  tr: { icon: '↻', name: 'Sağa dön' },
  ut: { icon: '🔄', name: 'Geri dön' },
  lz: { icon: '🔫', name: 'Lazer' },
  w: { icon: '⏸', name: 'Bekle' },
};

type Slots = (Cmd | null)[];

export function RobotView({ state, me, players, send, live, now, secret }: VersusViewProps<RobotState, RobotAction>) {
  const [, setT] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setT((x) => x + 1), 150);
    return () => clearInterval(t);
  }, []);
  const t = now();
  const len = LEVELS[state.level].len;
  const playing = live && active(state).includes(me);
  const planning = state.phase === 'plan';
  const roundKey = `${state.epoch}:${state.round}`;
  const sealed = (secret as { cmds?: Cmd[] } | null)?.cmds ?? null;

  // Local draft of my program for this round.
  const [draft, setDraft] = useState<{ key: string; slots: Slots; sent: string | null }>({
    key: roundKey,
    slots: sealed ? sealed.slice() : Array(len).fill(null),
    sent: sealed ? sealed.join() : null,
  });
  const cur =
    draft.key === roundKey
      ? draft
      : { key: roundKey, slots: sealed ? sealed.slice() : (Array(len).fill(null) as Slots), sent: sealed ? sealed.join() : null };
  if (cur !== draft) setDraft(cur);
  const slots = cur.slots;
  const full = slots.every((c) => c !== null);
  const iAmReady = state.ready.includes(me);
  const sentNow = iAmReady && full && cur.sent === slots.join();
  const lasers = slots.filter((c) => c === 'lz').length;
  const canEdit = playing && planning;

  const put = (c: Cmd) => {
    if (!canEdit) return;
    if (c === 'lz' && lasers >= MAX_LASERS) return;
    const i = slots.indexOf(null);
    if (i < 0) return;
    const next = slots.slice();
    next[i] = c;
    setDraft({ ...cur, slots: next });
  };
  const clearAt = (i: number) => {
    if (!canEdit) return;
    const next = slots.slice();
    next[i] = null;
    // Keep the program packed: later commands move up.
    const packed = [...next.filter((c) => c !== null), ...next.filter((c) => c === null)] as Slots;
    setDraft({ ...cur, slots: packed });
  };
  const undo = () => {
    const filled = slots.filter((c) => c !== null).length;
    if (filled) clearAt(filled - 1);
  };
  const submit = () => {
    if (!canEdit || !full) return;
    send({ t: 'prog', cmds: slots as Cmd[] });
    setDraft({ ...cur, sent: slots.join() });
  };

  const ref = useRef({ put, undo, submit });
  ref.current = { put, undo, submit };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const tg = e.target as HTMLElement | null;
      if (tg && (tg.tagName === 'INPUT' || tg.tagName === 'TEXTAREA')) return;
      const n = Number(e.key);
      if (Number.isInteger(n) && n >= 1 && n <= CMDS.length) {
        e.preventDefault();
        ref.current.put(CMDS[n - 1]);
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        ref.current.undo();
      } else if (e.key === 'Enter') {
        ref.current.submit();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const name = (id: PlayerId) => (id === me ? 'Sen' : (players.find((p) => p.id === id)?.name ?? '?'));
  const color = (id: PlayerId) => colorOf(players.find((p) => p.id === id)?.color);
  const initial = (id: PlayerId) => (players.find((p) => p.id === id)?.name ?? '?').slice(0, 1).toLocaleUpperCase('tr');

  // What the board shows: the live state while planning, the replay while it runs.
  const rp = state.phase !== 'plan' ? state.replay : null;
  let bots: Record<PlayerId, Bot> = state.bots;
  let gems: Gem[] = state.gems;
  let frameNo = -1;
  let events: RobotEvent[] = [];
  let shots: Shot[] = [];
  if (rp && state.phase === 'show') {
    const showStart = state.phaseEnd - (rp.frames.length * STEP_SHOW_MS + SHOW_TAIL_MS);
    frameNo = Math.min(rp.frames.length - 1, Math.floor((t - showStart - 300) / STEP_SHOW_MS));
    if (frameNo < 0) {
      bots = rp.start;
      gems = rp.gems;
    } else {
      const f = rp.frames[frameNo];
      bots = f.bots;
      events = f.events;
      shots = t - showStart - 300 - frameNo * STEP_SHOW_MS < 600 ? f.shots : [];
      const taken = new Set(
        rp.frames
          .slice(0, frameNo + 1)
          .flatMap((fr) => fr.events)
          .filter((e): e is Extract<RobotEvent, { k: 'gem' }> => e.k === 'gem')
          .map((e) => `${e.x},${e.y}`),
      );
      gems = rp.gems.filter((g) => !taken.has(`${g.x},${g.y}`));
    }
  }

  // Path preview of my own program, as if nobody else moved.
  let preview: { x: number; y: number; n: number; fell: boolean }[] = [];
  if (canEdit && state.bots[me] && slots.some((c) => c !== null)) {
    const cmds = slots.map((c) => c ?? 'w');
    const run = execute(state, { [me]: state.bots[me] }, [me], { [me]: cmds }, len);
    let last = `${state.bots[me].x},${state.bots[me].y}`;
    run.frames.forEach((f, i) => {
      if (slots[i] === null) return;
      const b = f.bots[me];
      const fell = f.events.some((e) => e.k === 'fall');
      const key = `${b.x},${b.y}`;
      if (fell || key !== last) preview.push({ x: b.x, y: b.y, n: i + 1, fell });
      last = key;
    });
    const firstFall = preview.findIndex((p) => p.fell);
    if (firstFall >= 0) preview = preview.slice(0, firstFall + 1);
  }

  const N = state.size;
  const pos = (x: number, y: number) => ({ left: `${(x * 100) / N}%`, top: `${(y * 100) / N}%`, width: `${100 / N}%`, height: `${100 / N}%` });

  const tiles = [];
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const c = cell(state, x, y);
      if (c === '#') tiles.push(<div key={`t${x},${y}`} class="rb-rock" style={pos(x, y)} />);
      else if (c === 'o') tiles.push(<div key={`t${x},${y}`} class="rb-pit" style={pos(x, y)} title="Çukur" />);
    }

  const remaining = state.phaseEnd ? Math.max(0, Math.ceil((state.phaseEnd - t) / 1000)) : null;
  const ranked = state.order.slice().sort((a, b) => state.bots[b].score - state.bots[a].score);
  const order = turnOrder(state);
  const waiting = active(state).filter((p) => !state.ready.includes(p));

  let status: string;
  if (state.phase === 'over') status = 'Oyun bitti!';
  else if (state.phase === 'show') status = frameNo < 0 ? 'Programlar açılıyor…' : `${frameNo + 1}. adım`;
  else if (!playing) status = `İzliyorsun · ${state.ready.length}/${active(state).length} robot hazır`;
  else if (sentNow)
    status = waiting.length === 1 ? `Programın gönderildi · ${name(waiting[0])} bekleniyor` : `Programın gönderildi · ${waiting.length} kişi bekleniyor`;
  else if (full) status = 'Program hazır: gönder (Enter)';
  else status = `Robotuna ${len} komut yaz (${slots.filter((c) => c !== null).length}/${len})`;

  const eventText = (e: RobotEvent): string | null => {
    if (e.k === 'gem') return `${name(e.who)} ${e.v === STAR_VALUE ? '🌟' : '💎'} +${e.v}`;
    if (e.k === 'fall') return e.by ? `💥 ${name(e.by)}, ${name(e.who)} robotunu düşürdü! (+2 / −${e.lost})` : `💥 ${name(e.who)} düştü (−${e.lost})`;
    if (e.k === 'shot') return e.who ? `🔫 ${name(e.by)} → ${name(e.who)}${e.stole ? ' (1 💎 çaldı)' : ''}` : null;
    return null;
  };

  return (
    <div class="robot">
      <div class="rb-head">
        <div class="rb-round">
          Tur {Math.min(state.round, ROUNDS)}/{ROUNDS}
        </div>
        {planning && <div class={`rb-timer ${remaining !== null && remaining <= 10 ? 'low' : ''}`}>⏱ {remaining ?? '…'}</div>}
        <div class="rb-scores">
          {ranked.map((p) => (
            <span
              key={p}
              class={`rb-score ${p === me ? 'me' : ''} ${state.gone.includes(p) ? 'gone' : ''}`}
              style={{ '--pc': color(p) } as any}
              title={planning ? (state.ready.includes(p) ? 'Hazır' : 'Program yazıyor') : undefined}
            >
              <span class="rb-chip" /> {name(p)} <b>{state.bots[p].score}</b>
              {planning && !state.gone.includes(p) && <i>{state.ready.includes(p) ? '✓' : '…'}</i>}
            </span>
          ))}
        </div>
      </div>

      <p class={`status ${canEdit && !sentNow ? 'mine' : ''}`} aria-live="polite">
        {status}
      </p>

      <div data-fit class="rb-board" role="img" aria-label="Robot arenası" style={{ backgroundSize: `${200 / N}% ${200 / N}%` }}>
        {tiles}
        {gems.map((g) => (
          <div key={`g${g.x},${g.y}`} class={`rb-gem ${g.v === STAR_VALUE ? 'star' : ''}`} style={pos(g.x, g.y)}>
            {g.v === STAR_VALUE ? '🌟' : '💎'}
          </div>
        ))}
        {preview.map((p) => (
          <div key={`p${p.n}`} class={`rb-path ${p.fell ? 'fell' : ''}`} style={{ ...pos(p.x, p.y), '--pc': color(me) } as any}>
            <span>{p.fell ? '☠' : p.n}</span>
          </div>
        ))}
        {shots.map((s, i) => {
          const x1 = Math.min(s.x1, s.x2);
          const y1 = Math.min(s.y1, s.y2);
          const w = Math.abs(s.x2 - s.x1);
          const h = Math.abs(s.y2 - s.y1);
          return (
            <div
              key={`s${i}`}
              class={`rb-laser ${h ? 'v' : 'h'}`}
              style={{
                left: `${((x1 + 0.5) * 100) / N}%`,
                top: `${((y1 + 0.5) * 100) / N}%`,
                width: h ? '4px' : `${(w * 100) / N}%`,
                height: h ? `${(h * 100) / N}%` : '4px',
                '--pc': color(s.by),
              } as any}
            />
          );
        })}
        {active(state).map((p) => {
          const b = bots[p];
          if (!b || b.down) return null;
          return (
            <div key={`b${p}`} class={`rb-bot ${p === me ? 'me' : ''}`} style={{ ...pos(b.x, b.y), '--pc': color(p) } as any} title={name(p)}>
              <span class="rb-body">
                <b class="rb-label">{initial(p)}</b>
              </span>
              <span class="rb-face" style={{ transform: `rotate(${b.dir * 90}deg)` }}>
                <i />
              </span>
            </div>
          );
        })}
      </div>

      {state.phase === 'show' && (
        <div class="rb-events" aria-live="polite">
          {events.map((e) => eventText(e)).filter(Boolean).map((txt, i) => (
            <span key={i}>{txt}</span>
          ))}
        </div>
      )}

      {canEdit && (
        <div class="rb-editor">
          <div class="rb-slots" role="group" aria-label="Programın. Bir komuta dokunursan silinir.">
            {slots.map((c, i) => (
              <button
                key={i}
                type="button"
                class={`rb-slot ${c ? 'filled' : ''}`}
                style={{ '--pc': color(me) } as any}
                onClick={() => clearAt(i)}
                aria-label={c ? `${i + 1}. komut: ${CMD_INFO[c].name}, silmek için dokun` : `${i + 1}. komut boş`}
              >
                <small>{i + 1}</small>
                {c ? CMD_INFO[c].icon : ''}
              </button>
            ))}
            <button type="button" class={`btn primary rb-send ${sentNow ? 'sent' : ''}`} disabled={!full || sentNow} onClick={submit}>
              {sentNow ? '✓ Gönderildi' : iAmReady ? 'Güncelle' : 'Gönder'}
            </button>
          </div>
          <div data-fit-end class="rb-palette" role="group" aria-label="Komutlar. Klavyede 1-8, silmek için geri tuşu.">
            {CMDS.map((c, i) => (
              <button
                key={c}
                type="button"
                class="btn rb-cmd"
                disabled={full || (c === 'lz' && lasers >= MAX_LASERS)}
                onClick={() => put(c)}
              >
                <span class="rb-ci">{CMD_INFO[c].icon}</span>
                <span class="rb-cn">{CMD_INFO[c].name}</span>
                <small class="rb-key">{i + 1}</small>
              </button>
            ))}
          </div>
          <p class="rb-hint muted">
            Bu tur ilk oynayan: <b>{name(order[0])}</b>. Noktalar robotunun, kimse kıpırdamazsa gideceği yolu gösterir.
          </p>
        </div>
      )}

      {rp && state.phase !== 'plan' && (
        <details class="rb-programs" open={state.phase === 'show'}>
          <summary>{rp.round}. turun programları (oynama sırasıyla)</summary>
          <ul>
            {rp.order.map((p) => (
              <li key={p} style={{ '--pc': color(p) } as any}>
                <span class="rb-chip" /> <span class="rb-pn">{name(p)}</span>
                {rp.programs[p].map((c, i) => (
                  <span key={i} class={`rb-mini ${i === frameNo ? 'now' : ''}`} title={CMD_INFO[c].name}>
                    {CMD_INFO[c].icon}
                  </span>
                ))}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
