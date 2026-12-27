import type { VersusViewProps } from '../../core/types';
import { Head, Ready, Scores, pc, useBeat, usePeople } from '../parti/kit';
import { SEATS, active, busFare, busFor, fare, type DolmusAction, type DolmusSecret, type DolmusState } from './logic';
import './style.css';

const COLORS = ['#f2bd4b', '#7f9cf5', '#58b8a8', '#ee8573'];

function Passenger({ card, owner }: { card: number; owner?: string }) {
  const f = fare(card);
  return (
    <span class={`dm-pass f${f}`} style={owner ? pc(owner) : undefined}>
      <b>{card}</b>
      <small>{f} ₺</small>
    </span>
  );
}

export function DolmusView({ state, me, players, send, live, now, secret }: VersusViewProps<DolmusState, DolmusAction>) {
  useBeat();
  const people = usePeople(players, me);
  const mine = secret as DolmusSecret | null;
  const ids = active(state);
  const playing = live && ids.includes(me);
  const canPick = playing && state.phase === 'pick';
  const chooser = state.phase === 'choose' ? state.queue[0]?.p : undefined;
  const pick = state.picked.includes(me) ? (mine?.pick ?? null) : null;
  const target = pick !== null ? busFor(state.buses, pick) : -1;
  const last = state.last;

  const status = () => {
    if (state.phase === 'pick') {
      if (!playing) return 'Herkes gizlice yolcusunu seçiyor.';
      if (pick === null) return 'Bir yolcu seç. Hepsi aynı anda açılacak.';
      return `Yolcun ${pick}. Açılana kadar değiştirebilirsin (${state.picked.length}/${ids.length} hazır).`;
    }
    if (chooser) return chooser === me ? 'Yolcun hepsinden küçük: ücretini ödeyeceğin dolmuşa dokun!' : `${people.real(chooser)} hangi dolmuşu ödeyeceğini seçiyor…`;
    if (last?.paid) return `💸 ${last.p === me ? `Dolmuşun parası senden: ${last.paid} ₺` : `${people.real(last.p)} dolmuşun parasını ödedi: ${last.paid} ₺`}`;
    if (last) return `${people.name(last.p)}: ${last.card} numara yerine oturdu.`;
    return state.phase === 'board' ? 'Yolcular açıldı, biniyorlar…' : '';
  };

  return (
    <div class="prt dm">
      <Head title={state.phase === 'summary' ? `${state.hand}. el bitti` : `${state.hand}/${state.hands}. el`} note={state.phase === 'summary' ? 'Bu elde ödenenler' : `Elde ${state.left} yolcu kaldı`} end={state.phase === 'board' ? 0 : state.phaseEnd} now={now()} />

      {state.phase === 'summary' ? (
        <div class="prt-panel center">
          {ids
            .slice()
            .sort((a, b) => state.paid[a] - state.paid[b])
            .map((p) => (
              <div key={p} class="dm-paid" style={pc(people.color(p))}>
                <span class="prt-dot" />
                <span class="prt-pname">{people.name(p)}</span>
                <b>{state.paid[p] ? `−${state.paid[p]} ₺` : 'Hiç ödemedi 👏'}</b>
              </div>
            ))}
          <Ready done={state.ready} all={ids} me={live ? me : ''} onReady={() => send({ t: 'ready' })} label={state.hand < state.hands ? 'Sıradaki el ▶' : 'Sonuçlar ▶'} />
        </div>
      ) : (
        <>
          <div class="dm-road">
            {state.buses.map((bus, i) => {
              const choose = chooser === me && live;
              const hit = last?.bus === i;
              return (
                <button
                  key={i}
                  type="button"
                  class={`dm-bus ${choose ? 'can' : ''} ${canPick && target === i ? 'target' : ''} ${bus.length >= SEATS ? 'full' : ''} ${hit && last?.paid ? 'paid' : ''}`}
                  style={{ '--bus': COLORS[i] } as Record<string, string>}
                  disabled={!choose}
                  onClick={() => send({ t: 'bus', bus: i })}
                  aria-label={`${i + 1}. dolmuş, ${bus.length} yolcu, toplam ${busFare(bus)} ₺`}
                >
                  <span class="dm-seats">
                    {Array.from({ length: SEATS }, (_, k) => (
                      <span key={bus[k] ?? `e${k}`} class={`dm-seat ${hit && k === bus.length - 1 ? 'new' : ''}`}>
                        {bus[k] !== undefined && <Passenger card={bus[k]} owner={hit && k === bus.length - 1 ? people.color(last!.p) : undefined} />}
                      </span>
                    ))}
                  </span>
                  <span class="dm-total">
                    <b>{busFare(bus)} ₺</b>
                    <small>{bus.length >= SEATS ? 'DOLU!' : `${SEATS - bus.length} yer`}</small>
                  </span>
                </button>
              );
            })}
          </div>

          <p class={`status ${(canPick && pick === null) || chooser === me ? 'mine' : ''}`}>{status()}</p>

          {state.turn.length > 0 && state.phase !== 'pick' ? (
            <div class="dm-queue" aria-label="Açılan yolcular">
              {state.turn.map((q) => (
                <span key={q.p} class={`dm-q ${state.queue.some((w) => w.p === q.p) ? '' : 'done'} ${state.queue[0]?.p === q.p ? 'next' : ''}`}>
                  <Passenger card={q.card} owner={people.color(q.p)} />
                  <small>{people.name(q.p)}</small>
                </span>
              ))}
            </div>
          ) : (
            mine && (
              <div class="dm-hand" data-fit-end role="group" aria-label="Elindeki yolcular">
                {mine.cards.map((c) => (
                  <button key={c} type="button" class={`dm-card ${pick === c ? 'on' : ''}`} disabled={!canPick} aria-pressed={pick === c} onClick={() => send({ t: 'pick', card: c })}>
                    <Passenger card={c} />
                  </button>
                ))}
              </div>
            )
          )}
        </>
      )}
      <Scores ids={state.players} scores={state.money} gone={state.gone} people={people} me={me} unit=" ₺" mark={(p) => (state.phase === 'pick' && state.picked.includes(p) ? '✔' : state.asleep.includes(p) ? '😴' : null)} />
    </div>
  );
}
