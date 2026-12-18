import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { Player, PlayerId, VersusViewProps } from '../../core/types';
import { colorOf } from '../../ui/colors';
import {
  COLORS,
  ERASER,
  H,
  MAX_CHUNK,
  MAX_TEXT,
  SIZES,
  W,
  totalTurns,
  type ChatLine,
  type KaralaAction,
  type KaralaState,
  type Stroke,
} from './logic';
import './style.css';

/** Drawing goes out in pieces this often (each piece is a realtime message for every player). */
const FLUSH_MS = 250;
const MIN_STEP = 3;

function paint(canvas: HTMLCanvasElement, strokes: Stroke[]) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const k = canvas.width / W;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const s of strokes) {
    const p = s.p;
    if (p.length < 2) continue;
    ctx.strokeStyle = ctx.fillStyle = COLORS[s.c] ?? '#000';
    const width = (SIZES[s.w] ?? SIZES[0]) * k;
    if (p.length === 2) {
      ctx.beginPath();
      ctx.arc(p[0] * k, p[1] * k, width / 2, 0, Math.PI * 2);
      ctx.fill();
      continue;
    }
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(p[0] * k, p[1] * k);
    // Smooth the line through midpoints.
    for (let i = 2; i < p.length - 2; i += 2) {
      const mx = (p[i] + p[i + 2]) / 2;
      const my = (p[i + 1] + p[i + 3]) / 2;
      ctx.quadraticCurveTo(p[i] * k, p[i + 1] * k, mx * k, my * k);
    }
    ctx.lineTo(p[p.length - 2] * k, p[p.length - 1] * k);
    ctx.stroke();
  }
}

interface BoardProps {
  strokes: Stroke[];
  canDraw: boolean;
  /** Resets the drawer's local strokes (new turn). */
  turnKey: string;
  color: number;
  size: number;
  send: (a: KaralaAction) => void;
}

/** The drawing surface. The drawer sees their own lines at once; others follow the shared state. */
function Board({ strokes, canDraw, turnKey, color, size, send }: BoardProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const current = useRef<Stroke | null>(null);
  const unacked = useRef<Stroke[]>([]);
  const pending = useRef<number[]>([]);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const lastId = useRef(0);
  const frame = useRef(0);
  const strokesRef = useRef(strokes);
  strokesRef.current = strokes;

  const visible = (): Stroke[] => {
    const shared = strokesRef.current;
    // Forget local strokes once the host has them in full.
    unacked.current = unacked.current.filter((u) => {
      const s = shared.find((x) => x.id === u.id);
      return !s || s.p.length < u.p.length;
    });
    const local = [...unacked.current, ...(current.current ? [current.current] : [])];
    if (local.length === 0) return shared;
    const ids = new Set(local.map((s) => s.id));
    return [...shared.filter((s) => !ids.has(s.id)), ...local].sort((a, b) => a.id - b.id);
  };

  const redraw = () => {
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => canvas.current && paint(canvas.current, visible()));
  };

  useEffect(() => {
    current.current = null;
    unacked.current = [];
    pending.current = [];
    clearTimeout(timer.current);
  }, [turnKey]);

  useLayoutEffect(() => {
    const c = canvas.current;
    const box = wrap.current;
    if (!c || !box) return;
    const fit = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = Math.max(1, Math.round(box.clientWidth * dpr));
      if (c.width !== w) {
        c.width = w;
        c.height = Math.round((w * H) / W);
      }
      paint(c, visible());
    };
    fit();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(fit) : null;
    ro?.observe(box);
    return () => ro?.disconnect();
  }, []);

  useEffect(redraw, [strokes, turnKey]);
  useEffect(() => () => {
    clearTimeout(timer.current);
    cancelAnimationFrame(frame.current);
  }, []);

  const flush = () => {
    clearTimeout(timer.current);
    timer.current = undefined;
    const s = current.current ?? unacked.current[unacked.current.length - 1];
    while (pending.current.length && s) {
      const chunk = pending.current.splice(0, MAX_CHUNK);
      send({ t: 'draw', id: s.id, c: s.c, w: s.w, p: chunk });
    }
  };

  const schedule = () => {
    if (timer.current === undefined) timer.current = setTimeout(flush, FLUSH_MS);
  };

  const toPoint = (e: PointerEvent): [number, number] => {
    const r = canvas.current!.getBoundingClientRect();
    const x = Math.round(((e.clientX - r.left) / r.width) * W);
    const y = Math.round(((e.clientY - r.top) / r.height) * H);
    return [Math.max(0, Math.min(W, x)), Math.max(0, Math.min(H, y))];
  };

  const onDown = (e: PointerEvent) => {
    if (!canDraw || e.button > 0) return;
    e.preventDefault();
    canvas.current?.setPointerCapture(e.pointerId);
    if (current.current) end();
    const maxShared = strokesRef.current.reduce((m, s) => Math.max(m, s.id), 0);
    const maxLocal = unacked.current.reduce((m, s) => Math.max(m, s.id), 0);
    const id = Math.max(lastId.current, maxShared, maxLocal) + 1;
    lastId.current = id;
    const [x, y] = toPoint(e);
    current.current = { id, c: color, w: size, p: [x, y] };
    pending.current = [x, y];
    schedule();
    redraw();
  };

  const onMove = (e: PointerEvent) => {
    const s = current.current;
    if (!s) return;
    const events = (e as PointerEvent & { getCoalescedEvents?: () => PointerEvent[] }).getCoalescedEvents?.() ?? [e];
    for (const ev of events.length ? events : [e]) {
      const [x, y] = toPoint(ev);
      const lx = s.p[s.p.length - 2];
      const ly = s.p[s.p.length - 1];
      if (Math.hypot(x - lx, y - ly) < MIN_STEP) continue;
      s.p.push(x, y);
      pending.current.push(x, y);
    }
    schedule();
    redraw();
  };

  const end = () => {
    const s = current.current;
    if (!s) return;
    flush();
    unacked.current.push(s);
    current.current = null;
    redraw();
  };

  return (
    <div class={`kb-board ${canDraw ? 'drawing' : ''}`} ref={wrap}>
      <canvas
        ref={canvas}
        onPointerDown={onDown as any}
        onPointerMove={onMove as any}
        onPointerUp={end}
        onPointerCancel={end}
        aria-label={canDraw ? 'Çizim alanı' : 'Çizim'}
      />
    </div>
  );
}

function Chat({ lines, players, me, canSay, guessing, send }: {
  lines: ChatLine[];
  players: Player[];
  me: PlayerId;
  canSay: boolean;
  guessing: boolean;
  send: (a: KaralaAction) => void;
}) {
  const [text, setText] = useState('');
  const box = useRef<HTMLOListElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const lastN = lines[lines.length - 1]?.n ?? 0;
  useEffect(() => {
    const b = box.current;
    if (b) b.scrollTop = b.scrollHeight;
  }, [lastN]);
  useEffect(() => {
    if (canSay && guessing) input.current?.focus({ preventScroll: true });
  }, [canSay, guessing]);

  const nameOf = (id: PlayerId | null) => (id === me ? 'Sen' : (players.find((p) => p.id === id)?.name ?? '?'));
  const colorFor = (id: PlayerId | null) => colorOf(players.find((p) => p.id === id)?.color);
  const submit = (e: Event) => {
    e.preventDefault();
    const t = text.trim();
    if (!t || !canSay) return;
    send({ t: 'say', text: t });
    setText('');
  };

  return (
    <div class="kb-chat">
      <ol ref={box} aria-live="polite">
        {lines.length === 0 && <li class="info">Tahminler burada görünecek.</li>}
        {lines.map((l) => (
          <li key={l.n} class={l.kind}>
            {l.kind === 'info' ? (
              <>
                {l.by && <b style={{ color: colorFor(l.by) }}>{nameOf(l.by)} </b>}
                {l.text}
              </>
            ) : l.kind === 'hit' ? (
              <>
                ✅ <b style={{ color: colorFor(l.by) }}>{nameOf(l.by)}</b> bildi!
              </>
            ) : l.kind === 'close' ? (
              <>
                🔥 <b style={{ color: colorFor(l.by) }}>{nameOf(l.by)}</b> çok yaklaştı!
              </>
            ) : (
              <>
                <b style={{ color: colorFor(l.by) }}>{nameOf(l.by)}:</b> {l.text}
              </>
            )}
          </li>
        ))}
      </ol>
      <form onSubmit={submit}>
        <input
          ref={input}
          value={text}
          maxLength={MAX_TEXT}
          disabled={!canSay}
          placeholder={canSay ? (guessing ? 'Tahminini yaz, Enter…' : 'Sohbet et…') : 'Şu an yazamazsın'}
          onInput={(e) => setText((e.target as HTMLInputElement).value)}
          aria-label={guessing ? 'Tahmin' : 'Sohbet'}
          autocomplete="off"
          enterkeyhint="send"
        />
        <button class="btn small primary" type="submit" disabled={!canSay || !text.trim()}>
          Gönder
        </button>
      </form>
    </div>
  );
}

function Hint({ mask, word }: { mask: string; word: string | null }) {
  const shown = word ?? mask;
  const letters = [...mask].filter((c) => c !== ' ' && c !== '-').length;
  return (
    <div class="kb-hint" aria-label={word ? `Kelimen: ${word}` : `${letters} harfli kelime`}>
      {[...shown].map((ch, i) => (
        <span key={i} class={ch === ' ' ? 'gap' : ch === '_' ? 'blank' : 'open'}>
          {ch === '_' ? '' : ch}
        </span>
      ))}
      <small>{letters}</small>
    </div>
  );
}

export function KaralaView({ state, me, players, send, live, now, secret }: VersusViewProps<KaralaState, KaralaAction>) {
  const [, setT] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setT((x) => x + 1), 250);
    return () => clearInterval(t);
  }, []);
  const [color, setColor] = useState(0);
  const [size, setSize] = useState(1);

  const priv = (secret ?? null) as { choices?: string[]; word?: string } | null;
  const playing = state.order.includes(me) && !state.gone.includes(me);
  const iDraw = playing && state.drawer === me;
  const remaining = state.phaseEnd ? Math.max(0, Math.ceil((state.phaseEnd - now()) / 1000)) : null;
  const nameOf = (id: PlayerId) => (id === me ? 'Sen' : (players.find((p) => p.id === id)?.name ?? '?'));
  const drawerName = nameOf(state.drawer);
  const turnKey = `${state.turn}:${state.epoch}`;
  const canDraw = live && iDraw && state.phase === 'draw';
  const guessing = state.phase === 'draw' && playing && !iDraw && !state.guessed.includes(me);
  const canSay = live && playing && (state.phase !== 'draw' || guessing);
  const lap = Math.min(state.laps, Math.floor(state.turn / state.order.length) + 1);

  // Shortcuts for the drawer: Ctrl+Z undo.
  useEffect(() => {
    if (!canDraw) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        send({ t: 'undo' });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [canDraw]);

  let status: string;
  if (state.phase === 'over') status = 'Oyun bitti!';
  else if (state.phase === 'choose') status = iDraw ? 'Çizeceğin kelimeyi seç' : `${drawerName} kelime seçiyor…`;
  else if (state.phase === 'reveal') status = `Kelime: ${state.lastWord ?? '?'}`;
  else if (iDraw) status = 'Çiz! Harf ve rakam yazmak yok.';
  else if (!playing) status = `İzliyorsun · ${drawerName} çiziyor`;
  else if (state.guessed.includes(me)) status = 'Bildin! Diğerlerini bekle.';
  else status = `${drawerName} çiziyor, tahmin et!`;

  const ranked = state.order.slice().sort((a, b) => state.scores[b] + (state.phase === 'draw' ? (state.gains[b] ?? 0) : 0) - (state.scores[a] + (state.phase === 'draw' ? (state.gains[a] ?? 0) : 0)));
  const gainsList = Object.entries(state.gains).sort((a, b) => b[1] - a[1]);

  return (
    <div class="kb">
      <div class="kb-top">
        <div class={`kb-timer ${remaining !== null && remaining <= 10 && state.phase === 'draw' ? 'low' : ''}`} title="Kalan süre">
          {state.phase === 'over' ? '🏁' : (remaining ?? '…')}
        </div>
        <div class="kb-mid">
          {state.phase === 'draw' ? (
            <Hint mask={state.mask} word={iDraw ? (priv?.word ?? null) : null} />
          ) : (
            <p class="kb-status">{status}</p>
          )}
          <small class="muted">
            {state.phase === 'over'
              ? `${totalTurns(state)} çizim tamamlandı`
              : `El ${lap}/${state.laps} · Çizim ${state.turn + 1}/${totalTurns(state)} · Çizen: ${drawerName}`}
          </small>
        </div>
      </div>
      {state.phase === 'draw' && <p class={`status ${guessing ? 'mine' : ''}`}>{status}</p>}

      <div class="kb-main">
        <div class="kb-left">
          <div class="kb-stage">
            <Board strokes={state.strokes} canDraw={canDraw} turnKey={turnKey} color={color} size={size} send={send} />
            {state.phase === 'choose' && (
              <div class="kb-overlay">
                {iDraw && priv?.choices ? (
                  <>
                    <h3>Bir kelime seç</h3>
                    <div class="kb-choices">
                      {priv.choices.map((w, i) => (
                        <button key={w} class="btn" type="button" disabled={!live} onClick={() => send({ t: 'pick', i })}>
                          {w}
                        </button>
                      ))}
                    </div>
                    <p class="hint">Seçmezsen ilki seçilir.</p>
                  </>
                ) : (
                  <h3>✏️ {drawerName} kelime seçiyor…</h3>
                )}
              </div>
            )}
            {state.phase === 'reveal' && (
              <div class="kb-overlay">
                <p class="muted">Kelime</p>
                <h2 class="kb-word">{state.lastWord ?? '?'}</h2>
                <ul class="kb-gains">
                  {gainsList.length === 0 && <li class="muted">Bu çizimde kimse puan alamadı.</li>}
                  {gainsList.map(([id, pts]) => (
                    <li key={id}>
                      <span class="dot" style={{ background: colorOf(players.find((p) => p.id === id)?.color) }} />
                      {nameOf(id)} {id === state.drawer && '✏️'} <b>+{pts}</b>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
          {iDraw && state.phase === 'draw' && (
            <div class="kb-tools" role="toolbar" aria-label="Çizim araçları">
              <div class="kb-colors">
                {COLORS.map((c, i) => (
                  <button
                    key={c}
                    type="button"
                    class={`kb-color ${color === i ? 'on' : ''} ${i === ERASER ? 'eraser' : ''}`}
                    style={{ background: c }}
                    onClick={() => setColor(i)}
                    aria-label={i === ERASER ? 'Silgi' : `Renk ${i + 1}`}
                    title={i === ERASER ? 'Silgi (beyaz)' : undefined}
                  >
                    {i === ERASER ? '🧽' : ''}
                  </button>
                ))}
              </div>
              <div class="kb-sizes">
                {SIZES.map((s, i) => (
                  <button key={s} type="button" class={`kb-size ${size === i ? 'on' : ''}`} onClick={() => setSize(i)} aria-label={`Kalınlık ${i + 1}`}>
                    <span style={{ width: `${s / 1.6 + 3}px`, height: `${s / 1.6 + 3}px`, background: COLORS[color] }} />
                  </button>
                ))}
              </div>
              <button class="btn small" type="button" onClick={() => send({ t: 'undo' })} disabled={state.strokes.length === 0} title="Geri al (Ctrl+Z)">
                ↶ Geri al
              </button>
              <button class="btn small ghost" type="button" onClick={() => send({ t: 'clear' })} disabled={state.strokes.length === 0}>
                🗑 Temizle
              </button>
            </div>
          )}
        </div>

        <div class="kb-side">
          <ol class="kb-scores">
            {ranked.map((id) => {
              const p = players.find((x) => x.id === id);
              const gone = state.gone.includes(id);
              const gain = state.gains[id];
              return (
                <li key={id} class={`${id === me ? 'me' : ''} ${gone || (p && !p.connected) ? 'away' : ''} ${state.guessed.includes(id) ? 'hit' : ''}`}>
                  <span class="dot" style={{ background: colorOf(p?.color) }} />
                  <span class="pname">
                    {p?.name ?? '?'}
                    {id === me && <em> (sen)</em>}
                  </span>
                  {id === state.drawer && state.phase !== 'over' && <span title="Çizen">✏️</span>}
                  {state.guessed.includes(id) && state.phase === 'draw' && <span title="Bildi">✅</span>}
                  {gain && state.phase !== 'over' ? <span class="kb-gain">+{gain}</span> : null}
                  <b>{state.scores[id] + (state.phase === 'draw' ? (gain ?? 0) : 0)}</b>
                </li>
              );
            })}
          </ol>
          <Chat lines={state.chat} players={players} me={me} canSay={canSay} guessing={guessing} send={send} />
        </div>
      </div>
    </div>
  );
}
