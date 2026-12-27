import { useEffect, useRef, useState } from 'preact/hooks';
import type { PlayerId, VersusViewProps } from '../../core/types';
import { colorOf } from '../../ui/colors';
import { MAX_GUESSES, TOOLS_FOR, VAULT_ROUNDS, active, inside, totalOf, type SoygunAction, type SoygunState, type Stage } from './logic';
import type { Feedback } from '../sifre/logic';
import { press as onPress } from '../arena/kit';
import './style.css';

type Secret = { attempts: { guess: string; fb: Feedback }[]; code: string | null } | null;

const STAGES: { id: Stage; icon: string; name: string }[] = [
  { id: 'sifre', icon: '🔐', name: 'Şifre' },
  { id: 'kasa', icon: '💰', name: 'Kasa dairesi' },
  { id: 'kacis', icon: '🚐', name: 'Kaçış' },
];

const INTROS: Record<string, { title: string; text: string[] }> = {
  sifre: {
    title: '🔐 1. Aşama: Kilit',
    text: [
      'Herkesin önünde kendi kilidi var. Rakamları farklı gizli şifreyi bul.',
      '🟢 doğru rakam doğru yerde, 🟡 doğru rakam yanlış yerde demek.',
      `Kilidi ilk açan ${TOOLS_FOR[0]}, ikinci ${TOOLS_FOR[1]}, sonra açanlar ${TOOLS_FOR[2]} sessiz alet kazanır. Aletler kasa dairesinde alarmı susturur.`,
    ],
  },
  kasa: {
    title: '💰 2. Aşama: Kasa dairesi',
    text: [
      'Her tur bir kasa masada. Herkes gizlice seçer: kasayı aç ya da çantanla sessizce çık.',
      'Açan herkes kasanın değerini çantasına koyar ama alarmı yükseltir (aletin varsa sessiz açarsın). Ortak kasaya da 1 altın gider.',
      'Alarm çalarsa içeride kalan herkes çantasının yarısını bırakıp kaçar. Çıkan geri giremez.',
    ],
  },
  kacis: {
    title: '🚐 3. Aşama: Kaçış',
    text: [
      'Ortak kasa kaçış aracında. Herkes gizlice seçer: 🤝 sadık kal ya da 🏃 kasayla kaç.',
      'Herkes sadıksa kasa eşit bölünür. Kaçaklar ekibin yarısı ya da daha azıysa kasayı onlar paylaşır.',
      'Kaçaklar yarıdan fazlaysa polis onları yakalar: çantalarının üçte birini kaybederler, kasa sadıklara kalır.',
    ],
  },
};

function Lock({ len, secret, can, send }: { len: number; secret: Secret; can: boolean; send: (a: SoygunAction) => void }) {
  const [typed, setTypedState] = useState('');
  // Keys can arrive faster than renders: keep the latest value in a ref.
  const cur = useRef('');
  const setTyped = (v: string) => {
    cur.current = v;
    setTypedState(v);
  };
  const attempts = secret?.attempts ?? [];
  const done = attempts.some((a) => a.fb.exact === len) || attempts.length >= MAX_GUESSES;
  const live = useRef({ can, done, attempts, send });
  live.current = { can, done, attempts, send };
  const press = (d: string) => {
    const t = cur.current;
    if (live.current.can && !live.current.done && !t.includes(d) && t.length < len) setTyped(t + d);
  };
  const back = () => setTyped(cur.current.slice(0, -1));
  const submit = () => {
    const t = cur.current;
    const L = live.current;
    if (!L.can || L.done || t.length !== len || L.attempts.some((a) => a.guess === t)) return;
    L.send({ t: 'guess', code: t });
    setTyped('');
  };
  const ref = { press, submit, back };
  const keys = useRef(ref);
  keys.current = ref;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (/^\d$/.test(e.key)) keys.current.press(e.key);
      else if (e.key === 'Backspace') keys.current.back();
      else if (e.key === 'Enter') keys.current.submit();
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  return (
    <div class="gs-lock">
      <ol class="gs-attempts">
        {attempts.length === 0 && <li class="muted">{len} farklı rakamlı şifreyi dene. {MAX_GUESSES} hakkın var.</li>}
        {attempts.map((a, i) => (
          <li key={i}>
            <span class="muted">{i + 1}.</span> <b class="gs-code">{a.guess}</b>
            <span class="gs-pegs">
              {'🟢'.repeat(a.fb.exact)}
              {'🟡'.repeat(a.fb.near)}
              {a.fb.exact + a.fb.near === 0 && <span class="muted">hiçbiri yok</span>}
            </span>
          </li>
        ))}
      </ol>
      {done ? (
        <p class="gs-done">{attempts.some((a) => a.fb.exact === len) ? '🔓 Kilit açıldı! Diğerlerini bekliyorsun.' : '🔒 Hakların bitti. Aletsiz gireceksin.'}</p>
      ) : (
        <>
          <div class="gs-slots">
            {Array.from({ length: len }, (_, i) => (
              <span key={i} class={typed[i] ? 'on' : ''}>
                {typed[i] ?? '•'}
              </span>
            ))}
          </div>
          <div class="gs-pad">
            {['1', '2', '3', '4', '5', '6', '7', '8', '9', '⌫', '0', '✓'].map((k) => (
              <button
                key={k}
                type="button"
                class={`hh-key ${k === '✓' ? 'go' : ''}`}
                disabled={!can || (k === '✓' && typed.length !== len) || (/\d/.test(k) && typed.includes(k))}
                {...onPress(() => (k === '⌫' ? ref.back() : k === '✓' ? submit() : press(k)))}
              >
                {k}
              </button>
            ))}
          </div>
          <small class="muted">{MAX_GUESSES - attempts.length} hak kaldı · klavye de olur</small>
        </>
      )}
    </div>
  );
}

export function SoygunView({ state, me, players, send, live, now, secret }: VersusViewProps<SoygunState, SoygunAction>) {
  const [, setT] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setT((x) => x + 1), 250);
    return () => clearInterval(t);
  }, []);
  const [mine, setMine] = useState<{ key: string; v: string } | null>(null);
  const sec = (secret as Secret) ?? null;
  const name = (id: PlayerId) => (id === me ? 'Sen' : (players.find((p) => p.id === id)?.name ?? '?'));
  const color = (id: PlayerId) => colorOf(players.find((p) => p.id === id)?.color);
  const alive = active(state);
  const playing = alive.includes(me);
  const t = playing ? state.thieves[me] : null;
  const remaining = state.phaseEnd ? Math.max(0, Math.ceil((state.phaseEnd - now()) / 1000)) : null;
  const fmt = (text: string) => text.replace(/@(\S+)/g, (_, id: string) => name(id));
  const key = `${state.stage}-${state.vaultRound}`;
  const myChoice = mine && mine.key === key ? mine.v : null;
  const stageIdx = STAGES.findIndex((x) => x.id === state.stage);
  const ranked = state.order.slice().sort((a, b) => totalOf(state.thieves[b]) - totalOf(state.thieves[a]));
  const alarmPct = Math.min(100, (state.alarm / state.alarmLimit) * 100);
  const pick = (v: string, a: SoygunAction) => {
    send(a);
    setMine({ key, v });
  };

  const title = {
    intro: 'Plan',
    lock: 'Kilidi aç',
    vault: `${state.vaultRound}/${VAULT_ROUNDS}. kasa: aç ya da çık`,
    reveal: state.last?.triggered ? '🚨 Alarm çaldı!' : `${state.vaultRound}. kasa açıldı`,
    escape: 'Kaçış: sadık mı kaçak mı?',
    over: 'Soygun bitti',
  }[state.phase];

  return (
    <div class="gs">
      <div class="gs-top">
        <ol class="gs-stages">
          {STAGES.map((st, i) => (
            <li key={st.id} class={i === stageIdx ? 'on' : i < stageIdx || state.stage === 'over' ? 'done' : ''}>
              <span>{st.icon}</span> {st.name}
            </li>
          ))}
        </ol>
        <b class="gs-phase">{title}</b>
        <div class={`kv-timer ${remaining !== null && remaining <= 5 && state.phase !== 'over' ? 'low' : ''}`}>
          {state.phase === 'over' ? '🏁' : (remaining ?? '…')}
        </div>
      </div>

      {state.stage !== 'sifre' && (
        <div class="gs-meters">
          <div class="gs-alarm" title={`Alarm ${state.alarm}/${state.alarmLimit}`}>
            <span>🚨 Alarm</span>
            <div class="gs-bar">
              <i style={{ width: `${alarmPct}%` }} class={alarmPct >= 70 ? 'hot' : ''} />
            </div>
            <b>
              {state.alarm}/{state.alarmLimit}
            </b>
          </div>
          <div class="gs-pot">
            🚐 Ortak kasa <b>{state.pot} 🪙</b>
          </div>
        </div>
      )}

      <div class="gs-main">
        <div class="gs-col">
          {state.phase === 'intro' && INTROS[state.stage] && (
            <section class="gs-panel gs-intro">
              <h3>{INTROS[state.stage].title}</h3>
              {INTROS[state.stage].text.map((x) => (
                <p key={x}>{x}</p>
              ))}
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

          {state.phase === 'lock' && (
            <section class="gs-panel">
              <h4>🔐 Kilidin ({state.codeLen} hane)</h4>
              {playing ? <Lock len={state.codeLen} secret={sec} can={live && !t?.cracked} send={send} /> : <p class="hint">Hırsızlar kilitlerle uğraşıyor…</p>}
            </section>
          )}

          {state.phase === 'vault' && (
            <section class="gs-panel">
              <h4>💰 {state.vaultRound}. kasa</h4>
              <div class="gs-vault">
                <span class="gs-vault-icon">🗄️</span>
                <b>{state.vault} 🪙</b>
                <small class="muted">açan herkese</small>
              </div>
              {t?.status === 'in' ? (
                <div class="gs-choices">
                  <button type="button" class={`gs-choice open ${myChoice === 'open' ? 'picked' : ''}`} disabled={!live} onClick={() => pick('open', { t: 'vault', open: true })}>
                    <b>🔓 Kasayı aç</b>
                    <small>{t.tools > 0 ? `🔧 aletle sessiz (${t.tools} alet)` : 'alarm +1'}</small>
                  </button>
                  <button type="button" class={`gs-choice out ${myChoice === 'out' ? 'picked' : ''}`} disabled={!live} onClick={() => pick('out', { t: 'vault', open: false })}>
                    <b>🚪 Çantanla çık</b>
                    <small>{t.bag} 🪙 güvende, geri giremezsin</small>
                  </button>
                </div>
              ) : (
                <p class="hint">{t?.status === 'out' ? 'Dışarıdasın, çantan güvende. Diğerlerini izliyorsun.' : t?.status === 'caught' ? 'Alarmda yakalandın.' : 'İzliyorsun.'}</p>
              )}
              <p class="hint">
                Seçmeyen içeride bekler, bir şey açmaz. {state.moved.length}/{inside(state).length} içerideki seçti. Alarm her açılışta artar, üstüne 0-2 rastgele gürültü gelir.
              </p>
            </section>
          )}

          {state.phase === 'reveal' && state.last && (
            <section class={`gs-panel ${state.last.triggered ? 'gs-red' : ''}`}>
              <h4>
                {state.last.triggered ? '🚨 ALARM! Herkes kaçıyor!' : `${state.last.round}. kasa: ${state.last.value} 🪙`}
              </h4>
              <ul class="gs-list">
                {state.last.opened.map((p) => (
                  <li key={p}>
                    <span class="dot" style={{ background: color(p) }} /> {name(p)} kasayı açtı +{state.last!.value}
                    {state.last!.silent.includes(p) && ' 🔧 sessizce'}
                  </li>
                ))}
                {state.last.left.map((p) => (
                  <li key={p}>
                    <span class="dot" style={{ background: color(p) }} /> {name(p)} çantasıyla çıktı ({state.thieves[p].bag} 🪙)
                  </li>
                ))}
                {state.last.caught.map((c) => (
                  <li key={c.id} class="bad">
                    <span class="dot" style={{ background: color(c.id) }} /> {name(c.id)} yakalandı, −{c.lost} 🪙
                  </li>
                ))}
              </ul>
              <p class="hint">
                Gürültü +{state.last.noise} → alarm {state.last.alarm}/{state.alarmLimit}
              </p>
              {playing && (
                <button class="btn small" type="button" disabled={!live || state.ready.includes(me)} onClick={() => send({ t: 'ready' })}>
                  {state.ready.includes(me) ? 'Bekleniyor…' : 'Devam'}
                </button>
              )}
            </section>
          )}

          {state.phase === 'escape' && (
            <section class="gs-panel">
              <h4>🚐 Ortak kasa: {state.pot} 🪙</h4>
              {playing && (
                <div class="gs-choices">
                  <button type="button" class={`gs-choice out ${myChoice === 'sadik' ? 'picked' : ''}`} disabled={!live} onClick={() => pick('sadik', { t: 'escape', choice: 'sadik' })}>
                    <b>🤝 Sadık kal</b>
                    <small>Herkes sadıksa kasa eşit bölünür</small>
                  </button>
                  <button type="button" class={`gs-choice open ${myChoice === 'kacak' ? 'picked' : ''}`} disabled={!live} onClick={() => pick('kacak', { t: 'escape', choice: 'kacak' })}>
                    <b>🏃 Kasayla kaç</b>
                    <small>Kaçaklar yarıdan fazlaysa polis yakalar</small>
                  </button>
                </div>
              )}
              <p class="hint">
                Konuşun, söz verin, ama seçim gizli! {state.escaped.length}/{alive.length} seçti. Seçmeyen sadık sayılır.
              </p>
            </section>
          )}

          {state.phase === 'over' && (
            <section class="gs-panel gs-final">
              <h3>
                {state.outcome === 'paylasim' ? '🤝 Ekip sadık kaldı' : state.outcome === 'kacaklar' ? '🏃 Kaçaklar kasayı kaptı' : state.outcome === 'polis' ? '🚓 Polis kaçakları yakaladı' : '🏁 Soygun bitti'}
              </h3>
              <table>
                <thead>
                  <tr>
                    <th />
                    <th>Seçim</th>
                    <th>💼 Çanta</th>
                    <th>🚐 Kasa payı</th>
                    <th>Toplam</th>
                  </tr>
                </thead>
                <tbody>
                  {ranked.map((id) => {
                    const x = state.thieves[id];
                    return (
                      <tr key={id} class={state.gone.includes(id) ? 'away' : ''}>
                        <td>
                          <span class="dot" style={{ background: color(id) }} /> {name(id)}
                        </td>
                        <td>{x.choice === 'kacak' ? '🏃' : x.choice === 'sadik' ? '🤝' : '–'}</td>
                        <td>
                          {x.bag}
                          {x.lost > 0 && <small class="muted"> (−{x.lost})</small>}
                        </td>
                        <td>{x.potShare}</td>
                        <td>
                          <b>{totalOf(x)}</b>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </section>
          )}
        </div>

        <div class="gs-col side">
          {t && (
            <section class="gs-panel">
              <h4>🕶️ Sen</h4>
              <div class="gs-stats">
                <span title="Çanta">💼 {t.bag}</span>
                <span title="Sessiz alet">🔧 {t.tools}</span>
                <span>{t.cracked ? `🔓 ${t.cracked}. açan` : state.stage === 'sifre' ? '🔒' : '🔒 açamadı'}</span>
              </div>
              {sec?.code && state.stage !== 'sifre' && <small class="muted">Kilidinin şifresi {sec.code} idi.</small>}
            </section>
          )}
          <section class="gs-panel">
            <h4>🎭 Ekip</h4>
            <ul class="gs-crew">
              {ranked.map((id) => {
                const x = state.thieves[id];
                const waiting =
                  (state.phase === 'vault' && x.status === 'in' && !state.moved.includes(id)) || (state.phase === 'escape' && !state.escaped.includes(id));
                const decided = (state.phase === 'vault' && state.moved.includes(id)) || (state.phase === 'escape' && state.escaped.includes(id));
                return (
                  <li key={id} class={`${id === me ? 'me' : ''} ${state.gone.includes(id) ? 'away' : ''}`}>
                    <span class="dot" style={{ background: color(id) }} />
                    <span class="pname">{players.find((p) => p.id === id)?.name ?? '?'}</span>
                    {state.stage === 'sifre' && <span class="gs-mini">{x.cracked ? `🔓${x.cracked}.` : `${x.guesses}/${MAX_GUESSES}`}</span>}
                    {state.stage !== 'sifre' && (
                      <span class="gs-mini">
                        {x.status === 'out' ? '🚪 dışarıda' : x.status === 'caught' ? '🚨 yakalandı' : '🏦 içeride'} · 🔧{x.tools}
                      </span>
                    )}
                    {waiting && <span title="Düşünüyor">…</span>}
                    {decided && <span title="Seçti">✅</span>}
                    <b>{x.bag}</b>
                  </li>
                );
              })}
            </ul>
          </section>
          <section class="gs-panel kv-log">
            <h4>📻 Telsiz</h4>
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
