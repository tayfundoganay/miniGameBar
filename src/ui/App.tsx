import { useEffect, useState } from 'preact/hooks';
import { RoomController } from '../core/room';
import { GAMES } from '../games/registry';
import { getTransport, isOnline } from '../net';
import { Home } from './Home';
import { Room } from './Room';
import { codeFromHash, playerId, saveName } from './session';

interface Active {
  room: RoomController;
  code: string;
}

export function App() {
  const [active, setActive] = useState<Active | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const transport = getTransport();

  const join = async (code: string, name: string) => {
    setBusy(true);
    setError(null);
    saveName(name);
    try {
      const me = { id: playerId(), name, joinedAt: Date.now() };
      const link = await transport.connect(code, me);
      const room = new RoomController(link, me, code, { games: GAMES });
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

  if (active) return <Room room={active.room} code={active.code} transportLabel={transport.label} onLeave={leave} />;
  return <Home onJoin={join} busy={busy} error={error} online={isOnline()} warmUp={() => transport.warmUp?.()} />;
}
