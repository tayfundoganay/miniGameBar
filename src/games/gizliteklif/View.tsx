import { useEffect, useState } from 'preact/hooks';
import type { Player, VersusViewProps } from '../../core/types';
import { colorOf } from '../../ui/colors';
import {
  FLIP_MS,
  HAND_SIZE,
  VERDICT_MS,
  highlights,
  isClash,
  type GizliTeklifAction,
  type GizliTeklifState,
  type Power,
  type Reveal,
} from './logic';
import './style.css';

const POWER_INFO: Record<Power, { icon: string; name: string; text: string }> = {
  cifte: { icon: '×2', name: 'Çifte', text: 'Ödülü alırsan iki katı sayılır' },
  kalkan: { icon: '🛡️', name: 'Kalkan', text: 'Teklifin çakışmaz, laneti geri çevirir' },
};

const signed = (n: number) => (n < 0 ? `−${-n}` : `+${n}`);
const plain = (n: number) => (n < 0 ? `−${-n}` : `${n}`);

function Prize({ value, pot, small = false }: { value: number; pot: number; small?: boolean }) {
  const curse = value + pot < 0;
  return (
    <div class={`gt-prize ${curse ? 'curse' : ''} ${small ? 'small' : ''}`} aria-label={`${curse ? 'Lanet' : 'Ödül'} ${plain(value)}${pot ? `, devreden ${signed(pot)}` : ''}`}>
      {value < 0 ? (
        <span class="gt-skull" aria-hidden="true">💀</span>
      ) : (
        <svg viewBox="0 0 40 40" class="gt-gem" aria-hidden="true">
          <polygon points="20,3 35,14 20,37 5,14" fill="#ffc93c" />
          <polygon points="20,3 27,14 20,37 13,14" fill="#ffe08a" />
          <polygon points="5,14 35,14 20,37" fill="#00000022" />
        </svg>
      )}
      <b>{plain(value)}</b>
      {pot !== 0 && <span class="gt-pot" title="Önceki turdan devreden">{signed(pot)}</span>}
    </div>
  );
}

/** Opening order: the bid that can win comes last. */
function openingOrder(r: Reveal): string[] {
  const dir = r.value < 0 ? -1 : 1;
  return Object.keys(r.bids).sort((a, b) => dir * (r.bids[a] - r.bids[b]));
}

/**
 * Plays every new reveal card by card. The game itself has already moved on to
 * the next turn; this only decides what this player's screen shows. Reveals
 * that were there when the page opened are not played again.
 */
function useReveal(history: Reveal[], live: boolean) {
  const [shown, setShown] = useState(history.length);
  const [opened, setOpened] = useState(0);
  const current = live && shown < history.length ? history[shown] : null;
  const total = current ? Object.keys(current.bids).length : 0;
  const next = () => {
    setOpened(0);
    setShown((n) => n + 1);
  };
  useEffect(() => {
    // A new round starts from an empty history; a finished one has nothing left to play.
    if (shown > history.length || (!live && shown < history.length)) {
      setShown(history.length);
      setOpened(0);
    }
  }, [shown, history.length, live]);
  useEffect(() => {
    if (!current) return;
    if (opened === 0 && matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setOpened(total);
      return;
    }
    const t = opened < total ? setTimeout(() => setOpened(opened + 1), FLIP_MS) : setTimeout(next, VERDICT_MS);
    return () => clearTimeout(t);
  }, [current?.turn, opened, total]);
  return { current, opened, verdict: !!current && opened >= total, skip: next };
}

function verdictOf(r: Reveal, nameOf: (id: string) => string, me: string, last: boolean): { text: string; tone: string } {
  if (!r.winner) {
    if (last) return { text: 'Kimse alamadı, masada kaldı', tone: 'tie' };
    return { text: r.value < 0 ? 'Kimseye kalmadı: lanet sonraki tura devrediyor' : 'Hepsi çakıştı: ödül sonraki tura devrediyor', tone: 'tie' };
  }
  const who = r.winner === me ? 'Sen' : nameOf(r.winner);
  const card = r.bids[r.winner];
  if (r.value < 0) return { text: `💀 ${who}: en düşük tek teklif ${card}, lanet ${signed(r.gain)}`, tone: 'bad' };
  const twice = r.powers[r.winner] === 'cifte' ? ' (çifte!)' : '';
  return { text: `💎 ${who}: en yüksek tek teklif ${card}, ${signed(r.gain)}${twice}`, tone: 'ok' };
}

/** One dot per turn: what it was worth and who took it. */
function Track({ history, turn, over, players }: { history: Reveal[]; turn: number; over: boolean; players: Player[] }) {
  return (
    <ol class="gt-track" aria-label="Turlar">
      {Array.from({ length: HAND_SIZE }, (_, i) => {
        const h = history[i];
        const p = h?.winner ? players.find((x) => x.id === h.winner) : undefined;
        const title = !h ? `${i + 1}. tur` : `${i + 1}. tur: ${h.winner ? `${p?.name ?? '?'} ${signed(h.gain)}` : 'kimse alamadı'}`;
        return (
          <li
            key={i}
            class={h ? (h.winner ? `won ${h.gain < 0 ? 'curse' : ''}` : 'none') : !over && i + 1 === turn ? 'now' : ''}
            style={p ? ({ '--pc': colorOf(p.color) } as any) : undefined}
            title={title}
          >
            {h ? (h.winner ? signed(h.gain) : '↷') : i + 1}
          </li>
        );
      })}
    </ol>
  );
}

export function GizliTeklifView({ state, me, players, send, live, now }: VersusViewProps<GizliTeklifState, GizliTeklifAction>) {
  const playing = state.players.includes(me);
  const turnKey = `${state.epoch}:${state.turn}`;
  const [mine, setMine] = useState<{ key: string; card: number } | null>(null);
  const [armed, setArmed] = useState<{ key: string; power: Power } | null>(null);
  const reveal = useReveal(state.history, live);
  const scene = reveal.current;

  const myHand = playing ? state.hands[me] : [];
  const iAmReady = state.ready.includes(me);
  const myBid = mine && mine.key === turnKey && iAmReady ? mine.card : null;
  // Every prize is revealed; the last reveal stays up briefly before the results.
  const over = state.prize === null;
  const canBid = live && playing && !over && !scene;
  const value = (state.prize ?? 0) + state.pot;
  const curse = !over && value < 0;
  const usable = (p: Power) => playing && state.powers[me].includes(p) && !(p === 'cifte' && value <= 0);
  const myPower = armed && armed.key === turnKey && usable(armed.power) ? armed.power : undefined;

  // Countdown of the last turn.
  const [, setT] = useState(0);
  const timed = live && !over && state.until !== null;
  useEffect(() => {
    if (!timed) return;
    const t = setInterval(() => setT((x) => x + 1), 250);
    return () => clearInterval(t);
  }, [timed]);
  const lastIn = timed ? Math.max(0, Math.ceil((state.until! - now()) / 1000)) : null;

  const bid = (card: number, power = myPower) => {
    if (!canBid || !myHand.includes(card) || (card === myBid && power === myPower)) return;
    setMine({ key: turnKey, card });
    send(power ? { card, power } : { card });
  };
  const togglePower = (p: Power) => {
    if (!canBid || !usable(p)) return;
    const next = myPower === p ? undefined : p;
    setArmed(next ? { key: turnKey, power: next } : null);
    // Already bid: seal it again with the new choice.
    if (myBid !== null) bid(myBid, next);
  };

  useEffect(() => {
    if (!canBid) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
      if (!/^[0-9]$/.test(e.key)) return;
      e.preventDefault();
      bid(e.key === '0' ? 10 : Number(e.key));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const waitingFor = state.players.filter((p) => !state.ready.includes(p));
  const playerOf = (id: string) => players.find((p) => p.id === id);
  const nameOf = (id: string) => playerOf(id)?.name ?? '?';
  const myColor = { '--pc': colorOf(playerOf(me)?.color) } as any;

  // While cards open, the table still shows that turn: its prize, and the scores before it.
  const order = scene ? openingOrder(scene) : [];
  const open = new Set(order.slice(0, reveal.opened));
  const sceneAt = scene ? state.history.indexOf(scene) : -1;
  const pastTurns = scene ? state.history.slice(0, reveal.verdict ? sceneAt + 1 : sceneAt) : state.history;
  const later = scene ? state.history.slice(reveal.verdict ? sceneAt + 1 : sceneAt) : [];
  const scoreOf = (id: string) => state.scores[id] - later.reduce((sum, h) => sum + (h.winner === id ? h.gain : 0), 0);
  const verdict = scene && reveal.verdict ? verdictOf(scene, nameOf, me, scene.turn === HAND_SIZE) : null;
  const best = Math.max(...state.players.map(scoreOf));
  const seats = playing ? [me, ...state.players.filter((p) => p !== me)] : state.players;
  // The next prize is already drawn while cards open: do not give it away.
  const upcoming = (scene && state.prize !== null ? [...state.deck, state.prize] : state.deck).slice().sort((a, b) => a - b);

  let status: string;
  if (scene) status = reveal.verdict ? '' : 'Kartlar açılıyor…';
  else if (state.done) status = 'Oyun bitti';
  else if (over) status = 'Son ödül açıldı, sonuçlar geliyor';
  else if (!playing) status = `İzliyorsun · ${state.ready.length}/${state.players.length} teklif verildi`;
  else if (lastIn !== null)
    status = iAmReady
      ? `Son kartın verildi, kartlar ${lastIn} sn içinde açılıyor`
      : `Son tur: tek kartın kaldı. Dokun ya da bekle, ${lastIn} sn içinde kendiliğinden oynanır`;
  else if (myBid !== null)
    status = `Teklifin: ${myBid}${myPower ? ` + ${POWER_INFO[myPower].name}` : ''} · ${
      waitingFor.length === 1 ? `${nameOf(waitingFor[0])} bekleniyor` : `${waitingFor.length} kişi bekleniyor`
    }, değiştirebilirsin`;
  else if (iAmReady) status = 'Teklifin verildi, diğerleri bekleniyor';
  else status = 'Gizli teklifini seç';

  const awards = state.done ? highlights(state) : [];
  const safe = (card: number) => state.players.every((p) => p === me || !state.hands[p].includes(card));

  return (
    <div class="gt">
      <Track history={pastTurns} turn={scene ? scene.turn : state.turn} over={over && !scene} players={players} />

      {!state.done && (
        <div class={`gt-stage ${scene ? 'opening' : ''} ${(scene ? scene.value < 0 : curse) ? 'curse' : ''} ${verdict ? `got-${verdict.tone}` : ''}`}>
          {scene ? (
            <Prize key={`r${scene.turn}`} value={scene.prize} pot={scene.value - scene.prize} />
          ) : state.prize !== null ? (
            <Prize key={state.turn} value={state.prize} pot={state.pot} />
          ) : (
            <div class="gt-prize empty">✓</div>
          )}
          <div class="gt-say">
            {verdict ? (
              <strong class={`gt-verdict got-${verdict.tone}`} aria-live="polite">{verdict.text}</strong>
            ) : (
              !over && (
                <strong>
                  {(scene ? scene.value < 0 : curse) ? 'Lanetli taş! En düşük tek teklif bunu alır.' : 'En yüksek tek teklif ödülü alır.'}
                </strong>
              )
            )}
            <p class={`status ${canBid && !iAmReady ? 'mine' : ''}`} aria-live="polite">{status}</p>
            {scene ? (
              <button type="button" class="btn small" onClick={reveal.skip}>Geç ›</button>
            ) : (
              upcoming.length > 0 && (
                <span class="gt-deck" title="Kalan taşlar (sırası gizli)">
                  Kalan taşlar: {upcoming.map((v, i) => <i key={i} class={v < 0 ? 'curse' : ''}>{plain(v)}</i>)}
                </span>
              )
            )}
          </div>
        </div>
      )}

      <ul class={`gt-seats ${seats.length === 2 || seats.length === 4 ? 'two' : ''}`}>
        {seats.map((id) => {
          const p = playerOf(id);
          const ready = state.ready.includes(id);
          const card = scene && open.has(id) ? scene.bids[id] : null;
          // Two equal cards clash as soon as both are open.
          const clash = card !== null && isClash(id, Object.fromEntries([...open].map((o) => [o, scene!.bids[o]])), scene!.powers);
          const took = !!scene && reveal.verdict && scene.winner === id;
          const power = card !== null ? scene!.powers[id] : undefined;
          const score = scoreOf(id);
          return (
            <li
              key={id}
              class={`${id === me ? 'me' : ''} ${p && !p.connected ? 'away' : ''} ${took ? (scene!.gain < 0 ? 'cursed' : 'won') : ''}`}
              style={{ '--pc': colorOf(p?.color) } as any}
            >
              {!state.done && (
                <span
                  key={card !== null ? 'open' : scene || ready ? 'back' : 'none'}
                  class={`gt-slot ${card !== null ? 'open' : scene || ready ? 'back' : ''} ${clash ? 'clash' : ''}`}
                  title={card !== null ? (clash ? 'Çakıştı, iptal' : '') : ready ? 'Teklif verdi' : 'Düşünüyor'}
                >
                  {card ?? (scene || ready ? '?' : '…')}
                  {power && <em>{POWER_INFO[power].icon}</em>}
                </span>
              )}
              <span class="gt-pname">
                {best > 0 && score === best && <span title="Lider">👑 </span>}
                {id === me ? 'Sen' : (p?.name ?? '?')}
                {clash && <small>çakıştı</small>}
              </span>
              <b class={`gt-score ${score < 0 ? 'neg' : ''}`}>
                {plain(score)}
                {took && <i>{signed(scene!.gain)}</i>}
              </b>
              {!over && (
                <span class="gt-left">
                  {id !== me && (
                    <span class="gt-rest" aria-label={`Elinde kalan kartlar: ${state.hands[id].join(', ')}`}>
                      {Array.from({ length: HAND_SIZE }, (_, i) => (
                        <i key={i} class={state.hands[id].includes(i + 1) ? '' : 'spent'}>{i + 1}</i>
                      ))}
                    </span>
                  )}
                  {id !== me && state.powers[id].map((x) => (
                    <span key={x} class="gt-power-left" title={`${POWER_INFO[x].name} gücü duruyor`}>{POWER_INFO[x].icon}</span>
                  ))}
                </span>
              )}
            </li>
          );
        })}
      </ul>

      {awards.length > 0 && (
        <ul class="gt-awards">
          {awards.map((a) => (
            <li key={a.title}>
              <span aria-hidden="true">{a.icon}</span>
              <small>{a.title}</small>
              <b>{a.players.map((id) => (id === me ? 'Sen' : nameOf(id))).join(', ')}</b>
              <small>{a.text}</small>
            </li>
          ))}
        </ul>
      )}

      {playing && !over && state.powers[me].length > 0 && (
        <div class="gt-powers" role="group" aria-label="Bir kez kullanılan güçler">
          {state.powers[me].map((p) => (
            <button key={p} type="button" class={myPower === p ? 'on' : ''} disabled={!canBid || !usable(p)} aria-pressed={myPower === p} onClick={() => togglePower(p)}>
              <span aria-hidden="true">{POWER_INFO[p].icon}</span>
              <b>{POWER_INFO[p].name}</b>
              <small>{p === 'cifte' && curse && !scene ? 'Lanette kullanılmaz' : POWER_INFO[p].text}</small>
            </button>
          ))}
        </div>
      )}

      {playing && !over && (
        <div class="gt-hand" role="group" aria-label="Elindeki teklif kartları. 1-9 ve 0 (10) tuşlarıyla da seçebilirsin." style={myColor}>
          {Array.from({ length: HAND_SIZE }, (_, i) => i + 1).map((card) => {
            const has = myHand.includes(card);
            const alone = has && !scene && safe(card);
            return (
              <button
                key={card}
                type="button"
                class={`gt-card ${card === myBid ? 'picked' : ''} ${has ? '' : 'spent'}`}
                disabled={!canBid || !has}
                onClick={() => bid(card)}
                aria-pressed={card === myBid}
                aria-label={`${card} teklif et${alone ? ', çakışmaz' : ''}`}
              >
                {card}
                {alone && <small>çakışmaz</small>}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
