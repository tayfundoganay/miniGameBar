import { useEffect, useState } from 'preact/hooks';
import { RoomController } from '../core/room';
import { Sealer, canSeal } from '../core/seal';
import { GAMES } from '../games/registry';
import { getTransport, isOnline } from '../net';
import { getAccount, setAchievementContext } from '../net/account';
import { useActiveGames } from '../net/gameSwitch';
import { AchievementToasts } from './Account';
import { Home } from './Home';
import { Room } from './Room';
import { codeFromHash, holdSeat, playerId, saveName } from './session';

interface Active {
  room: RoomController;
  code: string;
}

export function App() {
  const [active, setActive] = useState<Active | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const transport = getTransport();
  setAchievementContext({ totalGames: useActiveGames().length });

  const join = async (code: string, name: string) => {
    setBusy(true);
    setError(null);
    saveName(name);
    try {
      // Key pair for private game info (cards, secret words); see core/seal.ts.
      const sealer = canSeal() ? await Sealer.create().catch(() => undefined) : undefined;
      const lvl = getAccount().level?.level;
      const me = { id: playerId(code), name, joinedAt: Date.now(), ...(sealer ? { key: sealer.publicKey } : {}), ...(lvl ? { lvl } : {}) };
      const link = await transport.connect(code, me);
      const room = new RoomController(link, me, code, { games: GAMES, sealer });
      history.replaceState(null, '', `#/${code}`);
      setActive({ room, code });
    } catch (e) {
      setError(`Bağlanılamadı: ${(e as Error).message ?? e}`);
    } finally {
      setBusy(false);
    }
  };

  const leave = () => {
    void active?.room.leave();
    setActive(null);
    history.replaceState(null, '', location.pathname);
  };

  useEffect(() => (active ? holdSeat(active.code, active.room.selfId) : undefined), [active]);

  useEffect(() => {
    const onHash = () => {
      if (active && codeFromHash() !== active.code) leave();
    };
    window.addEventListener('hashchange', onHash);
    const onUnload = () => void active?.room.leave();
    window.addEventListener('pagehide', onUnload);
    return () => {
      window.removeEventListener('hashchange', onHash);
      window.removeEventListener('pagehide', onUnload);
    };
  }, [active]);

  return (
    <>
      {active ? (
        <Room room={active.room} code={active.code} transportLabel={transport.label} onLeave={leave} />
      ) : (
        <Home onJoin={join} busy={busy} error={error} online={isOnline()} warmUp={() => transport.warmUp?.()} />
      )}
      <AchievementToasts />
    </>
  );
}
