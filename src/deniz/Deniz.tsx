import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { RaceViewProps } from '../core/types';
import { findGame } from '../games/registry';
import { AccountButton, AccountModal, useAccount } from '../ui/Account';
import { Logo } from '../ui/Logo';
import { ThemePicker } from '../ui/ThemePicker';
import { Harbour, TripMap } from './Art';
import { AccountBackend, DeviceBackend, errorText, type Backend } from './backend';
import { BalikView } from './balik/View';
import { bossReady, goodsGold, lootGold, maxHull, partPrice, savedShare, ship, stopGold, windMult, type Daily, type Outcomes, type Reply, type Save, type Trip } from './engine';
import { DURATION as BOSS_SEC } from './patron/logic';
import { PatronView } from './patron/View';
import { PARTS, REGION_COUNT, RULES, gameLevel, targetOf, type Outcome } from './rules';
import { StopRunner } from './StopRunner';
import { COMING, FISH, GOALS, GOODS, MEETS, PART_INFO, REGIONS, STOPS } from './texts';
import './style.css';

const home = () => location.pathname + (new URLSearchParams(location.search).has('yerel') ? '?yerel' : '');

/** The game's own page (`?deniz`). Saved with an account; guests get one trial voyage. */
export function Deniz() {
  const account = useAccount();
  const user = account.me?.username ?? null;
  const [trial, setTrial] = useState(false);
  const [login, setLogin] = useState(false);
  const backend = useMemo<Backend | null>(() => {
    if (account.status === 'off') return new DeviceBackend('device', localStorage);
    if (user) return new AccountBackend(account);
    return trial ? new DeviceBackend('trial') : null;
  }, [account.status, user, trial]);

  useEffect(() => {
    if (user) {
      setTrial(false);
      setLogin(false);
    }
  }, [user]);

  return (
    <div class="dz-page">
      <header class="dz-top">
        <a class="logo" href={home()} aria-label="Mini Oyun Bar, ana sayfa">
          <Logo />
        </a>
        <div class="topbar-right">
          <AccountButton />
          <ThemePicker />
        </div>
      </header>
      {backend ? (
        <Game key={`${backend.kind}:${user}`} backend={backend} onLogin={() => setLogin(true)} />
      ) : (
        <main class="dz-main">
          <Harbour parts={{ govde: 1, yelken: 2, ambar: 1, durbun: 2 }}>
            <h1 class="dz-title">Sis Denizi</h1>
          </Harbour>
          <section class="card dz-intro">
            <p>
              Küçük bir tekneyle başla, sisin içinde seferlere çık. Her sefer altı durak: fırtınadan sıyrıl, kilitli sandık aç, balık tut, korsanla pazarlık et.
              Kazandığın altınla gemini büyüt, patronu yen, yeni denizler aç.
            </p>
            <p class="hint">Gemin hesabında saklanır ve her cihazda kaldığın yerden devam eder.</p>
            <div class="actions">
              <button type="button" class="btn primary" onClick={() => setLogin(true)}>
                👤 Giriş yap ya da hesap aç
              </button>
              <button type="button" class="btn" onClick={() => setTrial(true)}>
                ⛵ Hesapsız deneme seferi
              </button>
            </div>
          </section>
        </main>
      )}
      {login && !user && <AccountModal onClose={() => setLogin(false)} />}
    </div>
  );
}

type Card = { kind: 'stop' | 'boss'; out: Outcomes; icon: string; title: string };

function Game({ backend, onLogin }: { backend: Backend; onLogin: () => void }) {
  const [save, setSave] = useState<Save | null>(null);
  const [daily, setDaily] = useState<Daily | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const [chosen, setChosen] = useState<number | null>(null);
  /** The stop or fight on the screen was opened in this visit (not left over from an earlier one). */
  const [open, setOpen] = useState(false);
  const [card, setCard] = useState<Card | null>(null);

  const show = (r: Reply) => {
    setSave(r.save);
    if (r.daily) setDaily(r.daily);
  };

  const call = async (...a: Parameters<Backend['call']>): Promise<Reply | null> => {
    if (lock.current) return null;
    lock.current = true;
    setBusy(true);
    setError(null);
    try {
      const r = await backend.call(...a);
      show(r);
      return r;
    } catch (e) {
      setError(errorText(e));
      // Another tab or device may have moved on: show what the server has.
      if (a[0] !== 'load') {
        try {
          show(await backend.call('load'));
        } catch {
          /* still offline */
        }
      }
      return null;
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };

  useEffect(() => void call('load'), []);

  // The result of a played stop must not get lost to a short connection drop.
  const [unsent, setUnsent] = useState<{ op: 'done' | 'bossdone'; v: number } | null>(null);
  const send = async (op: 'done' | 'bossdone', v: number) => {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError(null);
    setUnsent(null);
    const trip = save?.trip;
    const node = trip?.cur && trip.map[trip.step][trip.cur.i];
    const region = save?.boss?.r ?? 1;
    try {
      const r = await backend.call(op, { v });
      setCard(
        op === 'done' && node
          ? { kind: 'stop', out: r.out, icon: STOPS[node.k].icon, title: node.k === 'karsilasma' ? MEETS[trip!.cur!.e!].title : STOPS[node.k].name }
          : { kind: 'boss', out: r.out, icon: REGIONS[region - 1].boss.icon, title: REGIONS[region - 1].boss.name },
      );
      show(r);
      setOpen(false);
      setChosen(null);
    } catch (e) {
      setError(errorText(e));
      try {
        const reply = await backend.call('load');
        const now = reply.save;
        // Still open on the server: offer to send it again. Otherwise it did arrive.
        if (op === 'done' ? now.trip?.cur : now.boss) setUnsent({ op, v });
        else {
          show(reply);
          setOpen(false);
          setChosen(null);
        }
      } catch {
        setUnsent({ op, v });
      }
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };

  if (!save) {
    return (
      <main class="dz-main">
        <div class="card loading">
          {error ?? 'Limana yanaşılıyor…'}
          {error && (
            <p>
              <button type="button" class="btn" disabled={busy} onClick={() => void call('load')}>
                Yeniden dene
              </button>
            </p>
          )}
        </div>
      </main>
    );
  }

  const trip = save.trip;
  const node = trip?.cur ? trip.map[trip.step][trip.cur.i] : null;

  if (unsent) {
    return (
      <main class="dz-main">
        <div class="card loading">
          <p>📡 Sonuç gönderilemedi. {error}</p>
          <button type="button" class="btn primary" disabled={busy} onClick={() => void send(unsent.op, unsent.v)}>
            Yeniden gönder
          </button>
        </div>
      </main>
    );
  }

  if (open && trip?.cur && node?.g) {
    const t = targetOf(node.g, trip.r);
    const site = findGame(node.g);
    const View = node.g === 'balik' ? BalikView : (site as { View: preact.ComponentType<RaceViewProps> }).View;
    return (
      <StopRunner
        key={`${trip.step}-${trip.cur.tries}`}
        title={site ? `${STOPS[node.k].name}: ${site.name}` : STOPS[node.k].name}
        icon={STOPS[node.k].icon}
        goal={GOALS[node.g]}
        sec={t.sec}
        at={t.at}
        maxStars={trip.cur.tries > 1 ? 2 : 3}
        seed={trip.cur.seed}
        level={gameLevel(node.g, trip.r)}
        View={View}
        onDone={(v) => void send('done', Math.max(0, Math.min(t.cap, Math.floor(v))))}
      />
    );
  }

  if (open && save.boss) {
    const { r, seed } = save.boss;
    const boss = REGIONS[r - 1].boss;
    return (
      <BossRunner
        title={boss.name}
        icon={boss.icon}
        hull={maxHull(save)}
        fails={save.fails}
        region={r}
        seed={seed}
        onDone={(v) => void send('bossdone', v)}
      />
    );
  }

  return (
    <main class="dz-main">
      {error && (
        <p class="error dz-error" role="alert">
          {error}
        </p>
      )}
      {trip ? (
        <Voyage
          save={save}
          trip={trip}
          busy={busy}
          chosen={chosen}
          onChoose={setChosen}
          onGo={async (i) => {
            if (await call('go', { i })) setOpen(true);
          }}
          onAnswer={(v) => void send('done', v)}
          onHome={async () => {
            const r = await call('home');
            if (r) {
              setChosen(null);
              setCard({ kind: 'stop', out: r.out, icon: '⚓', title: 'Limana dönüş' });
            }
          }}
        />
      ) : (
        <Port
          save={save}
          daily={daily}
          busy={busy}
          trial={backend.kind === 'trial'}
          onLogin={onLogin}
          onStart={(r) => void call('start', { r })}
          onDaily={() => void call('gunluk')}
          onBuy={(p) => void call('buy', { p })}
          onBoss={async (r) => {
            if (save.boss) return setOpen(true);
            if (await call('boss', { r })) setOpen(true);
          }}
          onForfeit={() => void send('bossdone', 0)}
        />
      )}
      {card && <ResultCard card={card} save={save} onClose={() => setCard(null)} />}
    </main>
  );
}

function BossRunner({ hull, fails, region, ...rest }: { title: string; icon: string; hull: number; fails: number; region: number; seed: number; onDone: (v: number) => void }) {
  const View = useMemo(() => (p: RaceViewProps) => <PatronView {...p} hull={hull} fails={fails} region={region} />, []);
  return <StopRunner {...rest} goal="Kaç, ateş et, üç aşamayı da geç." sec={BOSS_SEC} level={region - 1} View={View} />;
}

const Hearts = ({ n, max }: { n: number; max: number }) => (
  <span class="dz-hearts" aria-label={`${n} can`}>
    {'❤️'.repeat(Math.max(0, n))}
    {'🖤'.repeat(Math.max(0, max - n))}
  </span>
);

/* ---------- Liman ---------- */

interface PortProps {
  save: Save;
  daily: Daily | null;
  busy: boolean;
  trial: boolean;
  onLogin: () => void;
  onStart: (r: number) => void;
  onDaily: () => void;
  onBuy: (p: (typeof PARTS)[number]) => void;
  onBoss: (r: number) => void;
  onForfeit: () => void;
}

function Port({ save, daily, busy, trial, onLogin, onStart, onDaily, onBuy, onBoss, onForfeit }: PortProps) {
  const noWind = save.wind < 1;
  const next = Math.min(save.bosses + 1, REGION_COUNT);
  const allDone = save.bosses >= REGION_COUNT;
  const boss = REGIONS[next - 1].boss;
  const missing = PARTS.filter((p) => save.parts[p] < next);
  const caught = Object.keys(save.fish).length;
  const species = RULES.fish.flat().length;
  return (
    <>
      <Harbour parts={save.parts}>
        <h1 class="dz-title">Sis Denizi</h1>
      </Harbour>
      <div class="dz-stats">
        <span title="Gemini geliştirmek için">🪙 <b>{save.gold}</b> altın</span>
        <span title={`Her gün ${RULES.windPerDay} rüzgâr gelir, en çok ${RULES.windMax} birikir`}>
          🌬️ <b>{save.wind}</b> rüzgâr
        </span>
        <span>
          <Hearts n={maxHull(save)} max={maxHull(save)} />
        </span>
      </div>

      {trial && noWind && !save.trip && (
        <section class="card dz-cta">
          <h2>Deneme seferi bitti</h2>
          <p>Hesap açarsan kendi gemin olur: altının birikir, gemin büyür, patronlar seni bekler. Deneme seferindeki kazanç taşınmaz.</p>
          <button type="button" class="btn primary" onClick={onLogin}>
            👤 Hesap aç, denize açıl
          </button>
        </section>
      )}

      {save.boss && (
        <section class="card dz-cta">
          <h2>{REGIONS[save.boss.r - 1].boss.icon} Dövüş yarıda kaldı</h2>
          <div class="actions">
            <button type="button" class="btn primary" disabled={busy} onClick={() => onBoss(save.boss!.r)}>
              Baştan dövüş
            </button>
            <button type="button" class="btn" disabled={busy} onClick={onForfeit}>
              Vazgeç
            </button>
          </div>
        </section>
      )}

      {daily && !trial && <DailyCard daily={daily} busy={busy || !!save.boss} onStart={onDaily} />}

      <section>
        <h2 class="dz-h">Sefere çık</h2>
        <div class="dz-regions">
          {REGIONS.map((g, i) => {
            const r = i + 1;
            const shut = r > save.region;
            return (
              <div class={`card dz-region r${r} ${shut ? 'shut' : ''}`} key={g.name}>
                <h3>
                  <span>{g.icon}</span> {g.name}
                </h3>
                <p>{shut ? `${REGIONS[i - 1].boss.name} yenilince açılır.` : g.text}</p>
                <small class="hint">⭐ başına {RULES.regions[i].base} altın{save.bosses >= r && ' · patron yenildi ✓'}</small>
                <button type="button" class="btn primary" disabled={busy || shut || noWind || !!save.boss} onClick={() => onStart(r)}>
                  {shut ? '🔒 Kapalı' : 'Yelken aç (1 🌬️)'}
                </button>
              </div>
            );
          })}
        </div>
        {noWind && !trial && <p class="note">Bugünlük rüzgâr bitti. Gece yarısı {RULES.windPerDay} rüzgâr daha gelir.</p>}
        <p class="dz-coming hint">Sisin ardında: {COMING.map((c) => `${c.icon} ${c.name}`).join(' · ')} (yakında)</p>
      </section>

      {!trial && (
        <>
          <section>
            <h2 class="dz-h">Tersane</h2>
            <div class="dz-parts">
              {PARTS.map((p) => {
                const info = PART_INFO[p];
                const lvl = save.parts[p];
                const price = partPrice(save, p);
                return (
                  <div class="card dz-part" key={p}>
                    <h3>
                      <span>{info.icon}</span> {info.name}
                      <small class="dz-pips" aria-label={`Seviye ${lvl}`}>
                        {Array.from({ length: RULES.maxPart }, (_, i) => (
                          <i key={i} class={i < lvl ? 'on' : ''} />
                        ))}
                      </small>
                    </h3>
                    <p>
                      {info.effect(lvl)}
                      {lvl < RULES.maxPart && <span class="dz-next"> → {info.effect(lvl + 1)}</span>}
                    </p>
                    <button type="button" class="btn small" disabled={busy || price === null || save.gold < price || !!save.boss} onClick={() => onBuy(p)}>
                      {price !== null ? `Geliştir · ${price} 🪙` : lvl >= RULES.maxPart ? 'En üst seviye ✓' : `${lvl + 1}. bölgede açılır`}
                    </button>
                  </div>
                );
              })}
            </div>
          </section>

          <section class={`card dz-boss ${allDone ? 'won' : ''}`}>
            <span class="dz-boss-icon">{boss.icon}</span>
            <div>
              <h2>{allDone ? 'Bütün denizler senin!' : boss.name}</h2>
              <p>
                {allDone
                  ? 'Şimdilik bilinen suların sonu. Yeni bölgeler gelene kadar rekor sefer dene, balık albümünü tamamla.'
                  : missing.length
                    ? `Dövüş için geminin her parçası en az ${next}. seviye olmalı. Eksik: ${missing.map((p) => PART_INFO[p].name).join(', ')}.`
                    : `${boss.text} Yenersen ${RULES.regions[next - 1].base * RULES.bossGold} altın${next < REGION_COUNT ? ' ve yeni bölge' : ''}.`}
              </p>
            </div>
            {!allDone && (
              <button type="button" class="btn primary" disabled={busy || noWind || !bossReady(save, next) || !!save.boss} onClick={() => onBoss(next)}>
                Meydan oku (1 🌬️)
              </button>
            )}
          </section>

          <section class="card dz-album">
            <h2>
              🎣 Balık albümü <small class="muted">{caught}/{species}</small>
            </h2>
            <ul>
              {RULES.fish.flat().map((f) => {
                const n = save.fish[f.id] ?? 0;
                return (
                  <li key={f.id} class={n ? '' : 'none'}>
                    <span>{FISH[f.id].icon}</span>
                    <b>{n ? FISH[f.id].name : '???'}</b>
                    <small>{n ? `${n} kez` : FISH[f.id].rare}</small>
                  </li>
                );
              })}
            </ul>
            <p class="hint">Balık avında yıldız arttıkça nadir balık çıkar. Yeni türün ilk avı ek altın verir.</p>
          </section>
          <p class="hint dz-record">
            {save.trips} sefer · {save.stars} ⭐ · en iyi sefer {save.best} altın
          </p>
        </>
      )}

      <details class="card dz-help">
        <summary>Nasıl oynanır?</summary>
        <ul>
          <li>Her sefer altı durak. Her adımda haritadan bir yol seçersin.</li>
          <li>Beceri duraklarında 0-3 ⭐ alırsın. Yıldız altın getirir, 0 ⭐ gemiye 1 hasar verir.</li>
          <li>Fırtına Boğazı'nda rüzgâra bak: arkadan esen yolda gemi hasar almaz, karşıdan esen yol %{RULES.wind.head - 100} fazla kazandırır ama 2 ⭐ alamazsan {RULES.wind.hurt} can götürür.</li>
          <li>İleri duraklar daha çok kazandırır. Altısını da geçersen yükün %{RULES.full - 100} artar.</li>
          <li>İstediğin durakta limana dönüp yükünü kurtarabilirsin. Gemi batarsa yükün %{savedShare(save)} kadarı kalır.</li>
          <li>Yarıda bırakılan durak baştan oynanır ama en çok 2 ⭐ verir.</li>
        </ul>
      </details>
    </>
  );
}

/** Günün Seferi: same map and ship for everyone, one try a day. */
function DailyCard({ daily, busy, onStart }: { daily: Daily; busy: boolean; onStart: () => void }) {
  const region = REGIONS[daily.r - 1];
  const listed = daily.top.some((x) => x.me);
  return (
    <section class="card dz-daily">
      <div>
        <h2>
          🌅 Günün Seferi <small class="muted">{region.icon} {region.name}</small>
        </h2>
        <p>
          {daily.played
            ? daily.score === null
              ? 'Bugünkü seferin sonuçlanmadı.'
              : `Bugün limana ${daily.score} altın getirdin${daily.count > 1 ? `, ${daily.count} kaptan içinde ${daily.rank}. sıradasın` : ''}. Yeni sefer gece yarısı.`
            : 'Bugün herkese aynı harita ve aynı gemi. Tek hakkın var, rüzgâr harcamaz. Getirdiğin altın senin olur.'}
        </p>
      </div>
      {!daily.played && (
        <button type="button" class="btn primary" disabled={busy} onClick={onStart}>
          Günün Seferi'ne çık
        </button>
      )}
      {daily.top.length > 0 && (
        <ol class="dz-rank">
          {daily.top.map((x, i) => (
            <li key={x.n} class={x.me ? 'me' : ''}>
              <span>{['🥇', '🥈', '🥉'][i] ?? `${i + 1}.`}</span>
              <b>{x.n}</b>
              <span>{x.s} 🪙</span>
            </li>
          ))}
          {!listed && daily.score !== null && (
            <li class="me">
              <span>{daily.rank}.</span>
              <b>Sen</b>
              <span>{daily.score} 🪙</span>
            </li>
          )}
        </ol>
      )}
      {daily.last && <p class="hint">Dünün birincisi: {daily.last.n}, {daily.last.s} altın.</p>}
    </section>
  );
}

/* ---------- Sefer ---------- */

interface VoyageProps {
  save: Save;
  trip: Trip;
  busy: boolean;
  chosen: number | null;
  onChoose: (i: number) => void;
  onGo: (i: number) => void;
  onAnswer: (v: number) => void;
  onHome: () => void;
}

function rewardText(m: number | undefined) {
  if (m === undefined) return '🌫️ Ödül sisin altında';
  return m >= 170 ? '💎 Hazine' : m >= 130 ? '💰 Bol ödül' : m <= 80 ? '🪙 Az ödül' : '🪙 Normal ödül';
}

function Voyage({ save, trip, busy, chosen, onChoose, onGo, onAnswer, onHome }: VoyageProps) {
  const [leaving, setLeaving] = useState(false);
  const nodes = trip.map[trip.step];
  const cur = trip.cur;
  const curNode = cur ? nodes[cur.i] : null;
  const goods = goodsGold(trip);
  const picked = chosen !== null ? nodes[chosen] : null;
  useEffect(() => setLeaving(false), [trip.step]);
  return (
    <>
      <div class="dz-stats">
        <span>
          {trip.d ? '🌅 Günün Seferi' : REGIONS[trip.r - 1].icon} <b>{trip.step + 1}/{RULES.steps}</b>
        </span>
        <Hearts n={trip.hull} max={maxHull(save)} />
        <span title="Limana dönünce senin olacak">
          📦 <b>{trip.cargo + goods}</b> altınlık yük
        </span>
      </div>
      {trip.goods.length > 0 && (
        <p class="dz-goods hint">
          Ambarda: {trip.goods.map((g, i) => (
            <span key={i}>
              {GOODS[g.k].icon} {GOODS[g.k].name} ({lootGold(g.v, trip.r)} 🪙){' '}
            </span>
          ))}
        </p>
      )}
      <TripMap trip={trip} chosen={cur ? cur.i : chosen} onPick={(i) => !cur && !busy && onChoose(i)} />

      {cur && curNode?.k === 'karsilasma' && <Meet id={cur.e!} region={trip.r} busy={busy} hull={trip.hull} max={maxHull(save)} onAnswer={onAnswer} />}
      {cur && curNode?.k === 'pazar' && <Market trip={trip} busy={busy} onAnswer={onAnswer} />}
      {cur && curNode?.g && (
        <section class="card dz-cta">
          <h2>
            {STOPS[curNode.k].icon} {STOPS[curNode.k].name} yarıda kaldı
          </h2>
          <p>Durağı baştan oynayabilirsin, bu sefer en çok 2 ⭐ verir.</p>
          <button type="button" class="btn primary" disabled={busy} onClick={() => onGo(cur.i)}>
            Baştan oyna
          </button>
        </section>
      )}

      {!cur && (
        <>
          <div class="dz-options" role="group" aria-label="Yolunu seç">
            {nodes.map((n, i) => {
              const site = n.g ? findGame(n.g) : undefined;
              const t = n.g ? targetOf(n.g, trip.r) : null;
              return (
                <button type="button" key={i} class={`dz-option ${chosen === i ? 'on' : ''}`} aria-pressed={chosen === i} disabled={busy} onClick={() => onChoose(i)}>
                  <span class="dz-option-icon">{STOPS[n.k].icon}</span>
                  <span class="dz-option-text">
                    <b>{STOPS[n.k].name}</b>
                    <small>
                      {n.g ? `${site ? `${site.name}: ` : ''}${GOALS[n.g]}` : n.k === 'pazar' ? 'Bir mal al, limanda sat.' : 'Sisin içinde biri var. Kararı sen ver.'}
                    </small>
                    {t && (
                      <small class="dz-option-meta">
                        ⏱ {t.sec} sn · {rewardText(n.m)}
                        {n.m !== undefined && ` · 3⭐ = ${stopGold(3, trip.r, trip.step, windMult(n, ship(save).yelken))} 🪙`}
                      </small>
                    )}
                    {n.w && (
                      <small class={`dz-risk ${n.w > 0 ? 'ok' : 'bad'}`}>
                        {n.w > 0
                          ? `💨 Rüzgâr arkadan: gemi hasar almaz${ship(save).yelken >= 3 ? `, %${RULES.wind.tailSail - 100} fazla altın` : ''}`
                          : `🌬️ Rüzgâr karşıdan: %${RULES.wind.head - 100} fazla altın, 2 ⭐ altında −${RULES.wind.hurt} can`}
                      </small>
                    )}
                  </span>
                </button>
              );
            })}
          </div>
          <div class="dz-bar">
            <button type="button" class="btn primary" disabled={busy || !picked} onClick={() => onGo(chosen!)}>
              {picked ? `${STOPS[picked.k].icon} ${STOPS[picked.k].name} durağına git` : 'Önce bir yol seç'}
            </button>
            {leaving ? (
              <button type="button" class="btn dz-leave" disabled={busy} onClick={onHome}>
                {trip.cargo + goods} altınla dön, emin misin?
              </button>
            ) : (
              <button type="button" class="btn" disabled={busy} onClick={() => setLeaving(true)}>
                ⚓ Limana dön
              </button>
            )}
          </div>
        </>
      )}
    </>
  );
}

/** How risky a choice is, from its odds. */
function risk(outcomes: Outcome[]): { label: string; cls: string } {
  if (outcomes.some((o) => o[2] < 0)) return { label: 'Gemi hasar alabilir', cls: 'bad' };
  if (outcomes.some((o) => o[1] < 0) && outcomes.length > 1) return { label: 'Altın kaybedebilirsin', cls: 'mid' };
  if (outcomes.length > 1) return { label: 'Boş çıkabilir', cls: 'mid' };
  return { label: 'Güvenli', cls: 'ok' };
}

function outcomeText([, loot, hull]: Outcome, region: number): string {
  const gold = lootGold(loot, region);
  const parts = [gold ? `${gold > 0 ? '+' : '−'}${Math.abs(gold)} 🪙` : '', hull ? `${hull > 0 ? '+' : '−'}${Math.abs(hull)} ❤️` : ''].filter(Boolean);
  return parts.join(' ') || 'hiçbir şey';
}

function Meet({ id, region, busy, hull, max, onAnswer }: { id: string; region: number; busy: boolean; hull: number; max: number; onAnswer: (v: number) => void }) {
  const m = MEETS[id];
  return (
    <section class="card dz-meet">
      <span class="dz-meet-icon">{m.icon}</span>
      <h2>{m.title}</h2>
      <p>{m.text}</p>
      <div class="dz-choices">
        {RULES.meets[id].map((outcomes, i) => {
          const r = risk(outcomes);
          return (
            <button type="button" key={i} class="dz-option" disabled={busy} onClick={() => onAnswer(i)}>
              <span class="dz-option-text">
                <b>{m.choices[i]}</b>
                <small>{outcomes.map((o) => (outcomes.length > 1 ? `%${o[0]}: ` : '') + outcomeText(o, region)).join(' · ')}</small>
                <small class={`dz-risk ${r.cls}`}>
                  {r.label}
                  {outcomes.some((o) => o[2] > 0) && hull >= max && ' · canın zaten dolu'}
                  {outcomes.some((o) => o[2] < 0) && hull <= 1 && ' · gemi batabilir!'}
                </small>
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

function Market({ trip, busy, onAnswer }: { trip: Trip; busy: boolean; onAnswer: (v: number) => void }) {
  const later = RULES.steps - trip.step - 1;
  return (
    <section class="card dz-meet">
      <span class="dz-meet-icon">⛺</span>
      <h2>Yüzen pazar</h2>
      <p>Satıcı tek bir mal seçmene izin veriyor. Mal limanda satılır, gemi batarsa yükle birlikte azalır.</p>
      <div class="dz-choices">
        {RULES.goods.map((g, i) => (
          <button type="button" key={g.id} class="dz-option" disabled={busy} onClick={() => onAnswer(i)}>
            <span class="dz-option-icon">{GOODS[g.id].icon}</span>
            <span class="dz-option-text">
              <b>{GOODS[g.id].name}</b>
              <small>{GOODS[g.id].text}</small>
              <small class="dz-option-meta">
                Şimdi {lootGold(g.worth, trip.r)} 🪙
                {g.grow > 0 && ` · sona kadar taşırsan ${lootGold(g.worth + g.grow * later, trip.r)} 🪙`}
                {g.crack < 0 && ` · her kötü durakta −${lootGold(-g.crack, trip.r)} 🪙`}
              </small>
            </span>
          </button>
        ))}
      </div>
    </section>
  );
}

/* ---------- Sonuç ---------- */

function ResultCard({ card, save, onClose }: { card: Card; save: Save; onClose: () => void }) {
  const { out } = card;
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    button.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const end = out.end;
  const headline =
    card.kind === 'boss'
      ? out.won
        ? 'Zafer!'
        : 'Bu sefer olmadı'
      : end === 'sunk'
        ? 'Gemin battı!'
        : end === 'full'
          ? 'Sefer tamamlandı!'
          : end === 'home'
            ? 'Limana döndün'
            : card.title;
  return (
    <div class="howto-backdrop dz-result-back">
      <div class={`card dz-result ${end ?? ''} ${out.won ? 'won' : ''}`} role="dialog" aria-modal="true" aria-label={headline}>
        <span class="dz-result-icon">{end === 'sunk' ? '🌊' : end === 'full' ? '🏁' : card.icon}</span>
        <h2>{headline}</h2>
        {out.stars !== undefined && (
          <p class="dz-stars" aria-label={`${out.stars} yıldız`}>
            {[0, 1, 2].map((i) => (
              <span key={i} class={i < out.stars! ? 'got' : ''} style={{ animationDelay: `${i * 0.18}s` }}>
                ★
              </span>
            ))}
          </p>
        )}
        <ul class="dz-result-list">
          {out.gold !== undefined && card.kind === 'stop' && (
            <li>{out.gold > 0 ? `📦 Yüke +${out.gold} altın` : out.gold < 0 ? `📦 Yükten −${-out.gold} altın` : '📦 Altın çıkmadı'}</li>
          )}
          {!!out.hull && <li class={out.hull < 0 ? 'bad' : 'ok'}>{out.hull < 0 ? `💥 Gemi hasar aldı: −${-out.hull} can` : '🔧 Gemi onarıldı: +1 can'}</li>}
          {out.fish && (
            <li>
              {FISH[out.fish].icon} {FISH[out.fish].name}
              {out.newFish && <b class="ok"> · yeni tür!</b>}
            </li>
          )}
          {card.kind === 'stop' && !end && out.stars === undefined && out.gold === undefined && <li>⛺ Mal ambara yüklendi.</li>}
          {end === 'sunk' && <li>Yükün %{out.daily ? RULES.saved + RULES.savedPerHold * RULES.daily.ambar : savedShare(save)} kadarı kurtuldu.</li>}
          {end === 'full' && <li>Altı durağı da geçtin: yükün %{RULES.full - 100} arttı.</li>}
          {end && (
            <li class="dz-banked">
              🪙 Limana <b>+{out.banked}</b> altın
            </li>
          )}
          {out.daily && <li>🌅 Bu, bugünkü sıralama puanın.</li>}
          {card.kind === 'boss' && out.won && (
            <>
              <li class="dz-banked">
                🪙 <b>+{out.gold}</b> altın
              </li>
              {save.bosses < REGION_COUNT && <li>🗺️ Yeni bölge açıldı: {REGIONS[save.region - 1].name}</li>}
            </>
          )}
          {card.kind === 'boss' && !out.won && <li>Gemine bir şey olmadı. Patron da yoruldu: bir dahaki dövüşte daha zayıf olacak.</li>}
        </ul>
        <button type="button" class="btn primary" ref={button} onClick={onClose}>
          {end || card.kind === 'boss' ? 'Limana' : 'Devam'}
        </button>
      </div>
    </div>
  );
}
