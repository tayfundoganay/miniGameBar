import { useEffect, useState } from 'preact/hooks';
import { useActiveGames } from '../net/gameSwitch';
import { AccountButton, useAccount } from './Account';
import { GameIcon } from './GameIcon';
import { Logo } from './Logo';
import { ThemePicker } from './ThemePicker';
import { cleanName, codeFromHash, lastRoom, newRoomCode, normalizeCode, savedName, saveName } from './session';

/** Games shown before "show all": enough to get the idea without a long scroll. */
const SHOWCASE = 12;
/** The cube pyramid beside the join card, top row first. */
const PYRAMID = [[0], [1, 2], [3, 4, 5]];

interface Props {
  onJoin: (code: string, name: string) => void;
  busy: boolean;
  error: string | null;
  online: boolean;
  /** Called once the page is idle, so joining a room does not wait for a download. */
  warmUp?: () => void;
}

export function Home({ onJoin, busy, error, online, warmUp }: Props) {
  const account = useAccount();
  // Signed in, an empty name box means "use my account name"; the box shows it as a hint.
  const accountName = cleanName(account.me?.username ?? '');
  const [name, setName] = useState(() => {
    const saved = savedName();
    return saved === accountName ? '' : saved;
  });
  const playName = cleanName(name) || accountName;
  const [code, setCode] = useState(codeFromHash());
  const games = useActiveGames();
  const [allGames, setAllGames] = useState(false);
  // Dropped out of a room (closed tab, phone restart): offer the way back.
  const [back, setBack] = useState(lastRoom);
  useEffect(() => {
    const t = setInterval(() => setBack(lastRoom()), 2000);
    return () => clearInterval(t);
  }, []);
  const valid = playName.length > 0;

  useEffect(() => {
    if (!warmUp) return;
    const idle = (window as { requestIdleCallback?: (cb: () => void) => number }).requestIdleCallback;
    const id = idle ? idle(warmUp) : window.setTimeout(warmUp, 300);
    return () => (idle ? window.cancelIdleCallback?.(id) : window.clearTimeout(id));
  }, []);

  const submit = (roomCode: string) => {
    if (!valid || busy) return;
    // Only a typed name is remembered, so the account name does not stay after signing out.
    saveName(cleanName(name));
    onJoin(roomCode, playName);
  };

  return (
    <main class="home">
      <div class="home-corner">
        <AccountButton showLogout />
        <ThemePicker />
      </div>
      <div class="home-top">
        <section class="hero">
          <h1 aria-label="Mini Oyun Bar">
            <Logo />
          </h1>
          <p>Arkadaşlarınla aynı odaya gir, kısa ve rekabetçi oyunlarda puan topla.</p>
          <div class="hero-cubes" aria-hidden="true">
            {PYRAMID.map((row, r) => (
              <span key={r} style={{ '--row': PYRAMID.length - 1 - r }}>
                {row.map((n) => {
                  const g = games[Math.floor((n * games.length) / 6)];
                  return g && <GameIcon key={g.id} game={g} color={n} />;
                })}
              </span>
            ))}
          </div>
        </section>

        <div class="home-join">
          {back && (
            <div class="card back-card">
              <p>
                Yarım kalan odan var: <b>{back.code}</b>
              </p>
              <button class="btn primary" type="button" disabled={busy} onClick={() => onJoin(back.code, back.name)}>
                ↩ Odaya geri dön
              </button>
            </div>
          )}

          <form
            class="card join-card"
            onSubmit={(e) => {
              e.preventDefault();
              submit(code.length === 4 ? code : newRoomCode());
            }}
          >
            <label>
              Takma adın
              <input
                value={name}
                maxLength={16}
                placeholder={accountName || 'ör. Kaptan'}
                autoComplete="nickname"
                autoCapitalize="words"
                enterKeyHint="go"
                autoFocus={!playName}
                onInput={(e) => setName((e.target as HTMLInputElement).value)}
              />
            </label>
            <div class="join-row">
              <label class="grow">
                Oda kodu
                <input
                  value={code}
                  placeholder="ABCD"
                  class="code-input"
                  autoComplete="off"
                  autoCapitalize="characters"
                  autoCorrect="off"
                  spellcheck={false}
                  enterKeyHint="go"
                  autoFocus={!!playName && !code}
                  onInput={(e) => setCode(normalizeCode((e.target as HTMLInputElement).value))}
                />
              </label>
              <button class="btn" type="submit" disabled={!valid || code.length !== 4 || busy}>
                Katıl
              </button>
            </div>
            <div class="divider">ya da</div>
            <button class="btn primary big" type="button" disabled={!valid || busy} onClick={() => submit(newRoomCode())}>
              {busy ? 'Bağlanıyor…' : 'Yeni oda kur'}
            </button>
            {error && <p class="error">{error}</p>}
            {!online && (
              <p class="note">
                Çevrim içi sunucu ayarlanmamış: şimdilik sadece aynı tarayıcının farklı sekmeleri birbirini görür.
              </p>
            )}
          </form>
        </div>
      </div>

      <a class="dz-entry" href={online ? '?deniz' : '?deniz&yerel'}>
        <span class="dz-entry-icon">⛵</span>
        <span>
          <b>Sis Denizi</b> <span class="dz-entry-new">YENİ</span>
          <small>Tek kişilik macera: seferlere çık, gemini büyüt, patronları yen. İlerlemen hesabında kalır.</small>
        </span>
        <span aria-hidden="true">▶</span>
      </a>

      <section class="showcase">
        <h2>Odada seni bekleyen {games.length} oyun</h2>
        <div class="showcase-grid">
          {(allGames ? games : games.slice(0, SHOWCASE)).map((g) => (
            <div class="mini-card" key={g.id}>
              <GameIcon game={g} />
              <div>
                <strong>{g.name}</strong>
                <small>{g.tagline}</small>
              </div>
            </div>
          ))}
        </div>
        {!allGames && games.length > SHOWCASE && (
          <button class="btn" type="button" onClick={() => setAllGames(true)}>
            Tüm oyunları göster
          </button>
        )}
      </section>
      <a class="admin-link" href="?yonetim">⚙️ Oyun yönetimi</a>
    </main>
  );
}
