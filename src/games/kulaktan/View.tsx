import { useEffect, useState } from 'preact/hooks';
import { secondsLeft } from '../../core/ranking';
import type { PlayerId, VersusViewProps } from '../../core/types';
import { colorOf } from '../../ui/colors';
import { COLORS, MAX_TEXT, SIZES, active, kindOf, type KulaktanAction, type KulaktanPrivate, type KulaktanState, type Stroke } from './logic';
import { SketchPad, SketchView } from './Sketch';
import './style.css';

export function KulaktanView({ state, me, players, send, live, now, secret }: VersusViewProps<KulaktanState, KulaktanAction>) {
  const [, setT] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setT((x) => x + 1), 250);
    return () => clearInterval(t);
  }, []);
  const priv = secret as KulaktanPrivate | null;
  const [text, setText] = useState('');
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const [color, setColor] = useState(0);
  const [size, setSize] = useState(1);
  // New step: start from what the host already has for us (e.g. after a reload).
  useEffect(() => {
    setText(priv?.mine?.text ?? '');
    setStrokes(priv?.mine?.strokes ?? []);
  }, [state.step, state.phase]);

  const name = (id: PlayerId | null) => (id === me ? 'Sen' : (players.find((p) => p.id === id)?.name ?? '?'));
  const pcolor = (id: PlayerId | null) => colorOf(players.find((p) => p.id === id)?.color);
  const left = secondsLeft(state.phaseEnd, now());
  const playing = active(state).includes(me);
  const done = state.done.includes(me);
  const kind = kindOf(state.step);
  const canWork = live && playing && state.phase === 'step';

  const draw = (all: Stroke[]) => {
    setStrokes(all);
    send({ t: 'draw', strokes: all });
  };
  const submitText = (e: Event) => {
    e.preventDefault();
    if (!canWork || !text.trim()) return;
    send({ t: 'text', text });
  };
  const myLike = state.show ? Object.entries(state.likes).find(([, who]) => who.includes(me))?.[0] : undefined;

  let title: string;
  if (state.phase === 'over') title = '🏁 Zincirler bitti';
  else if (state.phase === 'show') title = `Zincir ${state.showIndex + 1}/${state.order.length}: ${name(state.show?.[0]?.by ?? null)} başlattı`;
  else if (state.step === 0) title = 'Bir cümle yaz: sonraki oyuncu bunu çizecek';
  else if (kind === 'draw') title = 'Bu cümleyi çiz!';
  else title = 'Bu çizimi tek cümleyle anlat';

  return (
    <div class="kk">
      <div class="kb-top">
        <div class={`kb-timer ${left !== null && left <= 10 && state.phase === 'step' ? 'low' : ''}`}>{state.phase === 'over' ? '🏁' : (left ?? '…')}</div>
        <div class="kb-mid">
          <p class="kb-status">{title}</p>
          <small class="muted">
            {state.phase === 'step' ? `Adım ${state.step + 1}/${state.steps} · ${state.done.length}/${active(state).length} hazır` : 'En komik adıma 👍 ver'}
          </small>
        </div>
      </div>

      {state.phase === 'step' && playing && (
        <section class="kk-work">
          {priv?.prev?.kind === 'text' && (
            <div class="kk-prompt">
              ✏️ <b>{priv.prev.text || '(boş bıraktı, aklına geleni çiz)'}</b>
            </div>
          )}
          {priv?.prev?.kind === 'draw' && <SketchView strokes={priv.prev.strokes ?? []} />}

          {kind === 'text' ? (
            <form class="kk-text" onSubmit={submitText}>
              <input
                value={text}
                maxLength={MAX_TEXT}
                disabled={!canWork}
                placeholder={state.step === 0 ? `ör. ${priv?.prompt ?? 'Uzaylı bir kedi pazarda domates satıyor'}` : 'Çizimde ne görüyorsun?'}
                onInput={(e) => setText((e.target as HTMLInputElement).value)}
              />
              <button class="btn primary" type="submit" disabled={!canWork || !text.trim()}>
                {done ? 'Güncelle' : 'Gönder'}
              </button>
            </form>
          ) : (
            <>
              <SketchPad strokes={strokes} color={color} size={size} disabled={!canWork || done} onStroke={draw} />
              <div class="kb-tools">
                <div class="kb-colors">
                  {COLORS.map((c, i) => (
                    <button key={c} type="button" class={`kb-color ${color === i ? 'on' : ''}`} style={{ background: c }} onClick={() => setColor(i)} aria-label={i === COLORS.length - 1 ? 'Silgi' : 'Renk'}>
                      {i === COLORS.length - 1 ? '🧽' : ''}
                    </button>
                  ))}
                </div>
                <div class="kb-sizes">
                  {SIZES.map((w, i) => (
                    <button key={w} type="button" class={`kb-size ${size === i ? 'on' : ''}`} onClick={() => setSize(i)} aria-label={`Kalınlık ${i + 1}`}>
                      <span style={{ width: `${w + 2}px`, height: `${w + 2}px`, background: '#222' }} />
                    </button>
                  ))}
                </div>
                <button type="button" class="btn small ghost" disabled={!canWork || done || !strokes.length} onClick={() => draw(strokes.slice(0, -1))}>
                  ↶ Geri al
                </button>
                <button type="button" class="btn small ghost" disabled={!canWork || done || !strokes.length} onClick={() => draw([])}>
                  Temizle
                </button>
                <button type="button" class="btn primary" disabled={!canWork || done} onClick={() => send({ t: 'done' })}>
                  {done ? '✅ Bitti' : 'Çizimim hazır'}
                </button>
              </div>
            </>
          )}
          {done && <p class="hint">Hazırsın. Diğerleri bitirince ya da süre dolunca sonraki adıma geçilir.</p>}
        </section>
      )}
      {state.phase === 'step' && !playing && <p class="hint">İzliyorsun: zincirler oluşuyor, sonunda hepsini göreceksin.</p>}

      {state.phase === 'show' && state.show && (
        <section class="kk-chain">
          {state.show.map((e, i) => (
            <div key={`${state.showIndex}-${i}`} class="kk-entry" style={{ '--c': pcolor(e.by), animationDelay: `${i * 0.9}s` } as any}>
              <small>
                <span class="dot" style={{ background: pcolor(e.by) }} /> {name(e.by)} {e.kind === 'text' ? 'yazdı' : 'çizdi'}
              </small>
              {e.kind === 'text' ? <p class="kk-say">“{e.text || '…'}”</p> : <SketchView strokes={e.strokes ?? []} />}
              <button
                type="button"
                class={`btn small ${myLike === String(i) ? 'primary' : 'ghost'}`}
                disabled={!live || !playing || e.by === me}
                onClick={() => send({ t: 'like', i })}
              >
                👍 {state.likes[i]?.length ?? 0}
              </button>
            </div>
          ))}
        </section>
      )}

      <section class="og-board">
        <h4>Beğeniler</h4>
        <ol>
          {state.order
            .slice()
            .sort((a, b) => state.scores[b] - state.scores[a])
            .map((id) => (
              <li key={id} class={state.gone.includes(id) ? 'away' : ''}>
                <span class="dot" style={{ background: pcolor(id) }} />
                <span class="pname">{name(id)}</span>
                {state.phase === 'step' && (state.done.includes(id) ? '✅' : '…')}
                <b>{state.scores[id]}</b>
              </li>
            ))}
        </ol>
      </section>
    </div>
  );
}
