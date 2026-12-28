import { useEffect, useState } from 'preact/hooks';
import type { Player, PlayerId, VersusViewProps } from '../../core/types';
import { colorOf } from '../../ui/colors';
import {
  BUY_PRICE,
  EVENTS,
  GOODS,
  GOOD_ICONS,
  GOOD_NAMES,
  MAX_OFFERS,
  SELL_PRICE,
  active,
  emptyLot,
  hasBag,
  hasLot,
  lotEmpty,
  orderValue,
  workshopCost,
  type Bag,
  type KervanAction,
  type KervanState,
  type Lot,
  type Offer,
} from './logic';
import './style.css';

function LotView({ lot }: { lot: Lot }) {
  if (lotEmpty(lot)) return <span class="muted">hiçbir şey</span>;
  return (
    <span class="kv-lot">
      {GOODS.filter((g) => lot[g] > 0).map((g) => (
        <span key={g} title={GOOD_NAMES[g]}>
          {lot[g]}
          {GOOD_ICONS[g]}
        </span>
      ))}
      {lot.altin > 0 && <span title="Altın">{lot.altin}🪙</span>}
    </span>
  );
}

function BagIcons({ bag, have }: { bag: Bag; have?: Bag }) {
  return (
    <span class="kv-need">
      {GOODS.flatMap((g) =>
        Array.from({ length: bag[g] }, (_, i) => (
          <span key={`${g}${i}`} class={have && have[g] <= i ? 'missing' : ''} title={GOOD_NAMES[g]}>
            {GOOD_ICONS[g]}
          </span>
        )),
      )}
    </span>
  );
}

function Stepper({ lot, set, max, label }: { lot: Lot; set: (l: Lot) => void; max?: Lot; label: string }) {
  const keys = [...GOODS, 'altin'] as const;
  return (
    <div class="kv-stepper" aria-label={label}>
      {keys.map((k) => {
        const cap = max ? max[k] : 99;
        return (
          <div key={k} class={`kv-step ${lot[k] ? 'on' : ''}`}>
            <span class="kv-step-icon" title={k === 'altin' ? 'Altın' : GOOD_NAMES[k]}>
              {k === 'altin' ? '🪙' : GOOD_ICONS[k]}
            </span>
            <button type="button" class="btn small ghost" disabled={lot[k] <= 0} onClick={() => set({ ...lot, [k]: lot[k] - 1 })} aria-label="azalt">
              −
            </button>
            <b>{lot[k]}</b>
            <button type="button" class="btn small ghost" disabled={lot[k] >= cap} onClick={() => set({ ...lot, [k]: lot[k] + 1 })} aria-label="artır">
              +
            </button>
          </div>
        );
      })}
    </div>
  );
}

function Composer({ state, me, players, send }: { state: KervanState; me: PlayerId; players: Player[]; send: (a: KervanAction) => void }) {
  const [give, setGive] = useState<Lot>(emptyLot());
  const [want, setWant] = useState<Lot>(emptyLot());
  const [to, setTo] = useState<string>('');
  const m = state.merchants[me];
  const max: Lot = { ...m.goods, altin: m.gold };
  const mine = state.offers.filter((o) => o.from === me).length;
  const others = active(state).filter((p) => p !== me);
  const target = to && others.includes(to) ? to : null;
  const ok = hasLot(m, give) && !(lotEmpty(give) && lotEmpty(want)) && mine < MAX_OFFERS;
  const submit = () => {
    if (!ok) return;
    send({ t: 'offer', to: target, give, want });
    setGive(emptyLot());
    setWant(emptyLot());
  };
  return (
    <div class="kv-composer">
      <div class="kv-comp-row">
        <span class="kv-comp-label">Veriyorum</span>
        <Stepper lot={give} set={setGive} max={max} label="Vereceklerin" />
      </div>
      <div class="kv-comp-row">
        <span class="kv-comp-label">İstiyorum</span>
        <Stepper lot={want} set={setWant} label="İstediklerin" />
      </div>
      <div class="kv-comp-send">
        <select value={target ?? ''} onChange={(e) => setTo((e.target as HTMLSelectElement).value)} aria-label="Kime">
          <option value="">Herkese</option>
          {others.map((p) => (
            <option key={p} value={p}>
              {players.find((x) => x.id === p)?.name ?? '?'}
            </option>
          ))}
        </select>
        <button class="btn primary" type="button" disabled={!ok} onClick={submit}>
          Teklif ver
        </button>
        <small class="muted">
          {mine}/{MAX_OFFERS} açık teklif
        </small>
      </div>
    </div>
  );
}

/** Phones show one part of the market at a time; wide screens show them all. */
type Tab = 'siparis' | 'takas' | 'depo' | 'tuccar';

export function KervanView({ state, me, players, send, live, now }: VersusViewProps<KervanState, KervanAction>) {
  const [, setT] = useState(0);
  const [tab, setTab] = useState<Tab>('siparis');
  useEffect(() => {
    const t = setInterval(() => setT((x) => x + 1), 250);
    return () => clearInterval(t);
  }, []);
  const name = (id: PlayerId | null) => (id === me ? 'Sen' : (players.find((p) => p.id === id)?.name ?? '?'));
  const color = (id: PlayerId) => colorOf(players.find((p) => p.id === id)?.color);
  const playing = state.order.includes(me) && !state.gone.includes(me);
  const can = live && playing && state.phase === 'trade';
  const m = playing ? state.merchants[me] : null;
  const remaining = state.phaseEnd ? Math.max(0, Math.ceil((state.phaseEnd - now()) / 1000)) : null;
  const ev = EVENTS[state.event];
  const alive = active(state);
  const iReady = state.ready.includes(me);
  const storm = state.event === 'firtina';
  const cost = workshopCost(state.event);
  const ranked = state.order.slice().sort((a, b) => state.merchants[b].gold - state.merchants[a].gold);
  const fmt = (text: string) => text.replace(/@(\S+)/g, (_, id: string) => name(id));

  const forMe = state.offers.filter((o) => o.from !== me && (o.to === null || o.to === me));
  const myOffers = state.offers.filter((o) => o.from === me);
  const between = state.offers.filter((o) => o.from !== me && o.to !== null && o.to !== me);

  const deliverable = m ? state.orders.filter((o) => hasBag(m, o.need)).length : 0;
  const tabs: { id: Tab; icon: string; label: string; count?: number; hint?: string }[] = [
    { id: 'siparis', icon: '📜', label: 'Sipariş', count: deliverable, hint: 'teslim edebileceğin sipariş' },
    { id: 'takas', icon: '🤝', label: 'Takas', count: playing ? forMe.length : 0, hint: 'sana açık teklif' },
    ...(m ? [{ id: 'depo' as const, icon: '🏪', label: 'Depo' }] : []),
    { id: 'tuccar', icon: '🧭', label: 'Tüccarlar' },
  ];
  // A player who left the game has no depot any more.
  const shown = tabs.some((t) => t.id === tab) ? tab : 'siparis';
  const panel = (id: Tab) => `kv-panel ${shown === id ? 'kv-shown' : ''}`;

  const offerRow = (o: Offer, kind: 'in' | 'mine' | 'other') => {
    const seller = state.merchants[o.from];
    const valid = hasLot(seller, o.give);
    const affordable = m ? hasLot(m, o.want) : false;
    return (
      <li key={o.id} class={`kv-offer ${valid ? '' : 'stale'}`}>
        <span class="dot" style={{ background: color(o.from) }} />
        <span class="kv-offer-text">
          <b>{name(o.from)}</b> {o.to ? <>→ <b>{name(o.to)}</b></> : <span class="muted">→ herkes</span>}: <LotView lot={o.give} /> verir,{' '}
          <LotView lot={o.want} /> ister
        </span>
        {kind === 'in' && (
          <>
            <button class="btn small primary" type="button" disabled={!can || !valid || !affordable} onClick={() => send({ t: 'accept', id: o.id })} title={!affordable ? 'İstenenler sende yok' : undefined}>
              Kabul
            </button>
            {o.to === me && (
              <button class="btn small ghost" type="button" disabled={!can} onClick={() => send({ t: 'decline', id: o.id })}>
                Reddet
              </button>
            )}
          </>
        )}
        {kind === 'mine' && (
          <button class="btn small ghost" type="button" disabled={!can} onClick={() => send({ t: 'cancel', id: o.id })}>
            Geri çek
          </button>
        )}
      </li>
    );
  };

  return (
    <div class="kv" data-phase={state.phase}>
      <div class="kv-top">
        <div class="kv-round">
          <small class="muted">Tur</small>
          <b>
            {Math.min(state.round, state.rounds)}/{state.rounds}
          </b>
        </div>
        <div class={`kv-event ev-${state.event}`}>
          <span class="kv-event-icon">{ev.icon}</span>
          <div>
            <b>{ev.title}</b>
            <small>{ev.text}</small>
          </div>
        </div>
        <div class={`kv-timer ${remaining !== null && remaining <= 10 && state.phase === 'trade' ? 'low' : ''}`}>
          {state.phase === 'over' ? '🏁' : (remaining ?? '…')}
        </div>
      </div>

      {state.phase === 'trade' && playing && (
        <div class="kv-ready">
          <button class={`btn ${iReady ? '' : 'primary'}`} type="button" disabled={!live} onClick={() => send({ t: 'ready', on: !iReady })}>
            {iReady ? '↩ Vazgeç, devam ediyorum' : '✋ Bu turda işim bitti'}
          </button>
          <small class="muted">
            {state.ready.length}/{alive.length} tüccar hazır
            <span class="kv-ready-more"> · herkes hazır olunca ya da süre bitince yeni tur başlar</span>
          </small>
        </div>
      )}

      {state.phase !== 'trade' && (
        <div class="kv-summary">
          <h3>{state.phase === 'over' ? '🏁 Pazar kapandı!' : `${state.round}. tur bitti`}</h3>
          <ol>
            {ranked.map((id, i) => {
              const gain = state.merchants[id].gold - (state.roundStart[id] ?? state.merchants[id].gold);
              return (
                <li key={id}>
                  <span class="muted">{i + 1}.</span> <span class="dot" style={{ background: color(id) }} /> {name(id)}
                  <b>{state.merchants[id].gold} 🪙</b>
                  {state.phase === 'summary' && <span class={gain > 0 ? 'up' : gain < 0 ? 'down' : 'muted'}>{gain > 0 ? `+${gain}` : gain}</span>}
                  {state.phase === 'over' && <span class="muted">{state.merchants[id].delivered} sipariş</span>}
                </li>
              );
            })}
          </ol>
          {state.phase === 'summary' && <p class="hint">Yeni tur birazdan: atölyeler üretiyor…</p>}
        </div>
      )}

      {m && (
        <div class="kv-stock" aria-label="Elindekiler">
          {GOODS.map((g) => (
            <span key={g} class={m.goods[g] ? '' : 'none'} title={GOOD_NAMES[g]}>
              {GOOD_ICONS[g]} <b>{m.goods[g]}</b>
            </span>
          ))}
          <span title="Altın">
            🪙 <b class="kv-gold">{m.gold}</b>
          </span>
        </div>
      )}

      <div class="seg kv-tabs" role="group" aria-label="Pazar bölümleri">
        {tabs.map((t) => (
          <button key={t.id} type="button" class={shown === t.id ? 'on' : ''} aria-pressed={shown === t.id} onClick={() => setTab(t.id)}>
            <span aria-hidden="true">{t.icon}</span>
            {t.label}
            {!!t.count && (
              <b class="kv-tab-count" aria-label={`${t.count} ${t.hint}`}>
                {t.count}
              </b>
            )}
          </button>
        ))}
      </div>

      <div class="kv-main">
        <div class="kv-col">
          <section class={panel('siparis')}>
            <h4>📜 Siparişler</h4>
            <div class="kv-orders">
              {state.orders.map((o) => {
                const value = orderValue(o, state.event);
                const ok = !!m && hasBag(m, o.need);
                return (
                  <div key={o.id} class={`kv-order ${ok ? 'ok' : ''}`}>
                    <BagIcons bag={o.need} have={m?.goods} />
                    <div class="kv-order-foot">
                      <b class="kv-gold">{value} 🪙</b>
                      {o.age >= 1 && <small class="muted" title="En eski sipariş tur sonunda pazardan kalkar">⏳</small>}
                      <button class="btn small primary" type="button" disabled={!can || !ok} onClick={() => send({ t: 'fill', id: o.id })}>
                        Teslim et
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          <section class={panel('takas')}>
            <h4>🤝 Takas</h4>
            {forMe.length + myOffers.length + between.length === 0 && <p class="hint">Henüz teklif yok. Aşağıdan ilk teklifi sen ver.</p>}
            <ul class="kv-offers">
              {forMe.map((o) => offerRow(o, 'in'))}
              {myOffers.map((o) => offerRow(o, 'mine'))}
              {between.map((o) => offerRow(o, 'other'))}
            </ul>
            {can && <Composer key={state.round} state={state} me={me} players={players} send={send} />}
          </section>
        </div>

        <div class="kv-col side">
          {m && (
            <section class={`${panel('depo')} kv-depot`}>
              <h4>
                🏪 Depon: <span class="kv-gold">{m.gold} 🪙</span>
              </h4>
              <table>
                <thead>
                  <tr>
                    <th />
                    <th title="Elindeki">Mal</th>
                    <th title="Her tur üretilen">Atölye</th>
                    <th>Liman</th>
                  </tr>
                </thead>
                <tbody>
                  {GOODS.map((g) => (
                    <tr key={g}>
                      <td>
                        {GOOD_ICONS[g]} {GOOD_NAMES[g]}
                      </td>
                      <td>
                        <b>{m.goods[g]}</b>
                      </td>
                      <td>
                        {m.workshops[g] > 0 ? `+${m.workshops[g]}` : '·'}{' '}
                        <button class="btn small ghost" type="button" disabled={!can || m.gold < cost} onClick={() => send({ t: 'build', g })} title={`${cost} altına ${GOOD_NAMES[g]} atölyesi kur: her tur +1`}>
                          🔨
                        </button>
                      </td>
                      <td class="kv-bank">
                        <button class="btn small ghost" type="button" disabled={!can || storm || m.goods[g] < 1} onClick={() => send({ t: 'sell', g })} title={`Sat: +${SELL_PRICE} altın`}>
                          Sat
                        </button>
                        <button class="btn small ghost" type="button" disabled={!can || storm || m.gold < BUY_PRICE} onClick={() => send({ t: 'buy', g })} title={`Al: ${BUY_PRICE} altın`}>
                          Al
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p class="hint">
                Liman: sat +{SELL_PRICE}, al −{BUY_PRICE} altın{storm ? ' (fırtına: kapalı)' : ''}. 🔨 Atölye {cost} altın, her tur +1 mal.
              </p>
            </section>
          )}

          <section class={panel('tuccar')}>
            <h4>🧭 Tüccarlar</h4>
            <ul class="kv-rivals">
              {ranked.map((id) => {
                const r = state.merchants[id];
                const p = players.find((x) => x.id === id);
                return (
                  <li key={id} class={`${id === me ? 'me' : ''} ${state.gone.includes(id) || (p && !p.connected) ? 'away' : ''}`}>
                    <div class="kv-rival-head">
                      <span class="dot" style={{ background: color(id) }} />
                      <span class="pname">
                        {p?.name ?? '?'}
                        {id === me && <em> (sen)</em>}
                      </span>
                      {state.ready.includes(id) && state.phase === 'trade' && <span title="Hazır">✋</span>}
                      <b class="kv-gold">{r.gold} 🪙</b>
                    </div>
                    <div class="kv-rival-goods">
                      {GOODS.map((g) => (
                        <span key={g} title={`${GOOD_NAMES[g]}: ${r.goods[g]} mal, ${r.workshops[g]} atölye`}>
                          {GOOD_ICONS[g]}
                          {r.goods[g]}
                          {r.workshops[g] > 0 && <sup>+{r.workshops[g]}</sup>}
                        </span>
                      ))}
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>

          <section class={`${panel('tuccar')} kv-log`}>
            <h4>📰 Pazar haberleri</h4>
            <ol>
              {state.log
                .slice(-8)
                .reverse()
                .map((l) => (
                  <li key={l.n}>{fmt(l.text)}</li>
                ))}
            </ol>
          </section>
        </div>
      </div>
    </div>
  );
}
