import { useEffect, useRef, useState } from 'preact/hooks';
import { TEAMS, teamOf } from '../../core/teams';
import type { PlayerId, VersusViewProps } from '../../core/types';
import { TeamScore } from '../../ui/TeamBits';
import { MAX_CLUE, MAX_GUESS, team, type YasakAction, type YasakSecret, type YasakState } from './logic';
import './style.css';

const ICON: Record<string, string> = { ok: '✅', pass: '⏭', taboo: '🚫' };

export function YasakView({ state, me, players, send, live, now, secret }: VersusViewProps<YasakState, YasakAction>) {
  const [, setT] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setT((x) => x + 1), 250);
    return () => clearInterval(t);
  }, []);
  const [text, setText] = useState('');
  const feedRef = useRef<HTMLUListElement>(null);
  useEffect(() => {
    const el = feedRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [state.lineId]);

  const card = secret as YasakSecret | null;
  const t = team(state);
  const myTeam = teamOf(state.teams, me);
  const playing = live && myTeam >= 0 && !state.gone.includes(me);
  const describing = playing && me === state.describer;
  const guessing = playing && !describing && myTeam === t;
  const rival = playing && myTeam !== t;
  const remaining = state.phaseEnd ? Math.max(0, Math.ceil((state.phaseEnd - now()) / 1000)) : null;
  const name = (id: PlayerId | null) => (id === me ? 'Sen' : (players.find((p) => p.id === id)?.name ?? '?'));
  const turnDone = state.done.slice(-12);

  const submit = (e: Event) => {
    e.preventDefault();
    const v = text.trim();
    if (!v || state.phase !== 'play') return;
    if (describing) send({ t: 'clue', text: v });
    else if (guessing) send({ t: 'guess', text: v });
    setText('');
  };

  return (
    <div class="yasak">
      <div class="yk-top">
        <TeamScore teams={state.teams} score={state.score} me={me} />
        {state.phase !== 'over' && (
          <span class="yk-turn" style={{ '--tc': TEAMS[t].color } as any}>
            Tur {state.turn + 1}/{state.turnsEach * 2} · {TEAMS[t].icon} {name(state.describer)} anlatıyor
            <b class={remaining !== null && remaining <= 10 && state.phase === 'play' ? 'low' : ''}> ⏱ {remaining ?? '…'}</b>
          </span>
        )}
      </div>

      {state.phase === 'ready' && (
        <section class="yk-ready" style={{ '--tc': TEAMS[t].color } as any}>
          <h3>
            {TEAMS[t].icon} {describing ? 'Sıra sende: anlatacaksın!' : `Sıradaki anlatıcı: ${name(state.describer)}`}
          </h3>
          <p class="hint">
            {describing
              ? 'Kartı görünce yasak kelimeleri kullanmadan anlat. İpucunu yaz ya da sesli anlat.'
              : guessing
                ? 'Takım arkadaşın anlatacak: tahminlerini yaz ya da sesli söyle.'
                : 'Rakip takım anlatacak: sen de kartı göreceksin, yasak kelime söylenirse "Dıt!" bas.'}
          </p>
          {describing && (
            <button class="btn primary" type="button" onClick={() => send({ t: 'start' })}>
              Hazırım ▶
            </button>
          )}
        </section>
      )}

      {state.phase === 'play' && (
        <section class="yk-play">
          {card ? (
            <div class="yk-card">
              <div class="yk-word">{card.word}</div>
              <ul class="yk-taboo">
                {card.taboo.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            </div>
          ) : (
            <div class="yk-card hidden">
              <div class="yk-word">❓</div>
              <p class="hint">{guessing ? 'Kelimeyi bul! Tahminini yaz ya da sesli söyle.' : 'İzliyorsun.'}</p>
            </div>
          )}
          {describing && (
            <div class="yk-buttons">
              <button class="btn primary" type="button" onClick={() => send({ t: 'got' })}>
                ✔ Bildi (sesli)
              </button>
              <button class="btn ghost" type="button" disabled={state.passes <= 0} onClick={() => send({ t: 'pass' })}>
                ⏭ Pas ({state.passes})
              </button>
            </div>
          )}
          {rival && (
            <div class="yk-buttons">
              <button class="btn yk-buzz" type="button" disabled={state.buzzes <= 0} onClick={() => send({ t: 'buzz' })}>
                🚨 Dıt! ({state.buzzes})
              </button>
              <small class="muted">Anlatıcı sesli anlatırken yasak kelime söylerse bas. Yazılan ipuçları kendiliğinden kontrol edilir.</small>
            </div>
          )}
          {(describing || guessing) && (
            <form class="yk-form" onSubmit={submit}>
              <input
                value={text}
                maxLength={describing ? MAX_CLUE : MAX_GUESS}
                placeholder={describing ? 'İpucu yaz (yasak kelime yok!)…' : 'Tahminin…'}
                onInput={(e) => setText((e.target as HTMLInputElement).value)}
                aria-label={describing ? 'İpucu' : 'Tahmin'}
              />
              <button class="btn" type="submit" disabled={!text.trim()}>
                {describing ? 'Söyle' : 'Tahmin et'}
              </button>
            </form>
          )}
        </section>
      )}

      {state.phase !== 'over' && (
        <ul class="yk-feed" ref={feedRef} aria-live="polite">
          {state.feed.map((l) => {
            const lt = teamOf(state.teams, l.by);
            return (
              <li key={l.id} class={`yk-${l.kind}`} style={{ '--tc': TEAMS[Math.max(0, lt)].color } as any}>
                {l.kind === 'clue' || l.kind === 'guess' ? (
                  <>
                    <b>{name(l.by)}</b> {l.kind === 'clue' ? '💬' : '🤔'} {l.text}
                  </>
                ) : (
                  <>
                    {l.text} <small class="muted">{l.kind === 'ok' ? `+1 ${TEAMS[t].name}` : l.kind === 'pass' ? 'pas' : l.kind === 'buzz' ? name(l.by) : `yasak kelime, +1 ${TEAMS[1 - t].name}`}</small>
                  </>
                )}
              </li>
            );
          })}
          {state.feed.length === 0 && <li class="muted">İpuçları ve tahminler burada görünür.</li>}
        </ul>
      )}

      {turnDone.length > 0 && (
        <details class="yk-done" open={state.phase === 'over'}>
          <summary>Biten kelimeler ({state.done.length})</summary>
          <p>
            {state.done.map((d, i) => (
              <span key={i} class={`yk-chip ${d.kind}`} style={{ '--tc': TEAMS[d.team].color } as any}>
                {ICON[d.kind]} {d.word}
              </span>
            ))}
          </p>
        </details>
      )}
    </div>
  );
}
