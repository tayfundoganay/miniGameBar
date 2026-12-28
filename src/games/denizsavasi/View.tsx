import { useEffect, useRef, useState } from 'preact/hooks';
import { createRng, randomSeed } from '../../core/rng';
import type { VersusViewProps } from '../../core/types';
import { colorOf } from '../../ui/colors';
import { N, SHIPS, answerFor, commitment, randomFleet, type Fleet, type Mark, type SeaAction, type SeaState } from './logic';

interface Secret {
  fleet: Fleet;
  salt: string;
}

const storeKey = (id: string, me: string) => `mgb.sea.${id}.${me}`;

/** Kept on the device, so the player finds their fleet again if the phone closes the tab mid-game. */
function loadSecret(id: string, me: string): Secret | null {
  try {
    return JSON.parse(localStorage.getItem(storeKey(id, me)) ?? 'null');
  } catch {
    return null;
  }
}

function newSalt(): string {
  const b = new Uint8Array(16);
  crypto.getRandomValues(b);
  return [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
}

function Grid({
  title,
  marks,
  ships,
  sunk,
  last,
  onPick,
  accent,
}: {
  title: string;
  marks: Record<number, Mark>;
  ships?: Fleet | null;
  sunk: number[][];
  last?: number | null;
  onPick?: (cell: number) => void;
  accent: string;
}) {
  const shipCells = new Set(ships?.flat() ?? []);
  const sunkCells = new Set(sunk.flat());
  return (
    <div class="sea">
      <h4>{title}</h4>
      <div class={`sea-grid ${onPick ? 'aim' : ''}`} style={{ '--accent': accent } as any}>
        {Array.from({ length: N * N }, (_, i) => {
          const m = marks[i];
          const cls = ['sea-cell', shipCells.has(i) ? 'ship' : '', m ?? '', sunkCells.has(i) ? 'sunk' : '', last === i ? 'last' : ''].join(' ');
          const canPick = onPick && !m;
          return (
            <button
              type="button"
              key={i}
              class={cls}
              disabled={!canPick}
              onClick={() => canPick && onPick!(i)}
              aria-label={`${String.fromCharCode(65 + Math.floor(i / N))}${(i % N) + 1}`}
            >
              {m === 'hit' ? '✹' : m === 'miss' ? '•' : ''}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function DenizSavasiView({ state, me, players, send, live }: VersusViewProps<SeaState, SeaAction>) {
  const mySeat = state.seats.indexOf(me);
  const opp = mySeat >= 0 ? 1 - mySeat : 1;
  const player = (seat: number) => players.find((p) => p.id === state.seats[seat]);
  const color = (seat: number) => colorOf(player(seat)?.color);
  const [secret, setSecret] = useState<Secret | null>(() => (mySeat >= 0 ? loadSecret(state.id, me) : null));
  const [draft, setDraft] = useState<Fleet>(() => secret?.fleet ?? randomFleet(createRng(randomSeed())));
  const answered = useRef(0);
  const revealed = useRef(false);
  const committed = mySeat >= 0 && !!state.commits[mySeat];

  // Defender's device answers shots automatically from its private fleet.
  useEffect(() => {
    const p = state.pending;
    if (!live || !secret || !p || p.by === mySeat || mySeat < 0) return;
    if (answered.current === state.shotNo) return;
    answered.current = state.shotNo;
    send({ t: 'answer', shotNo: state.shotNo, ...answerFor(secret.fleet, state.marks[mySeat], p.cell) });
  }, [state.shotNo, state.pending, secret, live]);

  // Reveal the fleet once someone's fleet is sunk, so the host can verify all answers.
  useEffect(() => {
    if (state.phase !== 'reveal' || !secret || mySeat < 0 || state.reveals[mySeat] || revealed.current) return;
    revealed.current = true;
    send({ t: 'reveal', fleet: secret.fleet, salt: secret.salt });
  }, [state.phase, secret]);

  const ready = () => {
    const s = { fleet: draft, salt: newSalt() };
    localStorage.setItem(storeKey(state.id, me), JSON.stringify(s));
    setSecret(s);
    send({ t: 'commit', hash: commitment(s.fleet, s.salt) });
  };

  if (state.phase === 'setup') {
    if (mySeat < 0) return <p class="spectate">Kaptanlar filolarını yerleştiriyor…</p>;
    return (
      <div class="deniz">
        <p class="status mine">{committed ? 'Filon hazır. Rakip bekleniyor…' : 'Filonu yerleştir. Gemilerin sadece senin cihazında kalır.'}</p>
        <Grid title="Senin filon" marks={{}} ships={secret?.fleet ?? draft} sunk={[]} accent={color(mySeat)} />
        {!committed && (
          <div class="actions">
            <button class="btn" type="button" onClick={() => setDraft(randomFleet(createRng(randomSeed())))}>
              🔀 Karıştır
            </button>
            <button class="btn primary" type="button" onClick={ready} disabled={!live}>
              Hazırım
            </button>
          </div>
        )}
        <p class="hint">Gemiler: {SHIPS.join(', ')} kare. Birbirine değmezler.</p>
      </div>
    );
  }

  const myTurn = live && state.phase === 'battle' && state.turn === mySeat && !state.pending;
  let status: string;
  if (state.phase === 'over') status = 'Savaş bitti';
  else if (state.phase === 'reveal') status = 'Filolar açılıyor, cevaplar doğrulanıyor…';
  else if (state.pending) status = state.pending.by === mySeat ? 'Atış yapıldı…' : 'Rakip ateş etti!';
  else if (myTurn) status = 'Sıra sende: rakip denizinde bir kareye ateş et';
  else if (mySeat < 0) status = `Sıra: ${player(state.turn)?.name ?? '?'} (izliyorsun)`;
  else status = `${player(state.turn)?.name ?? '?'} nişan alıyor…`;

  const lastOn = (seat: number) => (state.last?.target === seat ? state.last.cell : null);
  const shown = (seat: number) => (state.phase === 'over' ? state.reveals[seat] : seat === mySeat ? secret?.fleet : null);
  const seatsToShow = mySeat >= 0 ? [opp, mySeat] : [0, 1];

  return (
    <div class="deniz">
      <p class={`status ${myTurn ? 'mine' : ''}`} aria-live="polite">
        {status}
      </p>
      {mySeat >= 0 && !secret && <p class="error">Gemilerin bu cihazda bulunamadı. Bu tarayıcı sekmesinden devam etmelisin.</p>}
      <div class="sea-pair">
        {seatsToShow.map((seat) => (
          <Grid
            key={seat}
            title={seat === mySeat ? 'Senin denizin' : `${player(seat)?.name ?? '?'} denizi · batan ${state.sunk[seat].length}/${SHIPS.length}`}
            marks={state.marks[seat]}
            ships={shown(seat)}
            sunk={state.sunk[seat]}
            last={lastOn(seat)}
            onPick={myTurn && seat === opp ? (cell) => send({ t: 'shoot', cell }) : undefined}
            accent={color(seat)}
          />
        ))}
      </div>
    </div>
  );
}
