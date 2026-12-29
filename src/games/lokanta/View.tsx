import { useEffect, useState } from 'preact/hooks';
import type { PlayerId, VersusViewProps } from '../../core/types';
import { colorOf } from '../../ui/colors';
import { press } from '../arena/kit';
import { CHOP_MS, COOK_MS, H, LEVELS, RECIPES, STEP_MS, W, active, isPlate, isStation, kind, partsOf, stars, target, type Cook, type Item, type LokantaAction, type LokantaState } from './logic';
import './style.css';

const ICONS: Record<string, string> = { domates: '🍅', marul: '🥬', et: '🥩', ekmek: '🍞' };
const NAMES: Record<string, string> = { domates: 'domates', marul: 'marul', et: 'et', ekmek: 'ekmek' };
const STATIONS: Record<string, [icon: string, label: string]> = {
  D: ['🍅', 'Domates kasası'],
  M: ['🥬', 'Marul kasası'],
  E: ['🥩', 'Et kasası'],
  B: ['🍞', 'Ekmek kasası'],
  K: ['🔪', 'Kesme tahtası'],
  O: ['🔥', 'Ocak'],
  P: ['🍽️', 'Tabaklar'],
  T: ['', 'Tezgâh'],
  S: ['🛎️', 'Servis'],
  C: ['🗑️', 'Çöp'],
};

function itemName(i: Item): string {
  if (i === 'yanik') return 'yanmış yemek';
  if (isPlate(i)) return partsOf(i).length ? `tabak (${partsOf(i).map(itemName).join(', ')})` : 'boş tabak';
  const [base, how] = i.split('.');
  return `${how === 'd' ? 'doğranmış ' : how === 'p' ? 'pişmiş ' : ''}${NAMES[base] ?? base}`;
}

/** An ingredient with a small badge: 🔪 chopped, 🔥 cooked. */
function Food({ item }: { item: Item }) {
  if (item === 'yanik') return <span class="lkn-food">💨</span>;
  if (isPlate(item))
    return (
      <span class="lkn-plate">
        {partsOf(item).map((p) => (
          <Food key={p} item={p} />
        ))}
      </span>
    );
  const [base, how] = item.split('.');
  return (
    <span class={`lkn-food ${how ?? ''}`}>
      {ICONS[base]}
      {how && <i>{how === 'd' ? '🔪' : '🔥'}</i>}
    </span>
  );
}

/** Where a cook is right now, between cells too. */
function place(c: Cook, t: number): [number, number] {
  const f = Math.max(0, Math.min(c.path.length - 1, (t - c.at) / STEP_MS));
  const a = c.path[Math.floor(f)];
  const b = c.path[Math.ceil(f)];
  const k = f - Math.floor(f);
  return [(a % W) * (1 - k) + (b % W) * k, Math.floor(a / W) * (1 - k) + Math.floor(b / W) * k];
}

const box = (x: number, y: number) => ({ left: `${(x * 100) / W}%`, top: `${(y * 100) / H}%` });

export function LokantaView({ state, me, players, send, live, now }: VersusViewProps<LokantaState, LokantaAction>) {
  const [, setT] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setT((x) => x + 1), 80);
    return () => clearInterval(t);
  }, []);
  const [asked, setAsked] = useState<number | null>(null);
  const t = now();
  const L = LEVELS[state.level];
  const playing = live && !state.done && active(state).includes(me);
  const countdown = state.startAt > t ? Math.ceil((state.startAt - t) / 1000) : 0;
  const canAct = playing && !countdown;
  const mine = state.cooks[me];
  const remaining = state.endAt ? Math.max(0, Math.ceil((state.endAt - t) / 1000)) : null;
  const name = (id: PlayerId) => (id === me ? 'Sen' : (players.find((p) => p.id === id)?.name ?? '?'));
  const color = (id: PlayerId) => colorOf(players.find((p) => p.id === id)?.color);
  const goal = target(state);
  const n = stars(state);

  // Show the tapped station at once, until the host has answered.
  useEffect(() => {
    if (asked === null) return;
    const id = setTimeout(() => setAsked(null), 600);
    return () => clearTimeout(id);
  }, [asked]);
  const heading = mine?.go ?? asked;

  const tap = (cell: number) => {
    if (!canAct) return;
    setAsked(cell);
    send({ t: 'use', cell });
  };

  let status: string;
  if (state.done) status = `Mutfak kapandı: ${state.served} tabak, ${state.points} puan`;
  else if (countdown) status = `Hazırlan… ${countdown}`;
  else if (!playing) status = 'İzliyorsun';
  else if (mine.work !== null) status = '🔪 Doğruyorsun, bekle…';
  else if (mine.hand) status = `Elinde: ${itemName(mine.hand)}`;
  else status = 'Elin boş. Bir kasaya, ocağa ya da tabağa dokun';

  const cells = [];
  for (let c = 0; c < W * H; c++) {
    const k = kind(state, c);
    const pos = box(c % W, Math.floor(c / W));
    if (!isStation(k)) {
      cells.push(<div key={c} class={`lkn-cell ${k === '#' ? 'wall' : 'floor'}`} style={pos} />);
      continue;
    }
    const slot = state.slots[c];
    const [icon, label] = STATIONS[k];
    let bar: number | null = null;
    let mood = '';
    if (slot?.item && k === 'K' && slot.left > 0) bar = 1 - Math.max(0, slot.left - (slot.by ? t - slot.since : 0)) / CHOP_MS;
    if (slot?.item && k === 'O') {
      const gone = t - slot.since;
      if (slot.item.endsWith('.d')) [bar, mood] = [Math.min(1, gone / COOK_MS), 'cooking'];
      else if (slot.item.endsWith('.p')) [bar, mood] = [1 - Math.min(1, (gone - COOK_MS) / L.burn), gone - COOK_MS > L.burn * 0.55 ? 'danger' : 'ready'];
      else mood = 'burnt';
    }
    cells.push(
      <button
        key={c}
        type="button"
        class={`lkn-cell lkn-st k-${k} ${mood} ${heading === c ? 'goal' : ''}`}
        style={pos}
        disabled={!canAct}
        aria-label={slot?.item ? `${label}: ${itemName(slot.item)}` : label}
        title={label}
        {...press(() => tap(c))}
      >
        {slot?.item ? <Food item={slot.item} /> : <span class="lkn-icon">{icon}</span>}
        {slot?.item && k === 'O' && <em class="lkn-flame">🔥</em>}
        {bar !== null && (
          <span class="lkn-bar">
            <i style={{ width: `${bar * 100}%` }} />
          </span>
        )}
      </button>,
    );
  }

  return (
    <div class="ar lkn">
      <div class="ar-head">
        <div class={`ar-timer ${remaining !== null && remaining <= 15 ? 'low' : ''}`}>⏱ {remaining ?? '…'}</div>
        <div class="lkn-goal" title={`Üç yıldız: ${goal} puan`}>
          <b>{state.points}</b>
          <span class="lkn-meter">
            <i style={{ width: `${Math.min(100, (state.points / goal) * 100)}%` }} />
          </span>
          <span aria-label={`${n} yıldız`}>{[0, 1, 2].map((i) => (i < n ? '⭐' : '☆')).join('')}</span>
        </div>
      </div>
      <div class="lkn-orders" aria-label="Siparişler">
        {state.orders.map((o) => {
          const r = RECIPES[o.recipe];
          const left = Math.max(0, (o.until - t) / (o.until - o.at));
          return (
            <div key={o.id} class={`lkn-order ${left < 0.25 ? 'late' : ''}`} title={r.name}>
              <b>
                {r.icon} <small>{r.name}</small>
              </b>
              <span class="lkn-parts">
                {r.parts.map((p) => (
                  <Food key={p} item={p} />
                ))}
              </span>
              <span class="lkn-bar">
                <i style={{ width: `${left * 100}%` }} />
              </span>
            </div>
          );
        })}
        {!state.orders.length && !state.done && <span class="muted">Siparişler geliyor…</span>}
      </div>
      <div data-fit class="lkn-board" role="group" aria-label="Mutfak">
        {cells}
        {active(state).map((p) => {
          const c = state.cooks[p];
          let [x, y] = place(c, t);
          // Cooks sharing a cell stand a little apart, so nobody disappears behind another.
          const same = active(state).filter((q) => state.cooks[q].path.at(-1) === c.path.at(-1));
          if (same.length > 1) x += (same.indexOf(p) - (same.length - 1) / 2) * 0.4;
          return (
            <div key={p} class={`lkn-cook ${p === me ? 'me' : ''} ${c.work !== null ? 'busy' : ''}`} style={{ ...box(x, y), '--pc': color(p) } as any}>
              <span class="lkn-body">🧑‍🍳</span>
              {c.hand && (
                <span class="lkn-hand">
                  <Food item={c.hand} />
                </span>
              )}
              <small>{name(p)}</small>
            </div>
          );
        })}
        {state.pops
          .filter((p) => t - p.at < 1400)
          .map((p) => (
            <div key={p.id} class={`lkn-pop ${p.bad ? 'bad' : ''}`} style={{ left: `${Math.min(82, Math.max(18, (((p.cell % W) + 0.5) * 100) / W))}%`, top: `${Math.max(6, (Math.floor(p.cell / W) * 100) / H)}%` }}>
              {p.text}
            </div>
          ))}
        {countdown > 0 && <div class="lkn-count">{countdown}</div>}
      </div>
      <p data-fit-end class={`status lkn-status ${mine?.hand ? 'mine' : ''}`} aria-live="polite">
        {status}
      </p>
      {state.done && (
        <div class="ar-scores">
          {active(state)
            .sort((a, b) => state.scores[b] - state.scores[a])
            .map((p) => (
              <span key={p} class="ar-score" style={{ '--pc': color(p) } as any}>
                <span class="ar-chip" /> {name(p)} <b>{state.scores[p]} iş</b>
              </span>
            ))}
        </div>
      )}
      <p class="hint">🔪 doğranmış, 🔥 pişmiş demek. Pişecek malzeme önce doğranır. Yanlış aldığını tezgâha bırak ya da çöpe at.</p>
    </div>
  );
}
