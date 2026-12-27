import { useEffect, useState } from 'preact/hooks';
import type { Player, VersusViewProps } from '../../core/types';
import { colorOf } from '../../ui/colors';
import { HAND_SIZE, type GizliTeklifAction, type GizliTeklifState, type Reveal } from './logic';

function Gem({ value, pot = 0, big = false }: { value: number; pot?: number; big?: boolean }) {
  return (
    <div class={`gt-prize ${big ? 'big' : ''}`} aria-label={`Ödül ${value}${pot ? `, artı ${pot} devreden` : ''}`}>
      <svg viewBox="0 0 40 40" class="gt-gem" aria-hidden="true">
        <polygon points="20,3 35,14 20,37 5,14" fill="#ffc93c" />
        <polygon points="20,3 27,14 20,37 13,14" fill="#ffe08a" />
        <polygon points="5,14 35,14 20,37" fill="#00000022" />
      </svg>
      <b>{value}</b>
      {pot > 0 && <span class="gt-pot">+{pot}</span>}
    </div>
  );
}

function RevealRow({ reveal, players, me, final }: { reveal: Reveal; players: Player[]; me: string; final: boolean }) {
  const counts = new Map<number, number>();
  for (const v of Object.values(reveal.bids)) counts.set(v, (counts.get(v) ?? 0) + 1);
  const order = Object.keys(reveal.bids).sort((a, b) => reveal.bids[b] - reveal.bids[a]);
  const nameOf = (id: string) => (id === me ? 'Sen' : (players.find((p) => p.id === id)?.name ?? '?'));
  const winnerName = reveal.winner ? nameOf(reveal.winner) : null;
  // Tied bids that beat the winning bid (or every tied bid when nobody won): these are what players miss.
  const winBid = reveal.winner ? reveal.bids[reveal.winner] : 0;
  const clashed = [...counts.entries()]
    .filter(([v, n]) => n > 1 && v > winBid)
    .sort((a, b) => b[0] - a[0]);
  const clashNote =
    clashed.length > 0
      ? `${clashed.map(([v, n]) => `${n} kişi ${v}`).join(', ')} verdi: aynı teklifler çakıştı, iptal oldu.` +
        (winnerName ? ` En yüksek tek teklif ${winBid} kazandı.` : '')
      : null;
  return (
    <div class="gt-reveal" key={reveal.turn}>
      <div class="gt-reveal-head">
        <span>{reveal.turn}. ödül açıldı:</span>
        <Gem value={reveal.prize} pot={reveal.value - reveal.prize} />
        <b class={reveal.winner ? 'ok' : 'tie'}>
          {winnerName
            ? `${winnerName} +${reveal.value} aldı`
            : final
              ? 'Tüm teklifler çakıştı: ödül kimseye gitmedi'
              : 'Tüm teklifler çakıştı: ödül bir sonrakine devrediyor'}
        </b>
      </div>
      <div class="gt-bids">
        {order.map((id, i) => {
          const v = reveal.bids[id];
          const p = players.find((x) => x.id === id);
          const cls = id === reveal.winner ? 'win' : (counts.get(v) ?? 0) > 1 ? 'clash' : '';
          return (
            <div key={id} class={`gt-bid ${cls}`} style={{ '--d': `${i * 70}ms` } as any}>
              <span class="gt-card small" style={{ '--pc': colorOf(p?.color) } as any}>
                {v}
              </span>
              <span class="gt-bid-name">{nameOf(id)}</span>
              {cls === 'clash' && <span class="gt-bid-tag">çakıştı, iptal</span>}
            </div>
          );
        })}
      </div>
      {clashNote && <p class="gt-clash-note">{clashNote}</p>}
    </div>
  );
}

export function GizliTeklifView({ state, me, players, send, live, now }: VersusViewProps<GizliTeklifState, GizliTeklifAction>) {
  const playing = state.players.includes(me);
  const turnKey = `${state.epoch}:${state.turn}`;
  const [mine, setMine] = useState<{ key: string; card: number } | null>(null);
  const myHand = playing ? state.hands[me] : [];
  const iAmReady = state.ready.includes(me);
  const myBid = mine && mine.key === turnKey && iAmReady ? mine.card : null;
  // Every prize is revealed; the last reveal stays up briefly before the results.
  const over = state.prize === null;
  const canBid = live && playing && !over;

  // Countdown of the last turn.
  const [, setT] = useState(0);
  const timed = live && !over && state.until !== null;
  useEffect(() => {
    if (!timed) return;
    const t = setInterval(() => setT((x) => x + 1), 250);
    return () => clearInterval(t);
  }, [timed]);
  const lastIn = timed ? Math.max(0, Math.ceil((state.until! - now()) / 1000)) : null;

  const bid = (card: number) => {
    if (!canBid || !myHand.includes(card) || card === myBid) return;
    setMine({ key: turnKey, card });
    send({ card });
  };

  useEffect(() => {
    if (!canBid) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
      if (!/^[0-9]$/.test(e.key)) return;
      const n = e.key === '0' ? 10 : Number(e.key);
      if (n <= HAND_SIZE) {
        e.preventDefault();
        bid(n);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const last = state.history[state.history.length - 1];
  const waitingFor = state.players.filter((p) => !state.ready.includes(p));
  const nameOf = (id: string) => players.find((p) => p.id === id)?.name ?? '?';

  let status: string;
  if (state.done) status = 'Oyun bitti';
  else if (over) status = 'Son ödül açıldı, sonuçlar geliyor';
  else if (!playing) status = `İzliyorsun · ${state.ready.length}/${state.players.length} teklif verildi`;
  else if (lastIn !== null)
    status = iAmReady
      ? `Son kartın verildi, kartlar ${lastIn} sn içinde açılıyor`
      : `Son tur: elinde tek kart kaldı. Dokun ya da bekle, ${lastIn} sn içinde kendiliğinden oynanır`;
  else if (myBid !== null)
    status =
      waitingFor.length === 1
        ? `Teklifin: ${myBid} · ${nameOf(waitingFor[0])} bekleniyor`
        : `Teklifin: ${myBid} · ${waitingFor.length} kişi bekleniyor (açılana kadar değiştirebilirsin)`;
  else if (iAmReady) status = 'Teklifin verildi, diğerleri bekleniyor';
  else status = 'Gizli teklifini seç: en yüksek tek teklif ödülü alır';

  return (
    <div class="gt">
      <div class="gt-table">
        <div class="gt-center">
          <div class="gt-turn">
            {over ? 'Bitti' : `Ödül ${state.turn}/${HAND_SIZE}`}
          </div>
          {state.prize !== null ? <Gem key={state.turn} value={state.prize} pot={state.pot} big /> : <div class="gt-prize big empty">✓</div>}
          {state.deck.length > 0 && (
            <div class="gt-deck" title="Kalan ödüller (sırası gizli)">
              Kalan ödüller: {state.deck.join(' · ')}
            </div>
          )}
        </div>
        <ul class="gt-players">
          {state.players
            .slice()
            .sort((a, b) => state.scores[b] - state.scores[a])
            .map((id) => {
              const p = players.find((x) => x.id === id);
              const ready = state.ready.includes(id);
              return (
                <li key={id} class={`${id === me ? 'me' : ''} ${p && !p.connected ? 'away' : ''}`}>
                  <span class="dot" style={{ background: colorOf(p?.color) }} />
                  <span class="gt-pname">
                    {p?.name ?? '?'}
                    {id === me && <em> (sen)</em>}
                  </span>
                  {!over && (
                    <span class={`gt-state ${ready ? 'ready' : ''}`} title={ready ? 'Teklif verdi' : 'Düşünüyor'}>
                      {ready ? '✓' : '…'}
                    </span>
                  )}
                  <b class="gt-score">{state.scores[id]}</b>
                  {id !== me && !over && (
                    <span class="gt-left" title="Elinde kalan kartlar">
                      {state.hands[id].join(' ')}
                    </span>
                  )}
                </li>
              );
            })}
        </ul>
      </div>

      <p class={`status ${canBid && myBid === null && !iAmReady ? 'mine' : ''}`} aria-live="polite">
        {status}
      </p>

      {last && <RevealRow reveal={last} players={players} me={me} final={over} />}

      {playing && !over && (
        <p class="gt-rule">
          Kural: En yüksek teklif kazanır, ama aynı sayıyı başka biri de verdiyse o teklifler çakışır ve iptal olur.
        </p>
      )}

      {playing && !over && (
        <div class="gt-hand" role="group" aria-label="Elindeki teklif kartları. 1-9 ve 0 (10) tuşlarıyla da seçebilirsin.">
          {Array.from({ length: HAND_SIZE }, (_, i) => i + 1).map((card) => {
            const has = myHand.includes(card);
            return (
              <button
                key={card}
                type="button"
                class={`gt-card ${card === myBid ? 'picked' : ''} ${has ? '' : 'spent'}`}
                style={{ '--pc': colorOf(players.find((p) => p.id === me)?.color) } as any}
                disabled={!canBid || !has}
                onClick={() => bid(card)}
                aria-pressed={card === myBid}
                aria-label={`${card} teklif et`}
              >
                {card}
                {card === 10 && <small title="Klavye: 0">0</small>}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
