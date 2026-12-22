import { useEffect, useState } from 'preact/hooks';
import { secondsLeft } from '../../core/ranking';
import type { PlayerId, VersusViewProps } from '../../core/types';
import { colorOf } from '../../ui/colors';
import {
  LOYAL_BONUS,
  REVEAL_STEP_MS,
  SHIELD_FINE,
  active,
  chestNow,
  levelOf,
  pactsOf,
  partnerOf,
  type KazikAction,
  type KazikState,
  type Move,
  type RevealEvent,
} from './logic';
import './style.css';

/** Delay before the first reveal event, while the cards flip. */
const FLIP_MS = 1200;

const CARD: Record<Move['t'], { icon: string; name: string }> = {
  share: { icon: '🤝', name: 'Paylaş' },
  stab: { icon: '🔪', name: 'Kazıkla' },
  shield: { icon: '🛡️', name: 'Kalkan' },
};

type Pt = { x: number; y: number };

/** Seat positions around the round table, in percent of the board. */
function seats(ids: PlayerId[]): Record<PlayerId, Pt> {
  const n = ids.length;
  const out: Record<PlayerId, Pt> = {};
  ids.forEach((id, i) => {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / n;
    out[id] = { x: 50 + 39 * Math.cos(a), y: 50 + 39 * Math.sin(a) };
  });
  return out;
}

const CENTER: Pt = { x: 50, y: 50 };
const toward = (a: Pt, b: Pt, f: number): Pt => ({ x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f });
const flyStyle = (from: Pt, to: Pt, delay = 0, dur = 700) => ({
  '--x1': `${from.x}%`,
  '--y1': `${from.y}%`,
  '--x2': `${to.x}%`,
  '--y2': `${to.y}%`,
  animationDelay: `${delay}ms`,
  animationDuration: `${dur}ms`,
});

function Coins({ from, to, n, delay = 0 }: { from: Pt; to: Pt; n: number; delay?: number }) {
  const k = Math.max(1, Math.min(6, n));
  return (
    <>
      {Array.from({ length: k }, (_, i) => (
        <span key={i} class="kz-fly kz-coin" style={flyStyle(from, to, delay + i * 90, 650)}>
          🪙
        </span>
      ))}
    </>
  );
}

function Float({ at, text, cls = '', delay = 0 }: { at: Pt; text: string; cls?: string; delay?: number }) {
  return (
    <span class={`kz-float ${cls}`} style={{ left: `${at.x}%`, top: `${at.y}%`, animationDelay: `${delay}ms` }}>
      {text}
    </span>
  );
}

/** Flying daggers, shields and coins for one reveal event. */
function EventFx({ e, pos }: { e: RevealEvent; pos: Record<PlayerId, Pt> }) {
  const P = (id: PlayerId) => pos[id] ?? CENTER;
  if (e.k === 'share')
    return (
      <>
        {e.ids.map((id, i) => (
          <Coins key={id} from={CENTER} to={P(id)} n={e.each} delay={i * 120} />
        ))}
        {e.ids.map((id, i) => (
          <Float key={`f${id}`} at={P(id)} text={`+${e.each}`} cls="good" delay={600 + i * 120} />
        ))}
      </>
    );
  if (e.k === 'burn') return <Float at={CENTER} text="Kimse paylaşmadı! 🔥" cls="big" />;
  if (e.k === 'loyal') {
    const mid = toward(P(e.a), P(e.b), 0.5);
    return (
      <>
        <Float at={mid} text="💛" cls="heart" />
        <Float at={P(e.a)} text={`+${e.bonus} 💛`} cls="good" delay={300} />
        <Float at={P(e.b)} text={`+${e.bonus} 💛`} cls="good" delay={300} />
      </>
    );
  }
  if (e.k === 'clash') {
    const mid = toward(P(e.a), P(e.b), 0.5);
    return (
      <>
        <span class="kz-fly kz-blade" style={flyStyle(P(e.a), mid, 0, 450)}>
          🔪
        </span>
        <span class="kz-fly kz-blade flip" style={flyStyle(P(e.b), mid, 0, 450)}>
          🔪
        </span>
        <Float at={mid} text="⚔️ ÇAT!" cls="big spark" delay={420} />
      </>
    );
  }
  if (e.k === 'block') {
    const near = toward(P(e.from), P(e.to), 0.8);
    return (
      <>
        <span class="kz-fly kz-blade bounce" style={{ ...flyStyle(P(e.from), near, 0, 900), '--x3': `${P(e.from).x}%`, '--y3': `${P(e.from).y}%` }}>
          🔪
        </span>
        <Float at={P(e.to)} text="🛡️" cls="shield" delay={350} />
        {e.paid > 0 && <Coins from={P(e.from)} to={P(e.to)} n={e.paid} delay={800} />}
        {e.paid > 0 && <Float at={P(e.from)} text={`−${e.paid}`} cls="bad" delay={800} />}
      </>
    );
  }
  // stab
  return (
    <>
      <span class={`kz-fly kz-blade ${e.betrayal ? 'evil' : ''}`} style={flyStyle(P(e.from), P(e.to), 0, 500)}>
        🔪
      </span>
      <Float at={P(e.to)} text="💥" cls="boom" delay={450} />
      {e.amount > 0 && <Coins from={P(e.to)} to={P(e.from)} n={e.amount} delay={650} />}
      <Float at={P(e.to)} text={e.amount > 0 ? `−${e.amount}` : 'Cebi boş!'} cls="bad" delay={650} />
      {e.betrayal && <Float at={CENTER} text="🐍 İHANET!" cls="stamp" delay={300} />}
    </>
  );
}

export function KazikView({ state, me, players, send, live, now, secret }: VersusViewProps<KazikState, KazikAction>) {
  const [, setT] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setT((x) => x + 1), 250);
    return () => clearInterval(t);
  }, []);

  const name = (id: PlayerId) => (id === me ? 'Sen' : (players.find((p) => p.id === id)?.name ?? '?'));
  const nameOf = (id: PlayerId) => players.find((p) => p.id === id)?.name ?? '?';
  const color = (id: PlayerId) => colorOf(players.find((p) => p.id === id)?.color);
  const alive = active(state);
  const playing = live && alive.includes(me);
  const L = levelOf(state.level);
  const left = secondsLeft(state.phaseEnd, now());
  const pos = seats(state.players);

  // ---- my sealed move (local echo, or the host's private copy after a reload)
  const [sent, setSent] = useState<{ round: number; move: Move } | null>(null);
  const [aiming, setAiming] = useState(false);
  const fromHost = (secret as Move | null) ?? null;
  const myMove: Move | null =
    state.phase === 'move' && state.moved.includes(me) ? (sent && sent.round === state.round ? sent.move : fromHost) : null;
  useEffect(() => setAiming(false), [state.round, state.phase]);

  const choose = (move: Move) => {
    if (!playing || state.phase !== 'move') return;
    send({ t: 'move', move });
    setSent({ round: state.round, move });
    setAiming(false);
  };

  // ---- reveal stepping
  const last = state.last;
  const revealing = state.phase === 'reveal' && last !== null && last.round === state.round;
  const [step, setStep] = useState(0);
  useEffect(() => {
    if (!revealing || !last) return;
    setStep(0);
    const timers: ReturnType<typeof setTimeout>[] = [];
    last.events.forEach((_, i) => timers.push(setTimeout(() => setStep(i + 1), FLIP_MS + i * REVEAL_STEP_MS)));
    return () => timers.forEach(clearTimeout);
  }, [revealing, last?.round]);
  const shownStep = revealing ? step : (last?.events.length ?? 0);
  const current = revealing && step > 0 && last ? last.events[step - 1] : null;

  // Gold on screen: the reveal plays the changes one by one.
  const shownGold = (id: PlayerId) => {
    let g = state.gold[id] ?? 0;
    if (revealing && last) for (const e of last.events.slice(shownStep)) g -= e.d[id] ?? 0;
    return g;
  };

  const shownSnakes = (id: PlayerId) => {
    let n = state.snakes[id] ?? 0;
    if (revealing && last) for (const e of last.events.slice(shownStep)) if (e.k === 'stab' && e.betrayal && e.from === id) n -= 1;
    return n;
  };

  // ---- hands and partners
  const pacts = state.phase === 'deal' ? pactsOf(alive, state.hands) : state.phase === 'move' ? state.pacts : revealing && last ? last.pacts : [];
  const myPartner = partnerOf(pacts, me);
  const offersToMe = state.phase === 'deal' ? alive.filter((p) => state.hands[p] === me && state.hands[me] !== p) : [];
  const betrayed = new Set(
    revealing && last
      ? last.events
          .slice(0, shownStep)
          .filter((e) => e.k === 'stab' && e.betrayal)
          .map((e) => (e as { from: PlayerId }).from)
      : [],
  );

  const clickSeat = (id: PlayerId) => {
    if (!playing || id === me || !alive.includes(id)) return;
    if (state.phase === 'deal') send({ t: 'hand', to: state.hands[me] === id ? null : id });
    else if (state.phase === 'move' && aiming) choose({ t: 'stab', target: id });
  };

  const caption = (e: RevealEvent | null): string => {
    if (!e) return revealing ? 'Kartlar açılıyor…' : '';
    switch (e.k) {
      case 'share':
        return `🤝 ${e.ids.map(nameOf).join(', ')} sandığı paylaştı: kişi başı ${e.each} altın`;
      case 'burn':
        return `🔥 Kimse paylaşmadı! ${e.amount} altın sonraki sandığa kaldı`;
      case 'loyal':
        return `💛 ${nameOf(e.a)} ve ${nameOf(e.b)} sözünü tuttu: ikisine de +${e.bonus}`;
      case 'clash':
        return `⚔️ ${nameOf(e.a)} ve ${nameOf(e.b)} birbirini kazıklamaya kalktı, bıçaklar çarpıştı!`;
      case 'block':
        return `🛡️ ${nameOf(e.to)} kalkanı kaldırdı! ${nameOf(e.from)} ceza ödedi: ${e.paid} altın`;
      case 'stab':
        return e.betrayal
          ? `🐍 İHANET! ${nameOf(e.from)} ortağını sırtından bıçakladı → ${nameOf(e.to)}: ${e.amount} altın`
          : `🔪 ${nameOf(e.from)} kazıkladı → ${nameOf(e.to)}: ${e.amount} altın`;
    }
  };

  const hitBy = (id: PlayerId): string => {
    if (!current) return '';
    if (current.k === 'stab' && current.to === id) return current.betrayal ? 'hit evil' : 'hit';
    if (current.k === 'block' && current.to === id) return 'guard';
    if (current.k === 'share' && current.ids.includes(id)) return 'gain';
    if (current.k === 'loyal' && (current.a === id || current.b === id)) return 'gain';
    return '';
  };

  const title = {
    intro: '🗡️ Dost Kazığı',
    deal: `${state.round}/${state.rounds}. tur · Anlaşma zamanı`,
    move: `${state.round}/${state.rounds}. tur · Gizli hamle`,
    reveal: `${state.round}/${state.rounds}. tur · Kartlar açılıyor`,
    over: '🏁 Oyun bitti',
  }[state.phase];

  const ranked = state.players.slice().sort((a, b) => shownGold(b) - shownGold(a));
  const lastRound = state.round === state.rounds;
  const evKey = `${state.round}-${step}`;

  return (
    <div class="kz">
      <div class="kz-top">
        <b class="kz-title">{title}</b>
        {lastRound && state.phase !== 'over' && <span class="kz-badge">🔥 Son tur: sandık iki kat!</span>}
        <div class={`kv-timer ${left !== null && left <= 5 && (state.phase === 'deal' || state.phase === 'move') ? 'low' : ''}`}>
          {state.phase === 'over' ? '🏁' : (left ?? '…')}
        </div>
      </div>

      <div class="kz-main">
        <div data-fit class="kz-board">
          <div class="kz-felt" />
          <svg class="kz-lines" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            {state.phase === 'deal' &&
              alive.map((a) => {
                const b = state.hands[a];
                if (!b || state.hands[b] === a || !pos[b]) return null;
                const p = toward(pos[a], pos[b], 0.18);
                const q = toward(pos[a], pos[b], 0.78);
                return <line key={a} class="kz-offer" x1={p.x} y1={p.y} x2={q.x} y2={q.y} style={{ stroke: color(a) }} />;
              })}
            {pacts.map(([a, b]) => {
              const broken = betrayed.has(a) || betrayed.has(b);
              const p = toward(pos[a], pos[b], 0.16);
              const q = toward(pos[a], pos[b], 0.84);
              return <line key={`${a}-${b}`} class={`kz-pact ${broken ? 'broken' : ''}`} x1={p.x} y1={p.y} x2={q.x} y2={q.y} />;
            })}
          </svg>
          {pacts.map(([a, b]) => {
            const m = toward(pos[a], pos[b], 0.5);
            const broken = betrayed.has(a) || betrayed.has(b);
            return (
              <span key={`h${a}-${b}`} class={`kz-shake ${broken ? 'broken' : ''}`} style={{ left: `${m.x}%`, top: `${m.y}%` }}>
                {broken ? '💔' : '🤝'}
              </span>
            );
          })}

          <div class={`kz-chest ${revealing && current?.k === 'share' ? 'open' : ''} ${current?.k === 'burn' ? 'burn' : ''}`} key={`chest-${state.round}`}>
            <span class="kz-chest-icon">{revealing && shownStep > 0 ? '📭' : '🧰'}</span>
            <b>{state.phase === 'reveal' || state.phase === 'over' ? (last?.chest ?? 0) : chestNow(state)} 🪙</b>
            {state.carry > 0 && (state.phase === 'deal' || state.phase === 'move') && <small>+{state.carry} devir</small>}
          </div>

          {state.players.map((id) => {
            const p = pos[id];
            const out = state.gone.includes(id);
            const mv = revealing && last ? last.moves[id] : null;
            const target = (state.phase === 'deal' || (state.phase === 'move' && aiming)) && playing && id !== me && alive.includes(id);
            const picked = state.phase === 'move' && state.moved.includes(id);
            const readyMark = (state.phase === 'deal' || state.phase === 'intro') && state.ready.includes(id);
            return (
              <button
                key={id}
                type="button"
                class={`kz-seat ${id === me ? 'me' : ''} ${out ? 'out' : ''} ${target ? 'can' : ''} ${state.phase === 'move' && aiming && target ? 'aim' : ''} ${state.hands[me] === id && state.phase === 'deal' ? 'offered' : ''}`}
                style={{ left: `${p.x}%`, top: `${p.y}%`, '--pc': color(id) }}
                onClick={() => clickSeat(id)}
                disabled={!target}
                title={target ? (state.phase === 'deal' ? `El uzat: ${nameOf(id)}` : `Kazıkla: ${nameOf(id)}`) : nameOf(id)}
              >
                <span class={`kz-av ${hitBy(id)}`} key={hitBy(id) ? evKey : 'idle'}>
                  {nameOf(id).slice(0, 1).toUpperCase()}
                  {shownSnakes(id) > 0 && <i class="kz-snake">🐍{shownSnakes(id) > 1 ? shownSnakes(id) : ''}</i>}
                </span>
                <span class="kz-name">{name(id)}</span>
                <span class="kz-gold">
                  🪙 <b>{shownGold(id)}</b>
                </span>
                {mv && (
                  <span class={`kz-card ${mv.t}`} key={`c${state.round}`}>
                    {CARD[mv.t].icon}
                  </span>
                )}
                {picked && <span class="kz-tick">✅</span>}
                {readyMark && <span class="kz-tick">👍</span>}
              </button>
            );
          })}

          <div class="kz-fx" key={evKey}>
            {current && <EventFx e={current} pos={pos} />}
          </div>
        </div>

        <aside class="kz-side">
          <section class="kz-panel">
            <h4>Kese</h4>
            <ol class="kz-rank">
              {ranked.map((id, i) => (
                <li key={id} class={state.gone.includes(id) ? 'away' : ''}>
                  <span>{state.phase === 'over' && i === 0 ? '👑' : `${i + 1}.`}</span>
                  <span class="dot" style={{ background: color(id) }} />
                  <span class="pname">{name(id)}</span>
                  <span class="muted" title="Kalan kalkan">
                    🛡️{state.shields[id]}
                  </span>
                  {shownSnakes(id) > 0 && <span title="İhanet">🐍{shownSnakes(id)}</span>}
                  <b>{shownGold(id)}</b>
                </li>
              ))}
            </ol>
          </section>
          <section class="kz-panel kz-cheat">
            <h4>Kartlar</h4>
            <p>🤝 <b>Paylaş</b>: sandık paylaşanlara eşit bölünür.</p>
            <p>🔪 <b>Kazıkla</b>: birinin kesesinden {L.steal} altın çal. Ortağınsa İHANET: {L.betray}!</p>
            <p>🛡️ <b>Kalkan</b>: seni kazıklayan sana {SHIELD_FINE} altın öder. Az sayıda.</p>
            <p>💛 İki ortak da paylaşırsa +{LOYAL_BONUS}. Birbirini kazıklayanların bıçakları çarpışır.</p>
          </section>
        </aside>
      </div>

      <div class="kz-action">
        {state.phase === 'intro' && (
          <section class="kz-panel kz-intro">
            <h3>Masadakiler dostun… şimdilik.</h3>
            <p>Her tur ortaya bir sandık altın gelir. Önce anlaşırsınız: birine el uzat, o da sana uzatırsa bu tur ortaksınız.</p>
            <p>Sonra herkes gizlice bir kart seçer: 🤝 Paylaş, 🔪 Kazıkla ya da 🛡️ Kalkan. Ortağını kazıklamak çok kazandırır, ama herkes 🐍 görür.</p>
            <p class="muted">
              {state.rounds} tur · herkes {state.gold[me] ?? 5} altınla başlar · {L.shields} kalkan
            </p>
            {playing && (
              <button class="btn primary" type="button" disabled={state.ready.includes(me)} onClick={() => send({ t: 'ready' })}>
                {state.ready.includes(me) ? 'Hazırsın ✓' : 'Hazırım'}
              </button>
            )}
          </section>
        )}

        {state.phase === 'deal' && (
          <section class="kz-panel">
            {playing ? (
              <>
                <h4>🤝 Kime güveniyorsun?</h4>
                <p class="hint">
                  Masada birine dokunup el uzat. O da sana uzatırsa bu tur ortaksınız: ikiniz de paylaşırsanız +{LOYAL_BONUS}. Sohbette pazarlık edebilirsin.
                </p>
                {offersToMe.map((p) => (
                  <div key={p} class="kz-offerme">
                    <span>
                      💌 <b>{nameOf(p)}</b> sana el uzatıyor
                    </span>
                    <button class="btn" type="button" onClick={() => send({ t: 'hand', to: p })}>
                      🤝 Elini sık
                    </button>
                  </div>
                ))}
                <div class="kz-row">
                  {myPartner ? (
                    <span>
                      Bu tur ortağın: <b style={{ color: color(myPartner) }}>{nameOf(myPartner)}</b>
                    </span>
                  ) : state.hands[me] ? (
                    <span>
                      El uzattığın kişi: <b>{nameOf(state.hands[me]!)}</b>, cevap bekleniyor…
                    </span>
                  ) : (
                    <span class="muted">Kimseye el uzatmadın.</span>
                  )}
                  {state.hands[me] && (
                    <button class="btn" type="button" onClick={() => send({ t: 'hand', to: null })}>
                      Elini çek
                    </button>
                  )}
                  <button class="btn primary" type="button" disabled={state.ready.includes(me)} onClick={() => send({ t: 'ready' })}>
                    {state.ready.includes(me) ? 'Hazırsın ✓' : 'Hazırım ▶'}
                  </button>
                </div>
              </>
            ) : (
              <p class="hint">İzliyorsun: masada pazarlık var.</p>
            )}
          </section>
        )}

        {state.phase === 'move' && (
          <section class="kz-panel">
            {playing ? (
              <>
                <h4>{myMove ? 'Kartın masada. Açılana kadar değiştirebilirsin.' : 'Gizlice bir kart seç'}</h4>
                {myPartner && (
                  <p class="hint">
                    Ortağın <b style={{ color: color(myPartner) }}>{nameOf(myPartner)}</b>. Onu kazıklarsan {L.betray} altın, ama alnına 🐍 yazılır.
                  </p>
                )}
                <div class="kz-cards">
                  {(['share', 'stab', 'shield'] as const).map((t) => {
                    const on = myMove?.t === t || (t === 'stab' && aiming);
                    const noShield = t === 'shield' && (state.shields[me] ?? 0) <= 0;
                    return (
                      <button
                        key={t}
                        type="button"
                        class={`kz-pick ${t} ${on ? 'on' : ''}`}
                        disabled={noShield}
                        onClick={() => (t === 'stab' ? setAiming(!aiming) : choose({ t }))}
                      >
                        <span class="kz-pick-icon">{CARD[t].icon}</span>
                        <b>{CARD[t].name}</b>
                        <small>
                          {t === 'share' && `${chestNow(state)} altını paylaşanlar böler`}
                          {t === 'stab' && (myMove?.t === 'stab' ? `Hedef: ${nameOf(myMove.target)}` : `${L.steal} altın çal`)}
                          {t === 'shield' && `${state.shields[me] ?? 0} hakkın kaldı`}
                        </small>
                      </button>
                    );
                  })}
                </div>
                {aiming && (
                  <div class="kz-targets">
                    <span>Kimi kazıklıyorsun? Masada dokun ya da seç:</span>
                    {alive
                      .filter((p) => p !== me)
                      .map((p) => (
                        <button key={p} type="button" class={`btn ${p === myPartner ? 'evil' : ''}`} onClick={() => choose({ t: 'stab', target: p })}>
                          {p === myPartner ? '🐍 ' : '🔪 '}
                          {nameOf(p)}
                        </button>
                      ))}
                  </div>
                )}
                <small class="muted">
                  {state.moved.length}/{alive.length} kişi kartını koydu
                </small>
              </>
            ) : (
              <p class="hint">İzliyorsun: herkes gizlice kartını seçiyor…</p>
            )}
          </section>
        )}

        {(state.phase === 'reveal' || state.phase === 'over') && last && (
          <section class={`kz-panel kz-caption ${current?.k === 'stab' && current.betrayal ? 'evil' : ''}`}>
            <b key={evKey}>{revealing ? caption(current) : state.phase === 'over' ? `🏁 Kazanan: ${nameOf(ranked[0])} (${state.gold[ranked[0]]} altın)` : ''}</b>
            {revealing && (
              <ol class="kz-log">
                {last.events.slice(0, Math.max(0, shownStep - 1)).map((e, i) => (
                  <li key={i}>{caption(e)}</li>
                ))}
              </ol>
            )}
            {state.phase === 'over' && (
              <ol class="kz-log">
                {last.events.map((e, i) => (
                  <li key={i}>{caption(e)}</li>
                ))}
              </ol>
            )}
            {revealing && playing && shownStep >= last.events.length && (
              <button class="btn" type="button" disabled={state.ready.includes(me)} onClick={() => send({ t: 'ready' })}>
                {state.ready.includes(me) ? 'Bekleniyor…' : 'Devam ▶'}
              </button>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
