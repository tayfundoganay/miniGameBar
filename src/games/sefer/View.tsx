import { useEffect, useState } from 'preact/hooks';
import type { PlayerId, VersusViewProps } from '../../core/types';
import { colorOf } from '../../ui/colors';
import {
  CAMEL_BONUS,
  HAZARD_LOSS,
  ITEMS,
  ITEM_IDS,
  MARKET_ROUNDS,
  PATH_NAMES,
  active,
  scoreOf,
  templeOrder,
  type SeferAction,
  type SeferState,
  type Stage,
} from './logic';
import './style.css';

type Secret = { hazard?: number; peeks?: { tile: number; value: number }[] } | null;

const STAGES: { id: Stage; icon: string; name: string }[] = [
  { id: 'carsi', icon: '🏪', name: 'Çarşı' },
  { id: 'kanyon', icon: '🏜️', name: 'Kanyon' },
  { id: 'tapinak', icon: '🛕', name: 'Tapınak' },
];

const INTROS: Record<string, { title: string; text: string[] }> = {
  carsi: {
    title: '🏪 1. Aşama: Çarşı',
    text: [
      `Kayıp Vadi'ye yola çıkmadan önce donanım topla. ${MARKET_ROUNDS} tezgâh açılacak.`,
      'Herkes gizlice altın teklif eder; en yüksek teklif veren tezgâhtan ilk seçer. Teklifini ödersin.',
      'Harcamadığın her altın oyun sonunda 1 puan. Aldığın her eşya sonraki aşamalarda işe yarar.',
    ],
  },
  kanyon: {
    title: '🏜️ 2. Aşama: Kanyon',
    text: [
      'Her geçitte üç yol var. Herkes gizlice bir yol seçer ya da kamp kurar (+1 erzak).',
      'Aynı yolu seçenler ganimeti paylaşır. Yollardan biri tehlikeli: orada ganimet kaybedersin, halatın varsa kurtulursun.',
      'İlerlemek 1 erzak yer. Ne kadar derine inersen tapınakta o kadar önce kazı yaparsın.',
    ],
  },
  tapinak: {
    title: '🛕 3. Aşama: Tapınak',
    text: [
      'Taşların altında eserler, tuzaklar ve bir Altın Put (+10) saklı.',
      'Kanyonda en derine inen ilk kazar; sıra her turda tersine döner. Herkes 3 kez kazar.',
      'Fenerin varsa bazı taşların altını gizlice görürsün.',
    ],
  },
};

export function SeferView({ state, me, players, send, live, now, secret }: VersusViewProps<SeferState, SeferAction>) {
  const [, setT] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setT((x) => x + 1), 250);
    return () => clearInterval(t);
  }, []);
  const [bid, setBid] = useState(0);
  const [mine, setMine] = useState<{ key: string; v: number } | null>(null);
  const sec = (secret as Secret) ?? null;
  const name = (id: PlayerId) => (id === me ? 'Sen' : (players.find((p) => p.id === id)?.name ?? '?'));
  const color = (id: PlayerId) => colorOf(players.find((p) => p.id === id)?.color);
  const alive = active(state);
  const playing = alive.includes(me);
  const e = playing ? state.explorers[me] : null;
  const remaining = state.phaseEnd ? Math.max(0, Math.ceil((state.phaseEnd - now()) / 1000)) : null;
  const fmt = (text: string) => text.replace(/@(\S+)/g, (_, id: string) => name(id));
  const key = `${state.stage}-${state.marketRound}-${state.step}`;
  const myChoice = mine && mine.key === key ? mine.v : null;
  useEffect(() => setBid(0), [key]);
  const stageIdx = STAGES.findIndex((x) => x.id === state.stage);
  const ranked = state.order.slice().sort((a, b) => scoreOf(state.explorers[b]) - scoreOf(state.explorers[a]));
  const onTurn = state.queue[0];

  const phaseTitle = (() => {
    switch (state.phase) {
      case 'intro':
        return 'Hazırlık';
      case 'bid':
        return `${state.marketRound}. tezgâh: gizli teklif`;
      case 'pick':
        return onTurn === me ? 'Sıra sende: bir eşya seç' : `${name(onTurn)} seçiyor`;
      case 'choose':
        return `${state.step}/${state.steps}. geçit: yolunu seç`;
      case 'reveal':
        return `${state.step}. geçitte olanlar`;
      case 'dig':
        return onTurn === me ? 'Sıra sende: bir taş kaz' : `${name(onTurn)} kazıyor`;
      default:
        return 'Sefer bitti';
    }
  })();

  const choose = (v: number, action: SeferAction) => {
    send(action);
    setMine({ key, v });
  };

  return (
    <div class="vd">
      <div class="vd-top">
        <ol class="vd-stages">
          {STAGES.map((st, i) => (
            <li key={st.id} class={i === stageIdx ? 'on' : i < stageIdx || state.stage === 'over' ? 'done' : ''}>
              <span>{st.icon}</span> {st.name}
            </li>
          ))}
        </ol>
        <b class="vd-phase">{phaseTitle}</b>
        <div class={`kv-timer ${remaining !== null && remaining <= 5 && state.phase !== 'over' ? 'low' : ''}`}>
          {state.phase === 'over' ? '🏁' : (remaining ?? '…')}
        </div>
      </div>

      <div class="vd-main">
        <div class="vd-col">
          {state.phase === 'intro' && INTROS[state.stage] && (
            <section class="vd-panel vd-intro">
              <h3>{INTROS[state.stage].title}</h3>
              {INTROS[state.stage].text.map((t) => (
                <p key={t}>{t}</p>
              ))}
              {state.stage === 'tapinak' && (
                <p class="vd-order">
                  Kazı sırası:{' '}
                  {templeOrder(state).map((p, i) => (
                    <span key={p}>
                      {i > 0 && ' → '}
                      <span class="dot" style={{ background: color(p) }} /> {name(p)} ({state.explorers[p].depth} derinlik)
                    </span>
                  ))}
                </p>
              )}
              {playing && (
                <button class="btn primary" type="button" disabled={!live || state.ready.includes(me)} onClick={() => send({ t: 'ready' })}>
                  {state.ready.includes(me) ? 'Hazırsın ✓' : 'Hazırım'}
                </button>
              )}
              <small class="muted">
                {state.ready.length}/{alive.length} hazır
              </small>
            </section>
          )}

          {(state.phase === 'bid' || state.phase === 'pick') && (
            <section class="vd-panel">
              <h4>
                🏪 Tezgâh {state.marketRound}/{MARKET_ROUNDS}
              </h4>
              <div class="vd-stall">
                {state.stall.map((it, i) => (
                  <button
                    key={`${it}-${i}`}
                    type="button"
                    class="vd-item"
                    disabled={!live || state.phase !== 'pick' || onTurn !== me}
                    onClick={() => send({ t: 'pick', slot: i })}
                  >
                    <span class="vd-item-icon">{ITEMS[it].icon}</span>
                    <b>{ITEMS[it].name}</b>
                    <small>{ITEMS[it].text}</small>
                  </button>
                ))}
              </div>
              {state.phase === 'bid' && e && (
                <div class="vd-bid">
                  <button type="button" class="btn small ghost" disabled={bid <= 0} onClick={() => setBid(bid - 1)}>
                    −
                  </button>
                  <b class="vd-bid-v">{Math.min(bid, e.gold)} 🪙</b>
                  <button type="button" class="btn small ghost" disabled={bid >= e.gold} onClick={() => setBid(bid + 1)}>
                    +
                  </button>
                  <button
                    type="button"
                    class="btn primary"
                    disabled={!live || myChoice === Math.min(bid, e.gold)}
                    onClick={() => choose(Math.min(bid, e.gold), { t: 'bid', gold: Math.min(bid, e.gold) })}
                  >
                    {myChoice === null ? 'Gizli teklif ver' : 'Teklifi değiştir'}
                  </button>
                  <small class="muted">
                    {myChoice !== null ? `Teklifin: ${myChoice} altın. ` : ''}
                    {state.bidders.length}/{alive.length} teklif verdi
                  </small>
                </div>
              )}
              {state.phase === 'pick' && (
                <ol class="vd-queue">
                  {Object.keys(state.shownBids)
                    .sort((a, b) => state.shownBids[b] - state.shownBids[a])
                    .map((p) => (
                      <li key={p} class={`${p === onTurn ? 'on' : ''} ${state.queue.includes(p) ? '' : 'done'}`}>
                        <span class="dot" style={{ background: color(p) }} /> {name(p)} <b>{state.shownBids[p]} 🪙</b>
                      </li>
                    ))}
                </ol>
              )}
            </section>
          )}

          {state.phase === 'choose' && (
            <section class="vd-panel">
              <h4>
                🏜️ {state.step}. geçit <span class="muted">· tehlikeli yolda −{HAZARD_LOSS[state.level]} ganimet</span>
              </h4>
              <div class="vd-paths">
                {state.paths.map((p, i) => (
                  <button
                    key={i}
                    type="button"
                    class={`vd-path ${myChoice === i ? 'picked' : ''} ${sec?.hazard === i ? 'danger' : ''}`}
                    disabled={!live || !e || e.food <= 0}
                    onClick={() => choose(i, { t: 'path', path: i })}
                  >
                    <b>{PATH_NAMES[i]}</b>
                    <span class="vd-loot">💎 {p.loot}</span>
                    <span>{p.dist === 2 ? '⏩ +2 derinlik' : '➡️ +1 derinlik'}</span>
                    {sec?.hazard === i && <small class="vd-warn">🗺️ Haritan: burası tehlikeli!</small>}
                  </button>
                ))}
                <button type="button" class={`vd-path camp ${myChoice === -1 ? 'picked' : ''}`} disabled={!live || !e} onClick={() => choose(-1, { t: 'path', path: -1 })}>
                  <b>⛺ Kamp kur</b>
                  <span>+1 erzak</span>
                  <span class="muted">ilerleme yok</span>
                </button>
              </div>
              <p class="hint">
                Ganimet o yolu seçenler arasında bölünür.{e && e.food <= 0 ? ' Erzağın bitti: sadece kamp kurabilirsin.' : ''}{' '}
                {state.chosen.length}/{alive.length} kâşif seçti.
              </p>
            </section>
          )}

          {state.phase === 'reveal' && state.lastStep && (
            <section class="vd-panel">
              <h4>
                {state.lastStep.step}. geçit: {PATH_NAMES[state.lastStep.hazard]}nda {state.lastStep.hazardName}!
              </h4>
              <div class="vd-paths">
                {state.paths.map((p, i) => (
                  <div key={i} class={`vd-path shown ${i === state.lastStep!.hazard ? 'danger' : ''}`}>
                    <b>{PATH_NAMES[i]}</b>
                    <span class="vd-loot">💎 {p.loot}</span>
                    <div class="vd-who">
                      {Object.entries(state.lastStep!.choices)
                        .filter(([, c]) => c === i)
                        .map(([id]) => (
                          <span key={id} class="dot" title={name(id)} style={{ background: color(id) }} />
                        ))}
                    </div>
                  </div>
                ))}
              </div>
              <ul class="vd-gains">
                {Object.entries(state.lastStep.gains).map(([id, g]) => (
                  <li key={id}>
                    <span class="dot" style={{ background: color(id) }} /> {name(id)}:{' '}
                    {state.lastStep!.choices[id] < 0
                      ? '⛺ kamp, +1 erzak'
                      : g.hit
                        ? <span class="bad">yakalandı, ilerleyemedi{g.loot < 0 ? ` (${g.loot} ganimet)` : ''}</span>
                        : <>
                            {g.saved && '🪢 halatla kurtuldu, '}+{g.loot} ganimet, +{g.dist} derinlik
                          </>}
                  </li>
                ))}
              </ul>
              {playing && (
                <button class="btn small" type="button" disabled={!live || state.ready.includes(me)} onClick={() => send({ t: 'ready' })}>
                  {state.ready.includes(me) ? 'Bekleniyor…' : 'Devam'}
                </button>
              )}
            </section>
          )}

          {(state.phase === 'dig' || (state.stage === 'over' && state.tiles.length > 0)) && (
            <section class="vd-panel">
              <h4>🛕 Tapınak taşları</h4>
              <div class="vd-tiles">
                {state.tiles.map((t, i) => {
                  const peek = sec?.peeks?.find((x) => x.tile === i);
                  return (
                    <button
                      key={i}
                      type="button"
                      class={`vd-tile ${t.by ? 'dug' : t.value !== null ? 'left' : ''} ${t.value !== null && t.value < 0 ? 'trap' : ''} ${t.value === 10 ? 'idol' : ''}`}
                      style={t.by ? { borderColor: color(t.by) } : undefined}
                      disabled={!live || state.phase !== 'dig' || onTurn !== me || t.by !== null}
                      onClick={() => send({ t: 'dig', tile: i })}
                      title={t.by ? `${name(t.by)} kazdı` : undefined}
                    >
                      {t.value !== null ? (t.value === 10 ? '🗿' : t.value < 0 ? `💀${t.value}` : `💎${t.value}`) : peek ? <span class="vd-peek">🔦{peek.value}</span> : '🪨'}
                    </button>
                  );
                })}
              </div>
              {state.phase === 'dig' && (
                <p class="hint">
                  Sıradakiler:{' '}
                  {state.queue.slice(0, 6).map((p, i) => (
                    <span key={i}>
                      {i > 0 && ' → '}
                      {name(p)}
                    </span>
                  ))}
                </p>
              )}
            </section>
          )}

          {state.phase === 'over' && (
            <section class="vd-panel vd-final">
              <h3>🏁 Seferin sonu</h3>
              <table>
                <thead>
                  <tr>
                    <th />
                    <th title="Harcanmayan altın">🪙</th>
                    <th title="Kanyon ganimeti">💎 Kanyon</th>
                    <th title="Tapınak hazinesi">🛕 Tapınak</th>
                    <th>Toplam</th>
                  </tr>
                </thead>
                <tbody>
                  {ranked.map((id) => {
                    const x = state.explorers[id];
                    return (
                      <tr key={id} class={state.gone.includes(id) ? 'away' : ''}>
                        <td>
                          <span class="dot" style={{ background: color(id) }} /> {name(id)}
                        </td>
                        <td>{x.gold}</td>
                        <td>{x.loot}</td>
                        <td>{x.treasure}</td>
                        <td>
                          <b>{scoreOf(x)}</b>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </section>
          )}
        </div>

        <div class="vd-col side">
          {e && (
            <section class="vd-panel vd-me">
              <h4>🎒 Çantan</h4>
              <div class="vd-stats">
                <span title="Altın (puan)">🪙 {e.gold}</span>
                <span title="Erzak">🥫 {e.food}</span>
                <span title="Kanyon ganimeti">💎 {e.loot}</span>
                <span title="Derinlik">⛰️ {e.depth}</span>
                <span title="Tapınak hazinesi">🛕 {e.treasure}</span>
              </div>
              <div class="vd-gear">
                {ITEM_IDS.filter((g) => g !== 'erzak' && g !== 'kese' && e.gear[g] > 0).map((g) => (
                  <span key={g} title={ITEMS[g].text}>
                    {ITEMS[g].icon} {ITEMS[g].name}
                    {e.gear[g] > 1 ? ` ×${e.gear[g]}` : ''}
                  </span>
                ))}
                {ITEM_IDS.every((g) => g === 'erzak' || g === 'kese' || e.gear[g] === 0) && <small class="muted">Özel eşyan yok.</small>}
              </div>
              <p class="hint">
                Puan = 🪙 + 💎 + 🛕 = <b>{scoreOf(e)}</b>
                {e.gear.deve > 0 && ` · deve: ganimet aldığın geçitte +${CAMEL_BONUS * e.gear.deve}`}
              </p>
            </section>
          )}

          <section class="vd-panel">
            <h4>🧭 Kâşifler</h4>
            <ul class="vd-rivals">
              {ranked.map((id) => {
                const x = state.explorers[id];
                const waiting =
                  (state.phase === 'bid' && !state.bidders.includes(id)) || (state.phase === 'choose' && !state.chosen.includes(id));
                return (
                  <li key={id} class={`${id === me ? 'me' : ''} ${state.gone.includes(id) ? 'away' : ''}`}>
                    <span class="dot" style={{ background: color(id) }} />
                    <span class="pname">{players.find((p) => p.id === id)?.name ?? '?'}</span>
                    {(state.phase === 'bid' || state.phase === 'choose') && <span title={waiting ? 'Düşünüyor' : 'Seçti'}>{waiting ? '…' : '✅'}</span>}
                    <span class="vd-mini" title="Altın · erzak · derinlik">
                      🪙{x.gold} 🥫{x.food} ⛰️{x.depth}
                    </span>
                    <span class="vd-mini">
                      {ITEM_IDS.filter((g) => g !== 'erzak' && g !== 'kese' && x.gear[g] > 0).map((g) => ITEMS[g].icon.repeat(x.gear[g]))}
                    </span>
                    <b>{scoreOf(x)}</b>
                  </li>
                );
              })}
            </ul>
          </section>

          <section class="vd-panel kv-log">
            <h4>📜 Sefer günlüğü</h4>
            <ol>
              {state.log
                .slice(-7)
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
