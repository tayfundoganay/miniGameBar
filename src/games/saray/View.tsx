import { useEffect, useState } from 'preact/hooks';
import type { PlayerId, VersusViewProps } from '../../core/types';
import { Cube, Head, pc, useBeat, usePeople } from '../parti/kit';
import { COPIES, KILL_COST, MOVES, MUST_COUP, PERSON, ROLES, active, askable, blocksFor, canMove, levelOf, type Event, type Kind, type Role, type SarayAction, type SarayState } from './logic';
import './style.css';

const HINT: Record<Kind, string> = {
  harclik: '+1 altın, kimse karışamaz',
  ihsan: '+2 altın, Defterdar engeller',
  vergi: '+3 altın',
  yagma: 'birinden 2 altın al',
  suikast: `${KILL_COST} altın: bir adam düşür`,
  degisim: 'adamlarını değiştir',
  darbe: 'engellenemez',
};
const ORDER: Kind[] = ['harclik', 'ihsan', 'vergi', 'yagma', 'suikast', 'degisim', 'darbe'];

function Person({ role, small, lost }: { role: Role | null; small?: boolean; lost?: boolean }) {
  return (
    <span class={`sr-person ${role ?? 'back'} ${small ? 'small' : ''} ${lost ? 'lost' : ''}`}>
      <i>{role ? PERSON[role].icon : '👤'}</i>
      {!small && role && <b>{PERSON[role].name}</b>}
    </span>
  );
}

export function SarayView({ state, me, players, send, live, now, secret }: VersusViewProps<SarayState, SarayAction>) {
  useBeat();
  const people = usePeople(players, me);
  const hand = (secret as Role[] | null) ?? [];
  const ids = active(state);
  const playing = live && ids.includes(me);
  const [aim, setAim] = useState<Kind | null>(null);
  const [kept, setKept] = useState<number[]>([]);
  useEffect(() => {
    setAim(null);
    setKept([]);
  }, [state.step]);

  const s = state.step;
  const m = state.move;
  const myTurn = playing && state.phase === 'turn' && state.turn === me;
  const asked = playing && askable(state).includes(me) && !state.passed.includes(me);
  const claim = state.phase === 'block' ? state.blocker?.role : state.doubt && m ? MOVES[m.k].claim : undefined;
  const claimer = state.phase === 'block' ? state.blocker?.by : m?.by;
  const losing = playing && state.phase === 'lose' && state.loser?.p === me;
  const swapping = playing && state.phase === 'swap' && state.turn === me;
  const cost = levelOf(state).coup;

  const say = (e: Event): string => {
    const N = people.real;
    switch (e.t) {
      case 'move': {
        const x = MOVES[e.k];
        return `${x.icon} ${N(e.by)}: ${x.name}${e.target ? ` → ${N(e.target)}` : ''}${x.claim ? ` (“${PERSON[x.claim].name} bende”)` : ''}`;
      }
      case 'block':
        return `✋ ${N(e.by)} engelliyor: “${PERSON[e.role].name} bende”`;
      case 'caught':
        return `🤥 ${N(e.by)} yakaladı! ${N(e.liar)} yalan söylüyormuş, ${PERSON[e.role].name} yok.`;
      case 'honest':
        return `😇 ${N(e.who)} doğru söylüyormuş, ${PERSON[e.role].name} varmış. ${N(e.by)} yanıldı!`;
      case 'lost':
        return `💔 ${N(e.p)} kaybetti: ${PERSON[e.role].icon} ${PERSON[e.role].name}${e.out ? ' ve saraydan elendi!' : ''}`;
      case 'done':
        return e.k === 'degisim' ? `📜 ${N(e.by)} adamlarını değiştirdi.` : e.k === 'yagma' ? `🏴‍☠️ ${N(e.by)}, ${N(e.target!)} oyuncusundan ${e.n} altın aldı.` : `🪙 ${N(e.by)} ${e.n} altın aldı.`;
      case 'stopped':
        return `🚫 ${N(e.by)} oyuncusunun hamlesi boşa gitti: ${MOVES[e.k].name}`;
    }
  };

  const title = () => {
    if (state.phase === 'over') return `👑 ${people.real(ids[0] ?? '')} sarayın tek hâkimi!`;
    if (state.phase === 'turn') return myTurn ? 'Sıra sende, hamleni seç' : `Sıra ${people.real(state.turn)} oyuncusunda`;
    if (state.phase === 'lose') return losing ? 'Bir adamını kaybediyorsun, birini seç' : `${people.real(state.loser!.p)} bir adamını kaybediyor…`;
    if (state.phase === 'swap') return swapping ? `Tutacağın ${state.count[me]} kişiyi seç` : `${people.real(state.turn)} adamlarını değiştiriyor…`;
    if (state.phase === 'block') return `✋ ${people.name(claimer!)}: “${PERSON[claim!].name} bende, engelliyorum”`;
    return `${MOVES[m!.k].icon} ${people.name(m!.by)}: ${MOVES[m!.k].name}${m!.target ? ` → ${people.name(m!.target)}` : ''}`;
  };

  const tapPlayer = (p: PlayerId) => aim && send({ t: 'move', k: aim, target: p, s });
  const toggle = (i: number) => {
    if (losing) return send({ t: 'lose', i, s });
    if (!swapping) return;
    const next = kept.includes(i) ? kept.filter((x) => x !== i) : [...kept, i].slice(-state.count[me]);
    setKept(next);
  };

  return (
    <div class="prt sr">
      <Head title={title()} note={state.phase === 'react' && m && MOVES[m.k].claim && state.doubt ? `“${PERSON[MOVES[m.k].claim!].name} bende” diyor. İnanıyor musun?` : ' '} end={state.phaseEnd} now={now()} />

      <div class="sr-table">
        {state.players.map((p) => {
          const can = !!aim && p !== me && ids.includes(p);
          return (
            <button key={p} type="button" class={`prt-person sr-seat ${state.turn === p && state.phase !== 'over' ? 'on' : ''} ${can ? 'can' : ''} ${ids.includes(p) ? '' : 'out'}`} style={pc(people.color(p))} disabled={!can} onClick={() => tapPlayer(p)}>
              <Cube id={p} people={people} icon={ids.includes(p) ? undefined : '💀'} />
              <span>
                <b>
                  {people.name(p)}
                  {state.asleep.includes(p) && ' 😴'}
                </b>
                <small>
                  🪙 {state.gold[p]}
                  {state.passed.includes(p) ? ' · ✔' : ''}
                </small>
              </span>
              <span class="sr-people" aria-label={`${state.count[p]} adamı var`}>
                {state.lost[p].map((r, i) => (
                  <Person key={`l${i}`} role={r} small lost />
                ))}
                {Array.from({ length: state.gone.includes(p) ? 0 : state.count[p] }, (_, i) => (
                  <Person key={i} role={null} small />
                ))}
              </span>
            </button>
          );
        })}
      </div>

      <ol class="sr-log" aria-live="polite">
        {state.log.slice(-3).map((e, i, l) => (
          <li key={state.log.length + '-' + i + '-' + s} class={i === l.length - 1 ? 'new' : ''}>
            {say(e)}
          </li>
        ))}
        {!state.log.length && <li class="muted">Saray sakin. Şimdilik…</li>}
      </ol>

      {asked && (
        <div class="prt-row sr-answer">
          <button type="button" class="btn" onClick={() => send({ t: 'pass', s })}>
            👌 Karışma
          </button>
          {blocksFor(state, me).map((r) => (
            <button key={r} type="button" class={`btn ${hand.includes(r) ? 'have' : ''}`} onClick={() => send({ t: 'block', role: r, s })}>
              ✋ {PERSON[r].icon} {PERSON[r].name} ile engelle
            </button>
          ))}
          {claim && claimer !== me && (
            <button type="button" class="btn danger" onClick={() => send({ t: 'liar', s })}>
              🤥 Yalan!
            </button>
          )}
        </div>
      )}
      {playing && (state.phase === 'react' || state.phase === 'block') && !asked && <p class="status">Diğerleri düşünüyor…</p>}

      {myTurn && (
        <>
          <div class="sr-moves">
            {ORDER.map((k) => {
              const x = MOVES[k];
              return (
                <button key={k} type="button" class={`sr-move ${aim === k ? 'on' : ''} ${x.claim && hand.includes(x.claim) ? 'have' : ''}`} disabled={!canMove(state, me, k)} aria-pressed={aim === k} onClick={() => (x.target ? setAim(aim === k ? null : k) : send({ t: 'move', k, s }))}>
                  <b>
                    {x.icon} {x.name}
                    {k === 'darbe' ? ` (${cost} 🪙)` : ''}
                  </b>
                  <small>{HINT[k]}</small>
                  {x.claim && <em>{hand.includes(x.claim) ? '✔ sende var' : `blöf: ${PERSON[x.claim].name} yok`}</em>}
                </button>
              );
            })}
          </div>
          <p class="status mine">{aim ? 'Hedefini seç: yukarıda bir oyuncuya dokun.' : state.gold[me] >= MUST_COUP ? `${MUST_COUP} altının var, darbe yapmak zorundasın!` : ' '}</p>
        </>
      )}

      {hand.length > 0 && (
        <div class="sr-mine">
          <small class="muted">{swapping ? 'Tutmak istediklerine dokun' : losing ? 'Kaybedeceğine dokun' : 'Senin adamların (kimse görmüyor)'}</small>
          <div class="prt-row">
            {hand.map((r, i) => (
              <button key={i} type="button" class={`sr-card ${kept.includes(i) ? 'on' : ''} ${losing ? 'risk' : ''}`} disabled={!losing && !swapping} onClick={() => toggle(i)}>
                <Person role={r} />
                <small>{PERSON[r].power}</small>
              </button>
            ))}
          </div>
          {swapping && (
            <button type="button" class="btn primary" disabled={kept.length !== state.count[me]} onClick={() => send({ t: 'keep', i: kept, s })}>
              Bunları tut
            </button>
          )}
        </div>
      )}

      <details class="hint">
        <summary>Sarayda kim ne yapar?</summary>
        <ul class="sr-help">
          {ROLES.map((r) => (
            <li key={r}>
              {PERSON[r].icon} <b>{PERSON[r].name}</b>: {PERSON[r].power} <i>({Object.values(state.lost).flat().filter((x) => x === r).length}/{COPIES} açıldı)</i>
            </li>
          ))}
        </ul>
      </details>
    </div>
  );
}
