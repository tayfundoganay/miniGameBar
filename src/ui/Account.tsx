import { isPractice } from '../core/bots';
import { createPortal } from 'preact/compat';
import { useEffect, useState } from 'preact/hooks';
import {
  ACHIEVEMENTS,
  ACHIEVEMENT_XP,
  favoriteGames,
  levelTitle,
  recordDelta,
  roundDelta,
  tournamentDelta,
  type Achievement,
} from '../core/achievements';
import type { Round, RoomState } from '../core/roomState';
import { levelFor, type GameDefinition, type PlayerId } from '../core/types';
import { findGame } from '../games/registry';
import { AccountError, achievementContext, getAccount, isEmail, type AccountStore } from '../net/account';

/** The account store; the component re-renders when it changes. */
export function useAccount(): AccountStore {
  const store = getAccount();
  const [, setTick] = useState(0);
  useEffect(() => store.subscribe(() => setTick((t) => t + 1)), [store]);
  return store;
}

/** Small "level" chip shown next to a player name. */
export function LevelBadge({ level }: { level?: number }) {
  if (!level) return null;
  return (
    <span class="lvl-badge" title={`Seviye ${level} · ${levelTitle(level)}`}>
      Sv {level}
    </span>
  );
}

/**
 * Top-bar button: "Giriş yap" for guests, level and name when signed in.
 * `showLogout` adds a "Çıkış yap" button next to it (home page). Hidden in local mode.
 */
export function AccountButton({ showLogout = false }: { showLogout?: boolean }) {
  const store = useAccount();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    void store.refresh();
    // A phone keeps the page open in the background: pick up changes made on other devices.
    let last = Date.now();
    const onShow = () => {
      if (document.visibilityState !== 'visible' || Date.now() - last < 10_000) return;
      last = Date.now();
      void store.refresh();
    };
    document.addEventListener('visibilitychange', onShow);
    return () => document.removeEventListener('visibilitychange', onShow);
  }, []);
  if (store.status === 'off') return null;
  const me = store.me;
  const lvl = store.level;
  return (
    <>
      <button
        class={`btn small ghost account-btn ${me ? 'signed-in' : ''}`}
        type="button"
        title={me ? 'Profilin ve başarımların' : 'İsteğe bağlı hesap: başarımlar, seviye ve istatistikler'}
        onClick={() => setOpen(true)}
      >
        {me ? (
          <>
            <LevelBadge level={lvl?.level} /> <span class="account-btn-label">{me.username}</span>
          </>
        ) : (
          <>
            👤<span class="account-btn-label"> Giriş yap</span>
          </>
        )}
      </button>
      {me && showLogout && (
        <button class="btn small ghost logout-btn" type="button" title="Bu cihazda hesaptan çık" onClick={() => void store.logout()}>
          🚪<span class="account-btn-label"> Çıkış yap</span>
        </button>
      )}
      {open && <AccountModal onClose={() => setOpen(false)} />}
    </>
  );
}

function Modal({ label, onClose, children }: { label: string; onClose: () => void; children: preact.ComponentChildren }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);
  return createPortal(
    <div class="howto-backdrop" onClick={onClose}>
      <div class="card howto-modal account-modal" role="dialog" aria-modal="true" aria-label={label} onClick={(e) => e.stopPropagation()}>
        {children}
      </div>
    </div>,
    document.body,
  );
}

export function AccountModal({ onClose }: { onClose: () => void }) {
  const store = useAccount();
  return (
    <Modal label={store.me ? 'Profil' : 'Giriş yap'} onClose={onClose}>
      {store.me ? <ProfileView store={store} onClose={onClose} /> : <AuthForm store={store} onClose={onClose} />}
    </Modal>
  );
}

function AuthForm({ store, onClose }: { store: AccountStore; onClose: () => void }) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [password2, setPassword2] = useState('');
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: Event) => {
    e.preventDefault();
    if (busy) return;
    setError(null);
    if (mode === 'register' && !isEmail(email)) {
      setError('Geçerli bir e-posta adresi yaz.');
      return;
    }
    if (mode === 'register' && password !== password2) {
      setError('Şifreler aynı değil.');
      return;
    }
    setBusy(true);
    try {
      if (mode === 'login') await store.login(username, password);
      else await store.register(username, password, email);
    } catch (err) {
      setError(err instanceof AccountError ? err.message : 'Bir şeyler ters gitti, yeniden dene.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form class="auth-form" onSubmit={submit}>
      <h3>👤 Hesap <small class="muted">isteğe bağlı</small></h3>
      <p class="hint">
        Hesapsız da her oyunu oynayabilirsin. Hesap açarsan oynadığın her oyun profiline işlenir: 🏅 başarımlar açarsın, XP toplayıp
        seviye atlarsın, istatistiklerin ve ⭐ favorilerin her cihazda seninle gelir.
      </p>
      <div class="seg small" role="tablist">
        <button type="button" role="tab" aria-selected={mode === 'login'} class={mode === 'login' ? 'on' : ''} onClick={() => setMode('login')}>
          Giriş yap
        </button>
        <button type="button" role="tab" aria-selected={mode === 'register'} class={mode === 'register' ? 'on' : ''} onClick={() => setMode('register')}>
          Hesap aç
        </button>
      </div>
      <label>
        Kullanıcı adı
        <input
          value={username}
          maxLength={16}
          autoComplete="username"
          autoCapitalize="off"
          spellcheck={false}
          autoFocus
          placeholder="3-16 karakter"
          onInput={(e) => setUsername((e.target as HTMLInputElement).value)}
        />
      </label>
      {mode === 'register' && (
        <label>
          E-posta
          <input
            type="email"
            value={email}
            maxLength={254}
            autoComplete="email"
            inputMode="email"
            placeholder="ornek@eposta.com"
            onInput={(e) => setEmail((e.target as HTMLInputElement).value)}
          />
          <small class="hint">Onay istenmez; sadece şifreni unutursan diye saklanır, kimseye gösterilmez.</small>
        </label>
      )}
      <label>
        Şifre
        <input
          type="password"
          value={password}
          maxLength={72}
          autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
          placeholder="en az 6 karakter"
          onInput={(e) => setPassword((e.target as HTMLInputElement).value)}
        />
      </label>
      {mode === 'register' && (
        <label>
          Şifre (tekrar)
          <input
            type="password"
            value={password2}
            maxLength={72}
            autoComplete="new-password"
            onInput={(e) => setPassword2((e.target as HTMLInputElement).value)}
          />
        </label>
      )}
      {mode === 'register' && <p class="hint">Başka yerde kullanmadığın bir şifre seç.</p>}
      {error && <p class="error">{error}</p>}
      <div class="actions">
        <button class="btn" type="button" onClick={onClose}>
          Vazgeç
        </button>
        <button class="btn primary" type="submit" disabled={busy || username.trim().length < 3 || password.length < 6 || (mode === 'register' && !email.trim())}>
          {busy ? 'Bekle…' : mode === 'login' ? 'Giriş yap' : 'Hesabı aç'}
        </button>
      </div>
    </form>
  );
}

function ProfileView({ store, onClose }: { store: AccountStore; onClose: () => void }) {
  const me = store.me!;
  const lvl = store.level!;
  const n = me.progress.n;
  const played = n.played ?? 0;
  const wins = n.wins ?? 0;
  const ctx = achievementContext();
  const unlocked = ACHIEVEMENTS.filter((a) => a.id in me.achievements).length;
  const favs = favoriteGames(me.progress);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [pw, setPw] = useState('');
  const [error, setError] = useState<string | null>(null);

  const stats: [string, string | number][] = [
    ['Oyun', played],
    ['Galibiyet', wins],
    ['Kazanma oranı', played ? `%${Math.round((wins / played) * 100)}` : '-'],
    ['En uzun seri', n.bestStreak ?? 0],
    ['Farklı oyun', `${me.progress.s.games?.length ?? 0}/${ctx.totalGames}`],
    ['Turnuva birinciliği', n.tourneyWins ?? 0],
  ];

  return (
    <div class="profile">
      <h3>
        <LevelBadge level={lvl.level} /> {me.username} <small class="muted">{levelTitle(lvl.level)}</small>
      </h3>
      <div class="xp">
        <div class="xp-bar" role="progressbar" aria-valuemin={0} aria-valuemax={lvl.need} aria-valuenow={lvl.into}>
          <span style={{ width: `${Math.min(100, (lvl.into / lvl.need) * 100)}%` }} />
        </div>
        <small class="muted">
          Seviye {lvl.level + 1} için {lvl.into}/{lvl.need} XP · Toplam {lvl.total} XP
        </small>
        <small class="hint">XP = oyunlarda kazandığın puan + her başarım için {ACHIEVEMENT_XP} XP.</small>
      </div>
      {!me.email && <EmailBox store={store} />}
      <div class="stat-grid">
        {stats.map(([k, v]) => (
          <div class="stat" key={k}>
            <b>{v}</b>
            <small>{k}</small>
          </div>
        ))}
      </div>
      {favs.length > 0 && (
        <div class="favs">
          <b>En çok oynadıkların</b>
          <ol>
            {favs.map((f) => {
              const g = findGame(f.gameId);
              return (
                <li key={f.gameId}>
                  {g?.icon ?? '🎲'} {g?.name ?? f.gameId}{' '}
                  <small class="muted">
                    {f.played} oyun · {f.wins} galibiyet
                  </small>
                </li>
              );
            })}
          </ol>
        </div>
      )}
      <div class="ach-head">
        <b>🏅 Başarımlar</b>
        <small class="muted">
          {unlocked}/{ACHIEVEMENTS.length}
        </small>
      </div>
      <ul class="ach-grid">
        {ACHIEVEMENTS.map((a) => {
          const at = me.achievements[a.id];
          const [cur, target] = a.goal(me.progress, ctx);
          return (
            <li key={a.id} class={at ? 'on' : ''} title={at ? `${new Date(at).toLocaleDateString('tr-TR')} tarihinde açıldı` : a.desc}>
              <span class="ach-icon">{at ? a.icon : '🔒'}</span>
              <span class="ach-text">
                <b>{a.name}</b>
                <small>{a.desc}</small>
                {!at && target > 1 && (
                  <span class="ach-progress">
                    <span style={{ width: `${Math.min(100, (cur / target) * 100)}%` }} />
                    <em>
                      {Math.min(cur, target)}/{target}
                    </em>
                  </span>
                )}
              </span>
            </li>
          );
        })}
      </ul>
      {me.email && <EmailBox store={store} />}
      {error && <p class="error">{error}</p>}
      {confirmDelete ? (
        <form
          class="delete-account"
          onSubmit={async (e) => {
            e.preventDefault();
            setError(null);
            try {
              await store.deleteAccount(pw);
              onClose();
            } catch (err) {
              setError(err instanceof AccountError ? err.message : 'Silinemedi, yeniden dene.');
            }
          }}
        >
          <p class="hint">Hesabın, başarımların ve istatistiklerin kalıcı olarak silinir. Onaylamak için şifreni yaz.</p>
          <input type="password" value={pw} autoComplete="current-password" onInput={(e) => setPw((e.target as HTMLInputElement).value)} />
          <div class="actions">
            <button class="btn" type="button" onClick={() => setConfirmDelete(false)}>
              Vazgeç
            </button>
            <button class="btn danger" type="submit" disabled={pw.length < 6}>
              Hesabı sil
            </button>
          </div>
        </form>
      ) : (
        <div class="actions">
          <button class="btn small ghost" type="button" onClick={() => setConfirmDelete(true)}>
            Hesabı sil
          </button>
          <button class="btn" type="button" onClick={() => void store.logout().then(onClose)}>
            Çıkış yap
          </button>
          <button class="btn primary" type="button" onClick={onClose}>
            Kapat
          </button>
        </div>
      )}
    </div>
  );
}

/** Shows the account's e-mail; accounts made before e-mails were asked can add one here. */
function EmailBox({ store }: { store: AccountStore }) {
  const current = store.me?.email ?? null;
  const [editing, setEditing] = useState(false);
  const [email, setEmail] = useState(current ?? '');
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!editing) {
    return (
      <div class={`email-box ${current ? '' : 'missing'}`}>
        <span>
          ✉️ {current ? <b>{current}</b> : <b>E-posta eklenmemiş.</b>}
          {!current && <small class="hint"> Şifreni unutursan hesabına dönebilmen için bir e-posta ekle.</small>}
        </span>
        <button class={`btn small ${current ? 'ghost' : 'primary'}`} type="button" onClick={() => setEditing(true)}>
          {current ? 'Değiştir' : 'E-posta ekle'}
        </button>
      </div>
    );
  }
  return (
    <form
      class="email-box editing"
      onSubmit={async (e) => {
        e.preventDefault();
        if (busy) return;
        if (!isEmail(email)) {
          setError('Geçerli bir e-posta adresi yaz.');
          return;
        }
        setBusy(true);
        setError(null);
        try {
          await store.setEmail(pw, email);
          setEditing(false);
          setPw('');
        } catch (err) {
          setError(err instanceof AccountError ? err.message : 'Kaydedilemedi, yeniden dene.');
        } finally {
          setBusy(false);
        }
      }}
    >
      <label>
        E-posta
        <input type="email" value={email} maxLength={254} autoComplete="email" inputMode="email" autoFocus onInput={(e) => setEmail((e.target as HTMLInputElement).value)} />
      </label>
      <label>
        Şifren (onay için)
        <input type="password" value={pw} maxLength={72} autoComplete="current-password" onInput={(e) => setPw((e.target as HTMLInputElement).value)} />
      </label>
      {error && <p class="error">{error}</p>}
      <div class="actions">
        <button class="btn" type="button" onClick={() => setEditing(false)}>
          Vazgeç
        </button>
        <button class="btn primary" type="submit" disabled={busy || !email.trim() || pw.length < 6}>
          {busy ? 'Bekle…' : 'Kaydet'}
        </button>
      </div>
    </form>
  );
}

interface UnlockToast {
  key: number;
  a: Achievement;
}

/** "Başarım açıldı" notices, shown anywhere on the site. */
export function AchievementToasts() {
  const [toasts, setToasts] = useState<UnlockToast[]>([]);
  useEffect(() => {
    let seq = 0;
    return getAccount().onUnlock((list) => {
      const added = list.map((a) => ({ key: ++seq, a }));
      setToasts((t) => [...t, ...added].slice(-3));
      const keys = new Set(added.map((x) => x.key));
      setTimeout(() => setToasts((t) => t.filter((x) => !keys.has(x.key))), 5000);
    });
  }, []);
  if (!toasts.length) return null;
  return (
    <div class="toasts ach-toasts" role="status" aria-live="polite">
      {toasts.map(({ key, a }) => (
        <div key={key} class="toast toast-ach">
          <span class="ach-icon">{a.icon}</span>
          <span>
            <small>Başarım açıldı!</small> <b>{a.name}</b>
          </span>
        </div>
      ))}
    </div>
  );
}

/** Adds a finished round to the signed-in player's progress (once per round). */
export function useRoundProgress(roomCode: string, round: Round, game: GameDefinition, me: PlayerId): void {
  useEffect(() => {
    const store = getAccount();
    if (store.status !== 'in' || !store.me) return;
    const result = round.result;
    if (!result || !round.participants.includes(me)) return;
    // Skipped tournament games give nobody points: nothing to count.
    if (!round.points || !(me in round.points)) return;
    if (isPractice(round.participants)) return;
    const players = round.participants.length;
    const won = players >= 2 && result.ranking.length > 1 && result.ranking[0].includes(me);
    const delta = roundDelta(
      {
        gameId: game.id,
        tags: game.tags,
        race: game.kind === 'race',
        team: !!round.teams,
        level: game.levels ? levelFor(game, round.level) : undefined,
        players,
        won,
        points: round.points[me] ?? 0,
        hour: new Date().getHours(),
      },
      store.me.progress,
    );
    void store.record(`${roomCode}:${round.id}:${round.seed}`, delta);
  }, [round.id, round.seed]);
}

/** Counts a finished tournament (or multi-game run) once. */
export function useTournamentProgress(state: RoomState, won: boolean, me: PlayerId): void {
  const t = state.tournament;
  const key = t?.survival ? `${state.code}:sk:${t.startedAt}:${t.history[0]?.roundId ?? 0}` : t ? `${state.code}:t:${t.gameIds.join(',')}:${t.history[0]?.roundId ?? 0}` : '';
  useEffect(() => {
    const store = getAccount();
    if (!t || store.status !== 'in' || !t.history.some((h) => me in h.points)) return;
    void store.record(key, tournamentDelta(won));
  }, [key]);
}

/** Counts a new personal best or an all-time first place. */
export function noteRecord(roundKey: string, personalBest: boolean, place: number): void {
  const store = getAccount();
  if (store.status !== 'in') return;
  const d = recordDelta(personalBest, place);
  if (d) void store.record(`${roundKey}:rec`, d);
}
