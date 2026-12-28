import { useEffect, useState } from 'preact/hooks';
import { DIFFICULTIES } from '../core/types';
import { GAMES } from '../games/registry';
import { activeGames, getGameSwitches, tournamentGames, tournamentKey, useDisabledGames } from '../net/gameSwitch';

const PW_KEY = 'mgb.adminPw';

function savedPassword(): string {
  try {
    return sessionStorage.getItem(PW_KEY) ?? '';
  } catch {
    return '';
  }
}

/** True when the page was opened as `?yonetim`. */
export function isAdminPage(): boolean {
  return typeof location !== 'undefined' && new URLSearchParams(location.search).has('yonetim');
}

/** What the switches in the list control: the whole site, or the tournament draw. */
type Scope = 'site' | 'turnuva';

/**
 * Admin panel (`?yonetim`): switch games on and off for everyone, and pick
 * the games a random tournament may draw. Online it asks for the admin password set in `supabase/game_switches.sql`.
 */
export function Admin() {
  const sw = getGameSwitches();
  const off = useDisabledGames();
  const [pw, setPw] = useState(savedPassword);
  const [authed, setAuthed] = useState(!sw.hasServer);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [scope, setScope] = useState<Scope>('site');
  const active = activeGames(GAMES, off);
  const inTournament = tournamentGames(GAMES, off);

  const login = async (password: string) => {
    setBusy('login');
    setError(null);
    try {
      if (await sw.checkPassword(password)) {
        setAuthed(true);
        try {
          sessionStorage.setItem(PW_KEY, password);
        } catch {
          /* asked again next time */
        }
        await sw.refresh(true);
      } else {
        setError('Şifre yanlış.');
      }
    } catch (e) {
      setError(`Sunucuya ulaşılamadı ya da kurulum eksik (supabase/game_switches.sql): ${(e as Error).message ?? e}`);
    } finally {
      setBusy(null);
    }
  };

  useEffect(() => {
    if (sw.hasServer && pw) void login(pw);
  }, []);

  const toggle = async (id: string, enabled: boolean) => {
    if (!enabled && active.length <= 1) {
      setError('En az bir oyun aktif kalmalı.');
      return;
    }
    setBusy(id);
    setError(null);
    try {
      await sw.set(pw, id, enabled);
    } catch (e) {
      setError(`Kaydedilemedi: ${(e as Error).message ?? e}`);
    } finally {
      setBusy(null);
    }
  };

  const setTournament = async (ids: string[], included: boolean) => {
    setBusy(ids.length === 1 ? ids[0] : 'all');
    setError(null);
    try {
      await sw.setTournament(pw, ids, included);
    } catch (e) {
      setError(`Kaydedilemedi: ${(e as Error).message ?? e}`);
    } finally {
      setBusy(null);
    }
  };

  const back = location.pathname;

  if (!authed) {
    return (
      <main class="home admin">
        <form
          class="card join-card"
          onSubmit={(e) => {
            e.preventDefault();
            if (pw) void login(pw);
          }}
        >
          <h2>⚙️ Oyun yönetimi</h2>
          <label>
            Yönetim şifresi
            <input type="password" value={pw} autoFocus autoComplete="current-password" onInput={(e) => setPw((e.target as HTMLInputElement).value)} />
          </label>
          <button class="btn primary big" type="submit" disabled={!pw || busy === 'login'}>
            {busy === 'login' ? 'Kontrol ediliyor…' : 'Giriş'}
          </button>
          {error && <p class="error">{error}</p>}
          <a class="admin-back" href={back}>
            ← Siteye dön
          </a>
        </form>
      </main>
    );
  }

  const q = query.trim().toLocaleLowerCase('tr-TR');
  const shown = q ? GAMES.filter((g) => g.name.toLocaleLowerCase('tr-TR').includes(q)) : GAMES;
  const tourney = scope === 'turnuva';
  const eligible = active.filter((g) => !g.adult);
  const onCount = tourney ? inTournament.length : active.length;
  const offCount = (tourney ? eligible.length : GAMES.length) - onCount;

  return (
    <main class="home admin">
      <section class="card admin-card">
        <div class="admin-head">
          <h2>⚙️ Oyun yönetimi</h2>
          <a class="admin-back" href={back}>
            ← Siteye dön
          </a>
        </div>
        <div class="seg" role="tablist" aria-label="Ne ayarlanıyor">
          <button type="button" role="tab" aria-selected={!tourney} class={tourney ? '' : 'on'} onClick={() => setScope('site')}>
            🎮 Site
          </button>
          <button type="button" role="tab" aria-selected={tourney} class={tourney ? 'on' : ''} onClick={() => setScope('turnuva')}>
            🏆 Turnuva
          </button>
        </div>
        <p class="hint">
          {tourney
            ? 'Turnuvada sadece burada seçili oyunlar çıkar ve turnuva sekmesinde listelenir. Çıkardığın oyunlar tek oyunda ve çoklu oyunda oynanmaya devam eder.'
            : 'Pasif yaptığın oyunlar herkes için lobide, çoklu oyunda ve turnuvada görünmez. İstediğin zaman tekrar aktif yapabilirsin; rekorlar silinmez.'}
          {!sw.hasServer && ' Yerel moddasın: ayar sadece bu cihazda geçerli.'}
        </p>
        <p class="admin-count">
          <b>{onCount}</b> {tourney ? 'turnuvada' : 'aktif'} · <b>{offCount}</b> {tourney ? 'turnuva dışı' : 'pasif'}
        </p>
        {tourney && (
          <div class="admin-bulk">
            <button class="btn" type="button" disabled={busy !== null || !offCount} onClick={() => void setTournament(eligible.map((g) => g.id), true)}>
              Hepsini ekle
            </button>
            <button class="btn" type="button" disabled={busy !== null || !onCount} onClick={() => void setTournament(eligible.map((g) => g.id), false)}>
              Hepsini çıkar
            </button>
            {busy === 'all' && <span class="muted">Kaydediliyor…</span>}
          </div>
        )}
        {tourney && busy === null && onCount < 2 && <p class="error">Turnuva başlatılabilmesi için en az 2 oyun seç.</p>}
        <input
          class="admin-search"
          type="search"
          placeholder="Oyun ara…"
          value={query}
          onInput={(e) => setQuery((e.target as HTMLInputElement).value)}
        />
        {error && <p class="error">{error}</p>}
        <ul class="admin-list">
          {shown.map((g) => {
            const siteOn = !off.has(g.id);
            const locked = tourney && (!siteOn || !!g.adult);
            const on = tourney ? !locked && !off.has(tournamentKey(g.id)) : siteOn;
            const label = !tourney ? (on ? 'Aktif' : 'Pasif') : !siteOn ? 'Sitede pasif' : g.adult ? '+18, çıkmaz' : on ? 'Turnuvada' : 'Dışarıda';
            const d = DIFFICULTIES.find((x) => x.id === g.difficulty);
            return (
              <li key={g.id} class={on ? '' : 'off'}>
                <label class="admin-row">
                  <span class="icon">{g.icon}</span>
                  <span class="admin-name">
                    <strong>{g.name}</strong>
                    <small class="muted">
                      {d?.label} · {g.minPlayers === g.maxPlayers ? g.minPlayers : `${g.minPlayers}-${g.maxPlayers}`} kişi
                    </small>
                  </span>
                  <span class="admin-state">{busy === g.id ? '…' : label}</span>
                  <input
                    type="checkbox"
                    role="switch"
                    class="switch"
                    checked={on}
                    disabled={busy !== null || locked}
                    onChange={(e) => {
                      const box = e.target as HTMLInputElement;
                      const want = box.checked;
                      // The list decides what the switch shows, also when saving fails.
                      box.checked = on;
                      void (tourney ? setTournament([g.id], want) : toggle(g.id, want));
                    }}
                  />
                </label>
              </li>
            );
          })}
        </ul>
      </section>
    </main>
  );
}
