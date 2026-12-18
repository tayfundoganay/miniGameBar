import { useEffect, useState } from 'preact/hooks';
import type { PlayerId, VersusViewProps } from '../../core/types';
import { colorOf } from '../../ui/colors';
import {
  FOREST_GAIN,
  ITEMS,
  JOBS,
  JOB_INFO,
  MAX_HEALTH,
  RESCUE_BONUS,
  WOOD_PER_SEAT,
  WRECK_ROUNDS,
  active,
  scoreOf,
  seatsFor,
  type AdaAction,
  type AdaState,
  type Castaway,
  type Job,
  type Stage,
} from './logic';
import './style.css';

const STAGES: { id: Stage; icon: string; name: string }[] = [
  { id: 'enkaz', icon: '🚢', name: 'Enkaz' },
  { id: 'ada', icon: '🏝️', name: 'Ada' },
  { id: 'kurtarma', icon: '🛟', name: 'Kurtarma' },
];

function intro(stage: Stage, s: AdaState): { title: string; text: string[] } | null {
  if (stage === 'enkaz')
    return {
      title: '🚢 1. Aşama: Batan gemi',
      text: [
        `Gemi batıyor! ${WRECK_ROUNDS} kez sandıklar yüzecek; herkes gizlice birini kapar.`,
        'Aynı sandığı iki kişi kaparsa sandık batar, ikisi de eli boş kalır.',
        'Erzak hayatta tutar, ip ve bıçak adada korur, ilaç bir yarayı önler, sandık hazinedir.',
      ],
    };
  if (stage === 'ada')
    return {
      title: '🏝️ 2. Aşama: Issız ada',
      text: [
        `${s.days} gün boyunca her sabah gizlice bir iş seç. Herkes her gün 1 erzak yer; erzak yoksa −1 can.`,
        `Odun işaret ateşini büyütür: her ${WOOD_PER_SEAT[s.level]} odun kurtarma gemisinde 1 koltuk demek.`,
        `Orman +${FOREST_GAIN} erzak, mağara hazine verir (gidenler bölüşür). Canı biten sadece dinlenebilir.`,
      ],
    };
  if (stage === 'kurtarma') {
    const seats = seatsFor(s.fire, s.level, active(s).length);
    return {
      title: '🛟 3. Aşama: Kurtarma gemisi',
      text: [
        `İşaret ateşi ${s.fire} odunla yandı: gemide ${seats} koltuk var (${active(s).length} kişisiniz).`,
        'Herkes gizlice erzak teklif eder; en çok veren biner. Eşitlikte daha çok odun taşıyan öne geçer.',
        `Kurtulan +${RESCUE_BONUS} puan alır, adada kalan hazinesinin yarısını kaybeder.`,
      ],
    };
  }
  return null;
}

function Hearts({ n }: { n: number }) {
  return (
    <span class="ad-hearts" aria-label={`${n} can`}>
      {Array.from({ length: MAX_HEALTH }, (_, i) => (i < n ? '❤️' : '🤍')).join('')}
    </span>
  );
}

function Inventory({ c }: { c: Castaway }) {
  return (
    <span class="ad-inv">
      <span title="Erzak">🥫{c.erzak}</span>
      <span title="Hazine">💰{c.treasure}</span>
      <span title="Taşıdığı odun">🪵{c.wood}</span>
      {c.rope && <span title="İp">🪢</span>}
      {c.knife && <span title="Bıçak">🔪</span>}
      {c.medicine > 0 && <span title="İlaç">💊{c.medicine > 1 ? c.medicine : ''}</span>}
    </span>
  );
}

export function AdaView({ state, me, players, send, live, now, secret }: VersusViewProps<AdaState, AdaAction>) {
  const [, setT] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setT((x) => x + 1), 250);
    return () => clearInterval(t);
  }, []);
  const [bid, setBid] = useState(0);
  const key = `${state.stage}-${state.round}-${state.phase}`;
  useEffect(() => setBid(0), [key]);
  const mine = (secret as { mine?: number | Job } | null)?.mine ?? null;
  const name = (id: PlayerId) => (id === me ? 'Sen' : (players.find((p) => p.id === id)?.name ?? '?'));
  const color = (id: PlayerId) => colorOf(players.find((p) => p.id === id)?.color);
  const alive = active(state);
  const playing = alive.includes(me);
  const c = playing ? state.people[me] : null;
  const end = state.phase === 'choose' ? state.deadline : state.phaseEnd;
  const remaining = end ? Math.max(0, Math.ceil((end - now()) / 1000)) : null;
  const stageIdx = STAGES.findIndex((x) => x.id === state.stage);
  const can = live && playing && state.phase === 'choose';
  const seats = seatsFor(state.fire, state.level, alive.length);
  const info = state.phase === 'intro' ? intro(state.stage, state) : null;
  const rv = state.phase === 'reveal' ? state.reveal : null;

  const title = (() => {
    if (state.stage === 'over') return 'Macera bitti';
    if (state.phase === 'intro') return 'Hazırlık';
    if (state.stage === 'enkaz') return state.phase === 'choose' ? `${state.round + 1}/${WRECK_ROUNDS}. dalga: bir sandık kap` : `${state.round + 1}. dalgada olanlar`;
    if (state.stage === 'ada') return state.phase === 'choose' ? `${state.round + 1}/${state.days}. gün: işini seç` : `${state.round + 1}. günün sonu`;
    return state.phase === 'choose' ? 'Koltuk için gizli erzak teklifi' : 'Gemiye binenler';
  })();

  return (
    <div class="vd ad">
      <div class="vd-top">
        <ol class="vd-stages">
          {STAGES.map((st, i) => (
            <li key={st.id} class={i === stageIdx ? 'on' : i < stageIdx || state.stage === 'over' ? 'done' : ''}>
              <span>{st.icon}</span> {st.name}
            </li>
          ))}
        </ol>
        <b class="vd-phase">{title}</b>
        <div class={`kv-timer ${remaining !== null && remaining <= 5 && state.phase === 'choose' ? 'low' : ''}`}>{state.stage === 'over' ? '🏁' : (remaining ?? '…')}</div>
      </div>

      <div class="ad-fire" title="İşaret ateşi">
        <span class="ad-flame" style={{ '--f': Math.min(1, state.fire / (WOOD_PER_SEAT[state.level] * alive.length)) } as any}>
          🔥
        </span>
        <span>
          İşaret ateşi: <b>{state.fire}</b> odun · kurtarma gemisinde <b>{seats}</b>/{alive.length} koltuk
        </span>
      </div>

      <div class="vd-main">
        <div class="vd-col">
          {info && (
            <section class="vd-panel vd-intro ad-intro">
              <h3>{info.title}</h3>
              {info.text.map((t) => (
                <p key={t}>{t}</p>
              ))}
              {playing && (
                <button class="btn primary" type="button" disabled={!live || state.ready.includes(me)} onClick={() => send({ t: 'next' })}>
                  {state.ready.includes(me) ? 'Hazırsın ✓' : 'Hazırım'}
                </button>
              )}
              <small class="muted">
                {state.ready.length}/{alive.length} hazır
              </small>
            </section>
          )}

          {state.stage === 'enkaz' && state.phase !== 'intro' && (
            <section class="vd-panel ad-sea">
              <div class="vd-stall">
                {state.crates.map((cr, i) => {
                  const takers = rv?.stage === 'enkaz' ? alive.filter((p) => rv.picks[p] === i) : [];
                  return (
                    <button key={i} type="button" class={`vd-item ad-crate ${mine === i ? 'mine' : ''} ${takers.length > 1 ? 'sunk' : ''}`} disabled={!can} onClick={() => send({ t: 'pick', crate: i })}>
                      <span class="vd-item-icon">{ITEMS[cr.kind].icon}</span>
                      <b>
                        {ITEMS[cr.kind].name}
                        {cr.kind === 'erzak' || cr.kind === 'sandik' ? ` ×${cr.amount}` : ''}
                      </b>
                      <small>{ITEMS[cr.kind].text}</small>
                      {takers.length > 0 && (
                        <span class="ad-takers">
                          {takers.map((p) => (
                            <span key={p} class="dot" style={{ background: color(p) }} title={name(p)} />
                          ))}
                          {takers.length > 1 ? ' battı!' : ` ${name(takers[0])}`}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
              {state.phase === 'choose' && (
                <small class="muted">
                  {mine !== null ? 'Seçimin gizli; istersen değiştirebilirsin. ' : ''}
                  {state.done.length}/{alive.length} kişi kaptı
                </small>
              )}
            </section>
          )}

          {state.stage === 'ada' && state.phase === 'choose' && c && (
            <section class="vd-panel">
              {c.health <= 0 && <p class="ad-warn">Canın kalmadı: bugün sadece dinlenebilirsin.</p>}
              <div class="ad-jobs">
                {JOBS.map((j) => (
                  <button key={j} type="button" class={`ad-job ${mine === j ? 'mine' : ''}`} disabled={!can || (c.health <= 0 && j !== 'dinlen')} onClick={() => send({ t: 'job', job: j })}>
                    <span class="vd-item-icon">{JOB_INFO[j].icon}</span>
                    <b>{JOB_INFO[j].name}</b>
                    <small>{JOB_INFO[j].text}</small>
                    {j === 'orman' && c.knife && <em>🔪 güvende</em>}
                    {j === 'magara' && c.rope && <em>🪢 güvende</em>}
                  </button>
                ))}
              </div>
              <small class="muted">
                {c.erzak > 0 ? `Bu akşam 1 erzak yiyeceksin (${c.erzak} var).` : 'Erzağın yok: bu akşam aç kalırsan −1 can!'} {state.done.length}/{alive.length} kişi seçti
              </small>
            </section>
          )}

          {rv?.stage === 'ada' && (
            <section class="vd-panel">
              <h4>
                🌙 {state.round + 1}. gün · mağarada {rv.cave} hazine vardı
              </h4>
              <ul class="ad-log">
                {alive.map((p) => (
                  <li key={p}>
                    <span class="dot" style={{ background: color(p) }} /> <b>{name(p)}</b> {JOB_INFO[rv.jobs[p]].icon} {JOB_INFO[rv.jobs[p]].name.toLowerCase()}: {(rv.events[p] ?? []).join(', ')}
                  </li>
                ))}
              </ul>
            </section>
          )}

          {state.stage === 'kurtarma' && state.phase === 'choose' && c && (
            <section class="vd-panel">
              <p>
                {seats >= alive.length ? 'Herkese yer var, ama yine de teklif ver: kimse bir şey bilmiyor!' : `${alive.length} kişiden sadece ${seats} kişi binebilir.`} Teklif ettiğin erzak sadece binersen gider.
              </p>
              <div class="vd-bid">
                <button type="button" class="btn small ghost" disabled={bid <= 0} onClick={() => setBid(bid - 1)}>
                  −
                </button>
                <b class="vd-bid-v">{Math.min(bid, c.erzak)} 🥫</b>
                <button type="button" class="btn small ghost" disabled={bid >= c.erzak} onClick={() => setBid(bid + 1)}>
                  +
                </button>
                <button type="button" class="btn primary" disabled={!can} onClick={() => send({ t: 'bid', amount: Math.min(bid, c.erzak) })}>
                  {mine === null ? 'Gizli teklif ver' : 'Teklifi değiştir'}
                </button>
                <small class="muted">
                  {mine !== null ? `Teklifin: ${mine} erzak. ` : ''}
                  {state.done.length}/{alive.length} teklif verdi
                </small>
              </div>
            </section>
          )}

          {rv?.stage === 'kurtarma' && (
            <section class="vd-panel">
              <h4>🛟 Gemide {rv.seats} koltuk vardı</h4>
              <ul class="ad-log">
                {alive
                  .slice()
                  .sort((a, b) => Number(rv.rescued.includes(b)) - Number(rv.rescued.includes(a)) || rv.bids[b] - rv.bids[a])
                  .map((p) => (
                    <li key={p} class={rv.rescued.includes(p) ? 'ok' : 'left'}>
                      <span class="dot" style={{ background: color(p) }} /> <b>{name(p)}</b> {rv.bids[p]} erzak teklif etti ·{' '}
                      {rv.rescued.includes(p) ? '🛟 kurtuldu!' : '🏝️ adada kaldı'}
                    </li>
                  ))}
              </ul>
            </section>
          )}

          {state.phase === 'reveal' && state.stage !== 'over' && playing && (
            <div class="py-actions">
              <button type="button" class="btn primary" disabled={!live || state.ready.includes(me)} onClick={() => send({ t: 'next' })}>
                {state.ready.includes(me) ? `Bekleniyor (${state.ready.length}/${alive.length})` : 'Devam'}
              </button>
            </div>
          )}

          {state.stage === 'over' && state.final && (
            <section class="vd-panel vd-intro">
              <h3>🏁 Macera bitti</h3>
              <p>Puan = hazine + kalan erzak, kurtulana +{RESCUE_BONUS}; adada kalan hazinesinin yarısını kaybeder.</p>
            </section>
          )}
        </div>

        <aside class="vd-panel ad-side">
          <h4>Kazazedeler</h4>
          {state.order
            .slice()
            .sort((a, b) => scoreOf(state.people[b], state.rescued.includes(b)) - scoreOf(state.people[a], state.rescued.includes(a)))
            .map((p) => {
              const pc = state.people[p];
              return (
                <div key={p} class={`ad-person ${state.gone.includes(p) ? 'gone' : ''} ${p === me ? 'me' : ''}`}>
                  <div class="ad-person-top">
                    <span class="dot" style={{ background: color(p) }} /> <b>{name(p)}</b>
                    {state.phase === 'choose' && alive.includes(p) && <span class="ad-done">{state.done.includes(p) ? '✓' : '…'}</span>}
                    <Hearts n={pc.health} />
                    <b class="ad-score">{state.final ? state.final[p] : scoreOf(pc, state.rescued.includes(p))}</b>
                  </div>
                  <Inventory c={pc} />
                </div>
              );
            })}
        </aside>
      </div>
    </div>
  );
}
