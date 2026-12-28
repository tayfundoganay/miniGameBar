import { useEffect, useRef, useState } from 'preact/hooks';
import type { PlayerId, VersusViewProps } from '../../core/types';
import { colorOf } from '../../ui/colors';
import { press } from '../arena/kit';
import { MIN_WORD, active, cellsOf, isWord, openWord, type KelimeAction, type KelimeState } from './logic';
import './style.css';

const upper = (w: string) => w.toLocaleUpperCase('tr');
/** Keys without Turkish letters still work: "s" picks "ş" when there is no "s". */
const NEAR: Record<string, string> = { c: 'ç', g: 'ğ', i: 'ı', ı: 'i', o: 'ö', s: 'ş', u: 'ü' };

type Tone = 'good' | 'bonus' | 'bad';

/** Place of a letter on the ring, in percent. */
function spot(i: number, n: number): [number, number] {
  const a = (i / n) * 2 * Math.PI - Math.PI / 2;
  return [50 + 36 * Math.cos(a), 50 + 36 * Math.sin(a)];
}

export function KelimeView({ state, me, players, send, live, now }: VersusViewProps<KelimeState, KelimeAction>) {
  const [, setT] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setT((x) => x + 1), 250);
    return () => clearInterval(t);
  }, []);

  const name = (id: PlayerId) => (id === me ? 'Sen' : (players.find((p) => p.id === id)?.name ?? '?'));
  const color = (id: PlayerId) => colorOf(players.find((p) => p.id === id)?.color);
  const playing = live && active(state).includes(me) && state.phase === 'play';
  const board = `${state.round}:${state.letters}`;
  const n = state.letters.length;

  /** Letters by place on the ring; 🔀 changes only this player's ring. */
  const [mix, setMix] = useState<{ board: string; order: number[] }>({ board: '', order: [] });
  const order = mix.board === board ? mix.order : [...state.letters].map((_, i) => i);
  /** Chosen letters, as indexes into state.letters. */
  const [path, setPathState] = useState<number[]>([]);
  const pathNow = useRef<number[]>([]);
  const setPath = (p: number[]) => {
    pathNow.current = p;
    setPathState(p);
  };
  const drag = useRef<{ id: number; moved: boolean } | null>(null);
  const [finger, setFinger] = useState<[number, number] | null>(null);
  const ring = useRef<HTMLDivElement>(null);
  const [flash, setFlash] = useState<{ id: number; text: string; tone: Tone } | null>(null);
  const say = (text: string, tone: Tone) => setFlash((f) => ({ id: (f?.id ?? 0) + 1, text, tone }));

  const clear = () => {
    drag.current = null;
    setFinger(null);
    setPath([]);
  };
  useEffect(clear, [board, playing]);
  useEffect(() => setFlash(null), [board]);
  useEffect(() => {
    if (!flash) return;
    const t = setTimeout(() => setFlash(null), 1800);
    return () => clearTimeout(t);
  }, [flash?.id]);

  // The host's answer to my last word.
  const reply = state.reply[me];
  const seen = useRef(reply?.n ?? 0);
  useEffect(() => {
    if (!reply || reply.n === seen.current) return;
    seen.current = reply.n;
    const w = upper(reply.word);
    if (reply.kind === 'grid') say(`${w} +${reply.points}`, 'good');
    else if (reply.kind === 'bonus') say(`${w} ek kelime +${reply.points}`, 'bonus');
    else say(reply.kind === 'taken' ? `${w} az önce bulundu` : `${w} sözlükte yok`, 'bad');
  }, [reply?.n]);

  const submit = () => {
    const word = pathNow.current.map((i) => state.letters[i]).join('');
    clear();
    if (!playing || !word) return;
    if (word.length < MIN_WORD) return say(`En az ${MIN_WORD} harf`, 'bad');
    const slot = state.slots.findIndex((_, i) => state.owner[i] && openWord(state, i) === word);
    const owner = slot >= 0 ? state.owner[slot] : state.bonus.find((b) => b.word === word)?.by;
    if (owner) return say(`${upper(word)} bulundu (${name(owner)})`, 'bad');
    if (!isWord(word)) return say(`${upper(word)} sözlükte yok`, 'bad');
    send({ t: 'word', w: word });
  };

  const shuffleRing = () => {
    const next = order.slice();
    for (let i = next.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [next[i], next[j]] = [next[j], next[i]];
    }
    if (next.join() === order.join()) next.push(next.shift()!);
    setMix({ board, order: next });
  };

  /* Ring: slide over the letters, or tap them one by one and press ✓. */
  const locate = (e: PointerEvent): { at: [number, number]; letter: number } => {
    const r = ring.current!.getBoundingClientRect();
    const at: [number, number] = [((e.clientX - r.left) / r.width) * 100, ((e.clientY - r.top) / r.height) * 100];
    const reach = n > 6 ? 13 : 15;
    const place = order.findIndex((_, i) => {
      const [x, y] = spot(i, n);
      return Math.hypot(at[0] - x, at[1] - y) < reach;
    });
    return { at, letter: place < 0 ? -1 : order[place] };
  };
  const tap = (letter: number) => {
    const p = pathNow.current;
    if (p[p.length - 1] === letter) setPath(p.slice(0, -1));
    else if (!p.includes(letter)) setPath([...p, letter]);
  };
  const onDown = (e: PointerEvent) => {
    if (!playing || drag.current || e.button !== 0) return;
    const { letter } = locate(e);
    if (letter < 0) return;
    e.preventDefault();
    ring.current!.setPointerCapture(e.pointerId);
    drag.current = { id: e.pointerId, moved: false };
    tap(letter);
  };
  const onMove = (e: PointerEvent) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const { at, letter } = locate(e);
    setFinger(at);
    const p = pathNow.current;
    if (letter < 0 || p[p.length - 1] === letter) return;
    if (p.length > 1 && p[p.length - 2] === letter) setPath(p.slice(0, -1));
    else if (!p.includes(letter)) setPath([...p, letter]);
    else return;
    d.moved = true;
  };
  const onUp = (e: PointerEvent) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    drag.current = null;
    setFinger(null);
    if (e.type === 'pointercancel') clear();
    else if (d.moved) submit();
  };

  const keys = useRef<(e: KeyboardEvent) => void>(() => {});
  keys.current = (e) => {
    const el = e.target as HTMLElement | null;
    if (!playing || e.ctrlKey || e.metaKey || e.altKey || el?.closest('input, textarea')) return;
    if (e.key === 'Enter' || e.key === ' ') {
      // On a focused button these keys press that button.
      if (el?.closest('button')) return;
      e.preventDefault();
      return e.key === 'Enter' ? submit() : shuffleRing();
    }
    if (e.key === 'Backspace') return setPath(pathNow.current.slice(0, -1));
    if (e.key === 'Escape') return setPath([]);
    if ([...e.key].length !== 1) return;
    const key = e.key.toLocaleLowerCase('tr');
    for (const ch of [key, NEAR[key]]) {
      const i = order.find((l) => state.letters[l] === ch && !pathNow.current.includes(l));
      if (i !== undefined) return setPath([...pathNow.current, i]);
    }
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => keys.current(e);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const remaining = Math.max(0, Math.ceil((state.phaseEnd - now()) / 1000));
  const ranked = state.order.slice().sort((a, b) => state.scores[b] - state.scores[a]);
  const shown = state.phase === 'reveal' || state.phase === 'over';
  const missed = state.owner.filter((o) => !o).length;

  // Colour of each cell: the player who found the word through it.
  const cells = new Map<number, { owner: PlayerId | null; missed: boolean }>();
  state.slots.forEach((slot, i) => {
    for (const c of cellsOf(slot, state.w)) {
      const owner = state.owner[i] ?? cells.get(c)?.owner ?? null;
      cells.set(c, { owner, missed: shown && !owner });
    }
  });

  let status = '';
  if (state.phase === 'ready') status = `Bulmaca ${state.round + 1} başlıyor…`;
  else if (shown) status = missed ? `Bulunamayan ${missed} kelime çizgili karelerde` : 'Bütün kelimeler bulundu! 🎉';
  else if (state.last) status = `${name(state.last.by)}: ${upper(state.last.word)} +${state.last.points}${state.last.bonus ? ' (ek kelime)' : ''}`;
  else status = playing ? 'Harfleri birleştir, kelimeyi kap!' : 'Oyuncular kelime arıyor…';

  const word = path.map((i) => state.letters[i]).join('');
  const points = path.map((i) => spot(order.indexOf(i), n));
  const line = finger && drag.current ? [...points, finger] : points;

  return (
    <div class="klm">
      <div class="klm-top">
        <span class="muted">
          Bulmaca {state.round + 1}/{state.rounds}
        </span>
        <span class={`klm-timer ${state.phase === 'play' && remaining <= 10 ? 'low' : ''}`}>⏱ {state.phase === 'over' ? '🏁' : remaining}</span>
        <div class="klm-players">
          {ranked.map((p) => (
            <span key={p} class={`klm-player ${p === me ? 'me' : ''} ${state.gone.includes(p) ? 'gone' : ''}`} style={{ '--pc': color(p) } as any}>
              <i /> {name(p)} <b>{state.scores[p]}</b>
            </span>
          ))}
        </div>
      </div>

      <p class="klm-status" aria-live="polite">
        {status}
      </p>

      <div class="klm-main">
        <div class="klm-grid" data-fit style={{ '--w': state.w, '--h': state.h } as any} role="img" aria-label={`Bulmaca: ${state.slots.length} kelime, ${state.slots.length - missed} bulundu`}>
          {[...cells].map(([c, cell]) => (
            <span
              key={`${board}:${c}`}
              class={`klm-cell ${cell.owner ? 'own' : ''} ${cell.missed ? 'missed' : ''} ${state.hints.includes(c) ? 'hint' : ''}`}
              style={{ gridColumn: (c % state.w) + 1, gridRow: Math.floor(c / state.w) + 1, ...(cell.owner ? { '--pc': color(cell.owner) } : {}) } as any}
            >
              {state.cells[c] && <b>{upper(state.cells[c])}</b>}
            </span>
          ))}
        </div>

        <div class="klm-play" data-fit-end>
          <div class="klm-word">
            {word ? (
              <span class="klm-typed">{upper(word)}</span>
            ) : flash ? (
              <span key={flash.id} class={`klm-flash ${flash.tone}`} role="status">
                {flash.text}
              </span>
            ) : null}
          </div>
          <div class={`klm-ring ${playing ? '' : 'off'}`} ref={ring} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
            <svg viewBox="0 0 100 100" aria-hidden="true">
              <polyline points={line.map((p) => p.join(',')).join(' ')} />
            </svg>
            {order.map((l, i) => {
              const [x, y] = spot(i, n);
              return (
                <button
                  key={l}
                  type="button"
                  class={`klm-letter ${path.includes(l) ? 'on' : ''}`}
                  style={{ left: `${x}%`, top: `${y}%` }}
                  disabled={!playing}
                  aria-pressed={path.includes(l)}
                  // Pointers are handled by the ring; this is for the keyboard and screen readers.
                  onClick={(e) => e.detail === 0 && tap(l)}
                >
                  {upper(state.letters[l])}
                </button>
              );
            })}
          </div>
          <div class="klm-tools">
            <button type="button" class="btn" disabled={!playing} aria-label="Harfleri karıştır" title="Harfleri karıştır (boşluk)" {...press(shuffleRing)}>
              🔀
            </button>
            {/* Always there: a button that appeared under the finger would catch the tap that sent the word. */}
            <button type="button" class="btn" disabled={!playing || !path.length} aria-label="Son harfi sil" title="Son harfi sil" {...press(() => setPath(pathNow.current.slice(0, -1)))}>
              ⌫
            </button>
            <button type="button" class="btn primary" disabled={!playing || !path.length} aria-label="Kelimeyi gönder" title="Kelimeyi gönder (Enter)" {...press(submit)}>
              ✓
            </button>
            <button type="button" class="btn klm-skip" disabled={!playing || state.skip.includes(me)} title="Herkes isterse bu bulmaca geçilir" onClick={() => send({ t: 'skip' })}>
              🏳️ Geç {state.skip.length}/{active(state).length}
            </button>
          </div>
        </div>
      </div>

      {state.bonus.length > 0 && (
        <p class="hint klm-bonus">
          Ek kelimeler:{' '}
          {state.bonus.map((b) => (
            <span key={b.word} style={{ '--pc': color(b.by) } as any}>
              {b.word}
            </span>
          ))}
        </p>
      )}
    </div>
  );
}
