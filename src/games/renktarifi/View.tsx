import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { PlayerId, VersusViewProps } from '../../core/types';
import { Head, Ready, Scores, pc, useBeat, usePeople } from '../parti/kit';
import { CLUE_LEN, LEVELS, POINTS, active, askNo, clueProblem, colorAt, distance, guessers, pointsFor, teller, type RenkAction, type RenkSecret, type RenkState } from './logic';
import './style.css';

export function RenkTarifiView({ state, me, players, send, live, now, secret }: VersusViewProps<RenkState, RenkAction>) {
  useBeat();
  const people = usePeople(players, me);
  const { w, h, clues: clueCount } = LEVELS[state.level];
  const ids = active(state);
  const who = teller(state);
  const mine = secret as RenkSecret | null;
  const playing = live && ids.includes(me);
  const telling = playing && who === me;
  const n = askNo(state);
  const board = useRef<HTMLDivElement>(null);
  const [text, setText] = useState('');
  const [drag, setDrag] = useState<number | null>(null);
  const [sent, setSent] = useState<number | null>(null);
  useEffect(() => {
    setText('');
    setDrag(null);
    setSent(null);
  }, [n, state.phase]);

  const sure = state.ready.includes(me);
  const canMark = playing && !telling && state.phase === 'guess' && !sure;
  const pick = state.phase === 'guess' ? (drag ?? sent ?? mine?.mark ?? null) : null;
  const last = state.phase === 'reveal' || state.phase === 'over' ? state.last : null;
  const target = last ? last.target : telling ? (mine?.target ?? null) : null;
  const problem = text.trim() ? clueProblem(text, state.stage) : null;
  const letter = (p: PlayerId) => people.real(p).slice(0, 1).toLocaleUpperCase('tr');

  const cells = useMemo(() => Array.from({ length: w * h }, (_, c) => <i key={c} style={{ background: colorAt(c, w, h) }} />), [w, h]);
  const spot = (c: number) => ({ left: `${(((c % w) + 0.5) * 100) / w}%`, top: `${((Math.floor(c / w) + 0.5) * 100) / h}%` });

  const cellOf = (e: PointerEvent) => {
    const b = board.current!.getBoundingClientRect();
    const x = Math.min(w - 1, Math.max(0, Math.floor(((e.clientX - b.left) * w) / b.width)));
    const y = Math.min(h - 1, Math.max(0, Math.floor(((e.clientY - b.top) * h) / b.height)));
    return y * w + x;
  };
  const submit = (e: Event) => {
    e.preventDefault();
    if (text.trim() && !clueProblem(text, state.stage)) send({ t: 'clue', text });
  };

  const marks = last ? last.marks : state.shown;
  // Marks on the same square fan out a little so every letter stays readable.
  const flags = marks.flatMap((m, k) => Object.entries(m).map(([p, c]) => ({ p, c, k })));

  return (
    <div class="prt tf">
      <Head
        title={state.phase === 'over' ? '🎨 Son renk' : `${state.turn + 1}/${state.tellers.length}. renk · ${telling ? 'tarifçi sensin' : `tarifçi ${people.real(who)}`}`}
        note={state.phase === 'clue' ? (telling ? 'Rengini renk adı kullanmadan anlat' : `${people.real(who)} ipucu düşünüyor…`) : state.phase === 'guess' ? `${state.marked.length}/${guessers(state).length} işaret kondu` : 'Doğru kare açıldı'}
        end={state.phaseEnd}
        now={now()}
      />

      <div class="tf-clues">
        {(last ? last.clues : state.clues).map((c, i) => (
          <b key={i} class="tf-clue">
            “{c}”
          </b>
        ))}
        {last && !last.clues.length && <span class="muted">Süre bitti, ipucu gelmedi.</span>}
        {!last && !state.clues.length && <span class="muted">{telling ? 'Herkes senin ipucunu bekliyor.' : 'İlk ipucu bekleniyor…'}</span>}
      </div>

      {telling && state.phase === 'clue' && target !== null && (
        <form class="prt-panel" onSubmit={submit}>
          <div class="tf-mine">
            <span class="tf-swatch" style={{ background: colorAt(target, w, h) }} />
            <span>
              <b>Senin rengin</b>
              <small class="muted">{state.stage === 0 ? 'İlk ipucu: tek kelime' : 'İkinci ipucu: en fazla üç kelime'}</small>
            </span>
          </div>
          <div class="prt-form">
            <input value={text} maxLength={CLUE_LEN} placeholder={state.stage === 0 ? 'ör. limon' : 'ör. yağmurlu deniz kenarı'} aria-label="İpucu" autocomplete="off" onInput={(e) => setText(e.currentTarget.value)} />
            <button type="submit" class="btn primary" disabled={!text.trim() || !!problem}>
              Söyle
            </button>
          </div>
          {problem && <p class="error">{problem}</p>}
        </form>
      )}

      <div
        ref={board}
        class={`tf-board ${canMark ? 'can' : ''}`}
        style={{ gridTemplateColumns: `repeat(${w}, minmax(0, 1fr))`, aspectRatio: `${w} / ${h}`, '--ar': w / h } as Record<string, string | number>}
        data-fit
        role="img"
        aria-label="Renk tablosu"
        onPointerDown={(e) => {
          if (!canMark || e.button) return;
          board.current!.setPointerCapture(e.pointerId);
          setDrag(cellOf(e));
        }}
        onPointerMove={(e) => drag !== null && canMark && setDrag(cellOf(e))}
        onPointerUp={(e) => {
          if (drag === null) return;
          const c = cellOf(e);
          setDrag(null);
          if (!canMark) return;
          setSent(c);
          send({ t: 'mark', c, n });
        }}
        onPointerCancel={() => setDrag(null)}
      >
        {cells}
        {flags.map((f) => {
          const same = flags.filter((x) => x.c === f.c);
          const i = same.indexOf(f) - (same.length - 1) / 2;
          return (
            <span key={`${f.p}${f.k}`} class={`tf-flag ${f.k < marks.length - 1 ? 'old' : ''}`} style={{ ...spot(f.c), ...pc(people.color(f.p)), marginLeft: `${i * 11}px` }}>
              {letter(f.p)}
            </span>
          );
        })}
        {target !== null && <span class="tf-target" style={{ ...spot(target), width: `${130 / w}%`, height: `${130 / h}%`, background: colorAt(target, w, h) }} />}
        {pick !== null && <span class="tf-pick" style={{ ...spot(pick), background: colorAt(pick, w, h) }} />}
      </div>

      {state.phase === 'guess' && playing && !telling && (
        <button type="button" class="btn primary prt-ready" data-fit-end disabled={pick === null || sure} onClick={() => send({ t: 'ready', n })}>
          {sure ? `Diğerleri bekleniyor (${state.ready.length}/${guessers(state).length})` : pick === null ? 'Tabloda bir renge dokun' : 'Bu renk ✔'}
        </button>
      )}
      {state.phase === 'guess' && telling && <p class="status">Herkes senin rengini arıyor…{clueCount > 1 && state.stage === 0 ? ' Sonra bir ipucu daha vereceksin.' : ''}</p>}
      {last && (
        <>
          <p class="status mine">
            {ids.includes(me)
              ? me === last.teller
                ? `Tarifin ${last.gained[me] ?? 0} puan getirdi.`
                : `Uzaklığın: ${last.marks.map((m) => (me in m ? `${distance(m[me], last.target, w)} kare (+${pointsFor(distance(m[me], last.target, w))})` : 'işaret yok')).join(', ') || 'işaret yok'}`
              : `Tam isabet ${POINTS[0]} puan`}
          </p>
          {state.phase === 'reveal' && <Ready done={state.ready} all={ids} me={live ? me : ''} onReady={() => send({ t: 'ready', n })} />}
        </>
      )}
      <Scores ids={state.players} scores={state.scores} gone={state.gone} people={people} me={me} mark={(p) => (p === who && state.phase !== 'over' ? '🎨' : state.phase === 'guess' && state.marked.includes(p) ? '✔' : state.asleep.includes(p) ? '😴' : null)} />
    </div>
  );
}
