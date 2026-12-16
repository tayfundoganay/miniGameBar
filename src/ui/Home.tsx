import { useState } from 'preact/hooks';
import { GAMES } from '../games/registry';
import { cleanName, codeFromHash, newRoomCode, normalizeCode, savedName } from './session';

interface Props {
  onJoin: (code: string, name: string) => void;
  busy: boolean;
  error: string | null;
  online: boolean;
}

export function Home({ onJoin, busy, error, online }: Props) {
  const [name, setName] = useState(savedName());
  const [code, setCode] = useState(codeFromHash());
  const valid = cleanName(name).length > 0;

  const submit = (roomCode: string) => {
    if (!valid || busy) return;
    onJoin(roomCode, cleanName(name));
  };

  return (
    <main class="home">
      <section class="hero">
        <h1>
          Mini <span>Oyun</span> Bar
        </h1>
        <p>Arkadaşlarınla aynı odaya gir, kısa ve rekabetçi oyunlarda puan topla.</p>
      </section>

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
            placeholder="ör. Kaptan"
            autoFocus={!name}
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
              autoFocus={!!name && !code}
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

      <section class="showcase">
        {GAMES.map((g) => (
          <div class="mini-card" key={g.id}>
            <span class="icon">{g.icon}</span>
            <div>
              <strong>{g.name}</strong>
              <small>{g.tagline}</small>
            </div>
          </div>
        ))}
      </section>
    </main>
  );
}
