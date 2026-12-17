import { useEffect, useRef, useState } from 'preact/hooks';
import type { Player, PlayerId, VersusViewProps } from '../../core/types';
import { colorOf } from '../../ui/colors';
import { fold } from '../../core/text';
import {
  CLUE_ROUNDS,
  MAX_CLUE,
  MAX_TEXT,
  active,
  clueDue,
  type Card,
  type ChatLine,
  type KostebekAction,
  type KostebekState,
  type Outcome,
} from './logic';
import './style.css';

const PHASE_TITLE: Record<KostebekState['phase'], string> = {
  clue: 'İpucu sırası',
  discuss: 'Tartışma',
  vote: 'Oylama',
  guess: 'Köstebeğin son şansı',
  reveal: 'Sonuç',
  over: 'Oyun bitti',
};

function useNames(players: Player[], me: PlayerId) {
  return {
    name: (id: PlayerId | null) => (id === me ? 'Sen' : (players.find((p) => p.id === id)?.name ?? '?')),
    color: (id: PlayerId | null) => colorOf(players.find((p) => p.id === id)?.color),
  };
}

function SecretCard({ card, level }: { card: Card | null; level: number }) {
  const [hidden, setHidden] = useState(false);
  if (!card) return <div class="kt-card spectator">İzliyorsun: kelimeyi sadece oyuncular görür.</div>;
  return (
    <div class={`kt-card ${card.mole ? 'mole' : ''} ${hidden ? 'hidden' : ''}`}>
      <div class="kt-card-body" aria-hidden={hidden}>
        {card.mole ? (
          <>
            <span class="kt-card-label">🕵️ Köstebek sensin!</span>
            <b>Kelimeyi bilmiyorsun</b>
            <small>
              {card.category ? `Kategori: ${card.category}. ` : ''}İpuçlarından kelimeyi çöz, belli etmeden ipucu ver.
            </small>
          </>
        ) : (
          <>
            <span class="kt-card-label">Gizli kelime{card.category ? ` · ${card.category}` : ''}</span>
            <b>{card.word}</b>
            <small>
              {level === 2
                ? 'Dikkat: köstebek de bir kelime görüyor ve kendisi bile bilmiyor olabilir.'
                : 'Kelimeyi söylemeden, köstebeğe ele vermeyecek bir ipucu ver.'}
            </small>
          </>
        )}
      </div>
      <button class="btn small ghost kt-peek" type="button" onClick={() => setHidden(!hidden)}>
        {hidden ? '👁 Kartı göster' : '🙈 Gizle'}
      </button>
    </div>
  );
}

function Chat({ lines, players, me, canSay, send }: {
  lines: ChatLine[];
  players: Player[];
  me: PlayerId;
  canSay: boolean;
  send: (a: KostebekAction) => void;
}) {
  const [text, setText] = useState('');
  const box = useRef<HTMLOListElement>(null);
  const { name, color } = useNames(players, me);
  const lastN = lines[lines.length - 1]?.n ?? 0;
  useEffect(() => {
    const b = box.current;
    if (b) b.scrollTop = b.scrollHeight;
  }, [lastN]);
  const submit = (e: Event) => {
    e.preventDefault();
    if (!canSay || !text.trim()) return;
    send({ t: 'say', text: text.trim() });
    setText('');
  };
  return (
    <div class="kt-chat">
      <ol ref={box} aria-live="polite">
        {lines.length === 0 && <li class="info">Tartışma burada. İpuçları bitince konuşmaya başlayın.</li>}
        {lines.map((l) => (
          <li key={l.n} class={l.by ? '' : 'info'}>
            {l.by && <b style={{ color: color(l.by) }}>{name(l.by)}: </b>}
            {l.text}
          </li>
        ))}
      </ol>
      <form onSubmit={submit}>
        <input
          value={text}
          maxLength={MAX_TEXT}
          disabled={!canSay}
          placeholder={canSay ? 'Şüpheni yaz…' : 'İpuçları bitince sohbet açılır'}
          onInput={(e) => setText((e.target as HTMLInputElement).value)}
          aria-label="Sohbet"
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

function Reveal({ o, players, me, last }: { o: Outcome; players: Player[]; me: PlayerId; last: boolean }) {
  const { name, color } = useNames(players, me);
  const headline =
    o.kind === 'void'
      ? 'Köstebek oyundan ayrıldı, bu el sayılmadı.'
      : o.kind === 'escape'
        ? o.accused
          ? `${name(o.accused)} suçlandı ama masumdu. Köstebek kaçtı!`
          : 'Oylar eşit çıktı. Köstebek kaçtı!'
        : o.kind === 'steal'
          ? `Köstebek yakalandı ama kelimeyi bildi!`
          : 'Köstebek yakalandı ve kelimeyi bilemedi!';
  const byTarget = new Map<PlayerId, PlayerId[]>();
  for (const [voter, who] of Object.entries(o.votes)) byTarget.set(who, [...(byTarget.get(who) ?? []), voter]);
  return (
    <div class={`kt-reveal ${o.kind}`}>
      <h3>{headline}</h3>
      <p>
        🕵️ Köstebek: <b style={{ color: color(o.mole) }}>{name(o.mole)}</b> · Kelime: <b class="kt-word">{o.word}</b>
        {o.decoy && (
          <>
            {' '}
            · Köstebeğin kelimesi: <b>{o.decoy}</b>
          </>
        )}
        {o.guess && (
          <>
            {' '}
            · Tahmini: <b>{o.guess}</b> {o.guess === o.word ? '✅' : '❌'}
          </>
        )}
      </p>
      {byTarget.size > 0 && (
        <ul class="kt-votes">
          {[...byTarget].map(([who, voters]) => (
            <li key={who} class={who === o.mole ? 'hit' : ''}>
              <b style={{ color: color(who) }}>{name(who)}</b> ← {voters.map(name).join(', ')}
            </li>
          ))}
        </ul>
      )}
      <ul class="kt-gains">
        {Object.entries(o.gains)
          .sort((a, b) => b[1] - a[1])
          .map(([id, n]) => (
            <li key={id}>
              <span class="dot" style={{ background: color(id) }} /> {name(id)} <b>+{n}</b>
            </li>
          ))}
      </ul>
      <p class="hint">{last ? 'Son el bitti.' : 'Sonraki el birazdan dağıtılıyor…'}</p>
    </div>
  );
}

export function KostebekView({ state, me, players, send, live, now, secret }: VersusViewProps<KostebekState, KostebekAction>) {
  const [, setT] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setT((x) => x + 1), 250);
    return () => clearInterval(t);
  }, []);
  const [clue, setClue] = useState('');
  const [clueErr, setClueErr] = useState('');
  const [myVote, setMyVote] = useState<{ key: string; who: PlayerId } | null>(null);
  const { name, color } = useNames(players, me);

  const card = (secret ?? null) as Card | null;
  const playing = state.order.includes(me) && !state.gone.includes(me);
  const due = clueDue(state);
  const myClueTurn = live && playing && due === me;
  const remaining = state.phaseEnd ? Math.max(0, Math.ceil((state.phaseEnd - now()) / 1000)) : null;
  const handKey = `${state.hand}:${state.epoch}`;
  const voteFor = myVote?.key === handKey ? myVote.who : null;
  const iVoted = state.voted.includes(me);
  const alive = active(state);
  const clueInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (myClueTurn) clueInput.current?.focus({ preventScroll: true });
    setClueErr('');
  }, [myClueTurn, state.clueTurn]);

  const sendClue = (e: Event) => {
    e.preventDefault();
    const t = clue.trim();
    if (!t || !myClueTurn) return;
    if (card?.word && fold(t).includes(fold(card.word))) {
      setClueErr('Kelimenin kendisini yazamazsın.');
      return;
    }
    send({ t: 'clue', text: t });
    setClue('');
  };

  let status: string;
  if (state.phase === 'clue') status = myClueTurn ? 'Sıra sende: tek kelimelik bir ipucu yaz' : `${name(due)} ipucunu düşünüyor…`;
  else if (state.phase === 'discuss') status = 'Köstebek kim? Konuşun, hazır olunca oylamaya geçin.';
  else if (state.phase === 'vote') status = !playing ? 'Oylama sürüyor' : iVoted ? `Oyun verildi · ${state.voted.length}/${alive.length}` : 'Köstebek olduğunu düşündüğün kişiyi seç';
  else if (state.phase === 'guess')
    status = state.accused === me ? 'Yakalandın! Doğru kelimeyi seçersen yine puan alırsın.' : `${name(state.accused)} yakalandı, kelimeyi tahmin ediyor…`;
  else if (state.phase === 'reveal') status = 'El bitti';
  else status = 'Oyun bitti!';

  const cluesOf = (id: PlayerId) => state.clues.filter((c) => c.by === id);
  const ranked = state.order.slice().sort((a, b) => state.scores[b] - state.scores[a]);
  const last = state.hand + 1 >= state.hands;

  return (
    <div class="kt">
      <div class="kt-top">
        <div class={`kt-timer ${remaining !== null && remaining <= 5 && state.phase !== 'reveal' ? 'low' : ''}`}>
          {state.phase === 'over' ? '🏁' : (remaining ?? '…')}
        </div>
        <div class="kt-mid">
          <b>{PHASE_TITLE[state.phase]}</b>
          <small class="muted">
            El {Math.min(state.hand + 1, state.hands)}/{state.hands}
            {state.category && ` · Kategori: ${state.category}`}
          </small>
        </div>
      </div>

      {state.phase !== 'over' && state.phase !== 'reveal' && <SecretCard key={handKey} card={card} level={state.level} />}

      <p class={`status ${myClueTurn || (state.phase === 'vote' && playing && !iVoted) || (state.phase === 'guess' && state.accused === me) ? 'mine' : ''}`} aria-live="polite">
        {status}
      </p>

      {state.phase === 'reveal' && state.outcome && <Reveal o={state.outcome} players={players} me={me} last={last} />}

      {state.phase === 'guess' && state.accused === me && live && (
        <div class="kt-options">
          {state.options.map((w) => (
            <button key={w} class="btn" type="button" onClick={() => send({ t: 'guess', word: w })}>
              {w}
            </button>
          ))}
        </div>
      )}

      <div class="kt-main">
        <div class="kt-board">
          <ol class="kt-seats">
            {state.order.map((id) => {
              const p = players.find((x) => x.id === id);
              const gone = state.gone.includes(id);
              const cs = cluesOf(id);
              const voteable = state.phase === 'vote' && playing && !iVoted && live && id !== me && !gone;
              return (
                <li
                  key={id}
                  class={`${id === me ? 'me' : ''} ${gone || (p && !p.connected) ? 'away' : ''} ${due === id ? 'due' : ''} ${voteFor === id ? 'voted' : ''}`}
                >
                  <div class="kt-seat-head">
                    <span class="dot" style={{ background: color(id) }} />
                    <span class="pname">
                      {p?.name ?? '?'}
                      {id === me && <em> (sen)</em>}
                    </span>
                    {state.phase === 'discuss' && state.ready.includes(id) && <span title="Oylamaya hazır">✋</span>}
                    {state.phase === 'vote' && state.voted.includes(id) && <span title="Oy verdi">🗳️</span>}
                    {state.outcome && state.phase === 'reveal' && state.outcome.mole === id && <span title="Köstebek">🕵️</span>}
                    <b class="kt-score">{state.scores[id]}</b>
                  </div>
                  <div class="kt-clues">
                    {Array.from({ length: CLUE_ROUNDS }, (_, i) => {
                      const c = cs[i];
                      return (
                        <span key={i} class={`kt-clue ${c ? (c.text ? '' : 'pass') : 'empty'}`}>
                          {c ? c.text || 'pas' : due === id && cs.length === i ? '✍️' : '·'}
                        </span>
                      );
                    })}
                  </div>
                  {voteable && (
                    <button
                      class="btn small primary kt-vote"
                      type="button"
                      onClick={() => {
                        setMyVote({ key: handKey, who: id });
                        send({ t: 'vote', who: id });
                      }}
                    >
                      🕵️ Bu köstebek
                    </button>
                  )}
                </li>
              );
            })}
          </ol>

          {myClueTurn && (
            <form class="kt-clue-form" onSubmit={sendClue}>
              <input
                ref={clueInput}
                value={clue}
                maxLength={MAX_CLUE}
                placeholder="İpucun (1-2 kelime)"
                onInput={(e) => {
                  setClue((e.target as HTMLInputElement).value);
                  setClueErr('');
                }}
                aria-label="İpucu"
                autocomplete="off"
                enterkeyhint="send"
              />
              <button class="btn primary" type="submit" disabled={!clue.trim()}>
                Söyle
              </button>
              {clueErr && <p class="error">{clueErr}</p>}
            </form>
          )}

          {state.phase === 'discuss' && playing && live && (
            <button class="btn primary big" type="button" disabled={state.ready.includes(me)} onClick={() => send({ t: 'ready' })}>
              {state.ready.includes(me) ? `Diğerleri bekleniyor (${state.ready.length}/${alive.length})` : `✋ Oylamaya hazırım (${state.ready.length}/${alive.length})`}
            </button>
          )}
        </div>

        <div class="kt-side">
          <Chat lines={state.chat} players={players} me={me} canSay={live && playing && state.phase !== 'clue'} send={send} />
          {state.phase === 'over' && (
            <ol class="kt-final">
              {ranked.map((id, i) => (
                <li key={id}>
                  {i + 1}. <span class="dot" style={{ background: color(id) }} /> {name(id)} <b>{state.scores[id]}</b>
                </li>
              ))}
            </ol>
          )}
        </div>
      </div>
    </div>
  );
}
