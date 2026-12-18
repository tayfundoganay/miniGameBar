import { useEffect, useRef, useState } from 'preact/hooks';
import { secondsLeft } from '../../core/ranking';
import type { PlayerId, VersusViewProps } from '../../core/types';
import { colorOf } from '../../ui/colors';
import { MAX_EMOJIS, MAX_TEXT, active, cleanEmoji, type Choice, type EmojiAction, type EmojiState } from './logic';
import { CATEGORIES, PALETTE } from './titles';
import './style.css';

export function EmojiFilmView({ state, me, players, send, live, now, secret }: VersusViewProps<EmojiState, EmojiAction>) {
  const [, setT] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setT((x) => x + 1), 250);
    return () => clearInterval(t);
  }, []);
  const [text, setText] = useState('');
  const [typed, setTyped] = useState('');
  const box = useRef<HTMLOListElement>(null);
  const lastN = state.lines[state.lines.length - 1]?.n ?? 0;
  useEffect(() => {
    if (box.current) box.current.scrollTop = box.current.scrollHeight;
  }, [lastN]);

  const name = (id: PlayerId | null) => (id === me ? 'Sen' : (players.find((p) => p.id === id)?.name ?? '?'));
  const color = (id: PlayerId | null) => colorOf(players.find((p) => p.id === id)?.color);
  const priv = secret as { choices?: Choice[]; title?: string } | null;
  const isTeller = state.teller === me;
  const playing = active(state).includes(me);
  const left = secondsLeft(state.phaseEnd, now());
  const cat = CATEGORIES[state.cat];
  const canGuess = live && playing && !isTeller && !state.guessed.includes(me);
  const canTell = live && isTeller && state.phase === 'play';

  const say = (e: Event) => {
    e.preventDefault();
    if (!canGuess || !text.trim()) return;
    send({ t: 'say', text });
    setText('');
  };
  const addTyped = (e: Event) => {
    e.preventDefault();
    // Split typed text into emoji clusters and send the valid ones.
    const seg = typeof Intl !== 'undefined' && (Intl as any).Segmenter ? new (Intl as any).Segmenter('tr', { granularity: 'grapheme' }) : null;
    const parts: string[] = seg ? [...seg.segment(typed)].map((x: any) => x.segment) : [...typed];
    for (const p of parts) if (cleanEmoji(p)) send({ t: 'emoji', e: p });
    setTyped('');
  };

  let status: string;
  if (state.phase === 'over') status = '🏁 Oyun bitti';
  else if (state.phase === 'choose') status = isTeller ? 'Anlatacağın şeyi seç' : `${name(state.teller)} ne anlatacağını seçiyor…`;
  else if (state.phase === 'play') status = isTeller ? 'Sadece emojiyle anlat!' : state.guessed.includes(me) ? 'Bildin! Diğerlerini bekle.' : 'Ne anlatıyor? Tahminini yaz!';
  else status = `Cevap: ${state.answer ?? '?'}`;

  return (
    <div class="ef">
      <div class="kb-top">
        <div class={`kb-timer ${left !== null && left <= 10 && state.phase === 'play' ? 'low' : ''}`}>{state.phase === 'over' ? '🏁' : (left ?? '…')}</div>
        <div class="kb-mid">
          <p class="kb-status">{status}</p>
          <small class="muted">
            Anlatıcı: <b style={{ color: color(state.teller) }}>{name(state.teller)}</b>
            {cat && state.phase !== 'choose' && ` · ${cat.icon} ${cat.name} · ${state.words} kelime`}
          </small>
        </div>
      </div>

      <div class="kb-main">
        <div class="kb-left">
          {isTeller && state.phase === 'choose' && priv?.choices && (
            <div class="ef-choices">
              {priv.choices.map((c, i) => (
                <button key={i} type="button" class="btn" disabled={!live} onClick={() => send({ t: 'pick', i })}>
                  <small>
                    {CATEGORIES[c.cat].icon} {CATEGORIES[c.cat].name}
                  </small>
                  <b>{c.title}</b>
                </button>
              ))}
            </div>
          )}
          {isTeller && state.phase === 'play' && priv?.title && (
            <div class="ef-secret">
              Anlattığın: <b>{priv.title}</b>
            </div>
          )}
          <div class={`ef-strip ${state.phase === 'reveal' ? 'done' : ''}`}>
            {state.emojis.length === 0 ? <span class="muted">{state.phase === 'play' ? 'Emojiler burada belirecek…' : '🎬'}</span> : state.emojis.map((e, i) => <span key={i}>{e}</span>)}
          </div>
          {state.phase === 'reveal' && <div class="ef-answer">✨ {state.answer}</div>}
          {canTell && (
            <div class="ef-tools">
              <div class="ef-palette">
                {PALETTE.map((e) => (
                  <button key={e} type="button" disabled={state.emojis.length >= MAX_EMOJIS} onClick={() => send({ t: 'emoji', e })}>
                    {e}
                  </button>
                ))}
              </div>
              <form class="ef-row" onSubmit={addTyped}>
                <input value={typed} placeholder="Klavyeden emoji ekle…" onInput={(e) => setTyped((e.target as HTMLInputElement).value)} />
                <button type="submit" class="btn small" disabled={!typed.trim()}>
                  Ekle
                </button>
                <button type="button" class="btn small ghost" onClick={() => send({ t: 'undo' })} disabled={!state.emojis.length}>
                  ↶ Geri al
                </button>
                <button type="button" class="btn small ghost" onClick={() => send({ t: 'clear' })} disabled={!state.emojis.length}>
                  Temizle
                </button>
              </form>
              <small class="muted">
                {state.emojis.length}/{MAX_EMOJIS} emoji. Harf ve rakam yasak.
              </small>
            </div>
          )}
        </div>
        <div class="kb-side">
          <ul class="kb-scores">
            {state.order
              .slice()
              .sort((a, b) => state.scores[b] - state.scores[a])
              .map((id) => (
                <li key={id} class={`${id === me ? 'me' : ''} ${state.guessed.includes(id) ? 'hit' : ''} ${state.gone.includes(id) ? 'away' : ''}`}>
                  <span class="dot" style={{ background: color(id) }} />
                  <span class="pname">
                    {id === state.teller && '🎭 '}
                    {name(id)}
                  </span>
                  {state.gains[id] ? <span class="kb-gain">+{state.gains[id]}</span> : null}
                  <b>{state.scores[id]}</b>
                </li>
              ))}
          </ul>
          <div class="kb-chat">
            <ol ref={box} aria-live="polite">
              {state.lines.map((l) => (
                <li key={l.n} class={l.kind}>
                  {l.kind === 'hit' ? (
                    <>
                      ✅ <b style={{ color: color(l.by) }}>{name(l.by)}</b> bildi!
                    </>
                  ) : l.kind === 'close' ? (
                    <>
                      🔥 <b style={{ color: color(l.by) }}>{name(l.by)}</b> çok yaklaştı!
                    </>
                  ) : (
                    <>
                      {l.by && <b style={{ color: color(l.by) }}>{name(l.by)}{l.kind === 'info' ? ' ' : ': '}</b>}
                      {l.text}
                    </>
                  )}
                </li>
              ))}
            </ol>
            <form onSubmit={say}>
              <input
                value={text}
                maxLength={MAX_TEXT}
                disabled={!canGuess}
                placeholder={isTeller ? 'Anlatıcı yazamaz' : canGuess ? 'Tahminini yaz, Enter…' : 'Bildin!'}
                onInput={(e) => setText((e.target as HTMLInputElement).value)}
                autocomplete="off"
              />
              <button class="btn small primary" type="submit" disabled={!canGuess || !text.trim()}>
                Gönder
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
