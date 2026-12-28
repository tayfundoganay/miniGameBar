import { useEffect, useRef, useState } from 'preact/hooks';
import { RoomController } from '../core/room';
import { Sealer, canSeal } from '../core/seal';
import { GAMES } from '../games/registry';
import { getTransport, isOnline } from '../net';
import { getAccount, setAchievementContext } from '../net/account';
import { useActiveGames } from '../net/gameSwitch';
import { AchievementToasts } from './Account';
import { Home } from './Home';
import { Room } from './Room';
import { codeFromHash, holdSeat, loadCopy, playerId, pruneSaved, releaseSeat, roomToReturnTo, saveCopy, type Return } from './session';

interface Active {
  room: RoomController;
  code: string;
  name: string;
  byCode: boolean;
}

/** Waits between tries to get back into a room (the network may still be coming up). */
const RETRY_MS = [1000, 2000, 4000, 8000, 8000, 8000, 8000, 8000];
/** How often the room is copied to this device (see `RoomController.copy`). */
const COPY_EVERY_MS = 2000;

export function App() {
  const [active, setActive] = useState<Active | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** The page was reloaded mid-room: going back in by itself. */
  const [returning, setReturning] = useState<Return | null>(roomToReturnTo);
  /** Increases with every join or cancel, so an overtaken attempt drops its connection. */
  const attempt = useRef(0);
  const transport = getTransport();
  setAchievementContext({ totalGames: useActiveGames().length });

  const join = async (code: string, name: string, byCode = false): Promise<boolean> => {
    const mine = ++attempt.current;
    setBusy(true);
    setError(null);
    try {
      // Key pair for private game info (cards, secret words); see core/seal.ts.
      const sealer = canSeal() ? await Sealer.create().catch(() => undefined) : undefined;
      const lvl = getAccount().level?.level;
      const id = playerId(code);
      const me = { id, name, joinedAt: Date.now(), ...(sealer ? { key: sealer.publicKey } : {}), ...(lvl ? { lvl } : {}) };
      const link = await transport.connect(code, me);
      if (mine !== attempt.current) {
        void link.close();
        return true;
      }
      const room = new RoomController(link, me, code, { games: GAMES, sealer, resume: loadCopy(code, id) });
      history.replaceState(null, '', `#/${code}`);
      setActive({ room, code, name, byCode });
      return true;
    } catch (e) {
      if (mine === attempt.current) setError(`Bağlanılamadı: ${(e as Error).message ?? e}`);
      return false;
    } finally {
      if (mine === attempt.current) setBusy(false);
    }
  };

  // Back into the room after a reload; keeps trying while the network comes up.
  useEffect(() => {
    pruneSaved();
    if (!returning) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const go = async (n: number) => {
      const ok = await join(returning.code, returning.name);
      if (stopped) return;
      if (ok || n >= RETRY_MS.length) setReturning(null);
      else timer = setTimeout(() => void go(n + 1), RETRY_MS[n]);
    };
    void go(0);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [returning]);
  const cancelReturn = () => {
    attempt.current++;
    setBusy(false);
    setError(null);
    setReturning(null);
  };

  const leave = () => {
    if (active) {
      void active.room.leave();
      releaseSeat(active.code, active.room.selfId, active.name, true);
    }
    setActive(null);
    history.replaceState(null, '', location.pathname);
  };

  const kicked = () => {
    setError(`Oda sahibi seni ${active?.code} odasından çıkardı.`);
    leave();
  };

  useEffect(() => {
    if (!active) return;
    const { room, code, name } = active;
    const letGo = holdSeat(code, room.selfId, name);
    let last: unknown = null;
    const keep = () => {
      const copy = room.copy();
      if (!copy || copy.state === last) return;
      last = copy.state;
      saveCopy(code, room.selfId, copy);
    };
    const t = setInterval(keep, COPY_EVERY_MS);
    const onHide = () => {
      if (document.visibilityState === 'hidden') keep();
    };
    window.addEventListener('pagehide', keep);
    document.addEventListener('visibilitychange', onHide);
    return () => {
      letGo();
      clearInterval(t);
      window.removeEventListener('pagehide', keep);
      document.removeEventListener('visibilitychange', onHide);
    };
  }, [active]);

  useEffect(() => {
    const onHash = () => {
      if (active && codeFromHash() !== active.code) leave();
    };
    window.addEventListener('hashchange', onHash);
    const onUnload = () => {
      if (!active) return;
      void active.room.leave(false);
      releaseSeat(active.code, active.room.selfId, active.name, false);
    };
    // The browser brought back a page it had put aside: its connection is closed, so start over.
    const onShow = (e: PageTransitionEvent) => {
      if (e.persisted && active) location.reload();
    };
    window.addEventListener('pagehide', onUnload);
    window.addEventListener('pageshow', onShow);
    return () => {
      window.removeEventListener('hashchange', onHash);
      window.removeEventListener('pagehide', onUnload);
      window.removeEventListener('pageshow', onShow);
    };
  }, [active]);

  return (
    <>
      {active ? (
        <Room room={active.room} code={active.code} byCode={active.byCode} transportLabel={transport.label} onLeave={leave} onKicked={kicked} />
      ) : returning ? (
        <main class="home">
          <div class="card returning" role="status">
            <h2>Odaya dönülüyor…</h2>
            <p>
              <b>{returning.code}</b> odasına <b>{returning.name}</b> olarak yeniden bağlanıyorsun. Oyun kaldığı yerden devam edecek.
            </p>
            <button class="btn" type="button" onClick={cancelReturn}>
              Vazgeç
            </button>
          </div>
        </main>
      ) : (
        <Home onJoin={join} busy={busy} error={error} online={isOnline()} warmUp={() => transport.warmUp?.()} />
      )}
      <AchievementToasts />
    </>
  );
}
