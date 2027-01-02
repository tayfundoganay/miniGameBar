import { useEffect, useRef, useState } from 'preact/hooks';
import { useActiveGames } from '../net/gameSwitch';
import { AccountButton, useAccount } from './Account';
import { SHELVES, shelfOf, type ShelfId } from '../core/shelves';
import type { GameDefinition } from '../core/types';
import { GameIcon } from './GameIcon';
import { HowToModal } from './HowTo';
import { Logo } from './Logo';
import { NewVersion } from './NewVersion';
import { ThemePicker } from './ThemePicker';
import { cleanName, codeFromHash, codeFromText, lastRoom, newRoomCode, savedName, saveName } from './session';

/** Games shown before "show all": enough to get the idea without a long scroll. */
const SHOWCASE = 12;
/** The cube pyramid beside the join card, top row first. */
const PYRAMID = [[0], [1, 2], [3, 4, 5]];

type Mode = 'create' | 'join';

interface Props {
  /** `byCode`: the player typed or followed a code, so the room should already have someone in it. */
  onJoin: (code: string, name: string, byCode?: boolean) => void;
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
  /** The room in the invite link this page was opened with, if any. */
  const [invited] = useState(() => (codeFromHash().length === 4 ? codeFromHash() : ''));
  const [code, setCode] = useState(invited);
  const [mode, setMode] = useState<Mode>(invited ? 'join' : 'create');
  const [missing, setMissing] = useState<'name' | 'code' | null>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const codeRef = useRef<HTMLInputElement>(null);
  const games = useActiveGames();
  const [allGames, setAllGames] = useState(false);
  const [shelf, setShelf] = useState<ShelfId>('parti');
  const [guide, setGuide] = useState<GameDefinition | null>(null);
  const onShelf = games.filter((g) => shelfOf(g) === shelf).sort((a, b) => Number(!!a.adult) - Number(!!b.adult));
  // Dropped out of a room (closed tab, phone restart): offer the way back.
  const [back, setBack] = useState(lastRoom);
  useEffect(() => {
    const t = setInterval(() => setBack(lastRoom()), 2000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    if (!warmUp) return;
    const idle = (window as { requestIdleCallback?: (cb: () => void) => number }).requestIdleCallback;
    const id = idle ? idle(warmUp) : window.setTimeout(warmUp, 300);
    return () => (idle ? window.cancelIdleCallback?.(id) : window.clearTimeout(id));
  }, []);

  const pickMode = (m: Mode) => {
    setMode(m);
    setMissing(null);
  };

  // The button always answers: when something is missing it says what, and moves there.
  const submit = () => {
    if (busy) return;
    if (mode === 'join' && code.length !== 4) {
      setMissing('code');
      codeRef.current?.focus();
      return;
    }
    if (!playName) {
      setMissing('name');
      nameRef.current?.focus();
      return;
    }
    // Only a typed name is remembered, so the account name does not stay after signing out.
    saveName(cleanName(name));
    onJoin(mode === 'join' ? code : newRoomCode(), playName, mode === 'join');
  };

  return (
    <main class="home">
      <NewVersion />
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
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              submit();
            }}
          >
            <div class="seg join-tabs" role="tablist" aria-label="Ne yapmak istiyorsun?">
              <button type="button" role="tab" aria-selected={mode === 'create'} class={mode === 'create' ? 'on' : ''} onClick={() => pickMode('create')}>
                Oda kur
              </button>
              <button type="button" role="tab" aria-selected={mode === 'join'} class={mode === 'join' ? 'on' : ''} onClick={() => pickMode('join')}>
                Odaya katıl
              </button>
            </div>
            <p class="join-hint">
              {mode === 'create'
                ? 'Yeni bir oda açılır. Linkini arkadaşlarına gönderir, oyunu sen seçersin.'
                : invited && code === invited
                  ? `${invited} odasına davet edildin. Adını yaz, katıl.`
                  : 'Arkadaşının gönderdiği 4 harfli kodu yaz.'}
            </p>
            {mode === 'join' && (
              <label>
                Oda kodu
                <input
                  ref={codeRef}
                  value={code}
                  placeholder="ABCD"
                  class="code-input"
                  autoComplete="off"
                  autoCapitalize="characters"
                  autoCorrect="off"
                  spellcheck={false}
                  enterKeyHint={playName ? 'go' : 'next'}
                  aria-invalid={missing === 'code'}
                  onInput={(e) => {
                    setCode(codeFromText((e.target as HTMLInputElement).value));
                    setMissing(null);
                  }}
                />
                {missing === 'code' && <span class="error">Oda kodu 4 harf olmalı.</span>}
              </label>
            )}
            <label>
              Takma adın
              <input
                ref={nameRef}
                value={name}
                maxLength={16}
                placeholder={accountName || 'ör. Kaptan'}
                autoComplete="nickname"
                autoCapitalize="words"
                enterKeyHint="go"
                autoFocus={!playName}
                aria-invalid={missing === 'name'}
                onInput={(e) => {
                  setName((e.target as HTMLInputElement).value);
                  setMissing(null);
                }}
              />
              {missing === 'name' && <span class="error">Önce bir takma ad yaz.</span>}
            </label>
            <button class="btn primary big" type="submit" disabled={busy}>
              {busy ? 'Bağlanıyor…' : mode === 'create' ? 'Oda kur' : code.length === 4 ? `${code} odasına katıl` : 'Odaya katıl'}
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
        <div class="filter" role="group" aria-label="Oyun türleri">
          {SHELVES.map((s) => (
            <button
              type="button"
              key={s.id}
              class={`chip ${shelf === s.id ? 'on' : ''}`}
              aria-pressed={shelf === s.id}
              onClick={() => {
                setShelf(s.id);
                setAllGames(false);
              }}
            >
              {s.icon} {s.label} <small>{games.filter((g) => shelfOf(g) === s.id).length}</small>
            </button>
          ))}
        </div>
        <div class="showcase-grid">
          {(allGames ? onShelf : onShelf.slice(0, SHOWCASE)).map((g) => (
            <button type="button" class="mini-card" key={g.id} title={`${g.name}: nasıl oynanır?`} onClick={() => setGuide(g)}>
              <GameIcon game={g} />
              <span>
                <strong>{g.name}</strong>
                <small>{g.tagline}</small>
              </span>
            </button>
          ))}
        </div>
        {!allGames && onShelf.length > SHOWCASE && (
          <button class="btn" type="button" onClick={() => setAllGames(true)}>
            {onShelf.length - SHOWCASE} oyun daha göster
          </button>
        )}
        {guide && <HowToModal game={guide} onClose={() => setGuide(null)} />}
      </section>
      <a class="admin-link" href="?yonetim">⚙️ Oyun yönetimi</a>
    </main>
  );
}
