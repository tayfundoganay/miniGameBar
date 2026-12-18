import { useEffect, useState } from 'preact/hooks';
import { RoomController } from '../core/room';
import { Sealer, canSeal } from '../core/seal';
import { GAMES } from '../games/registry';
import { getTransport, isOnline } from '../net';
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

  const join = async (code: string, name: string) => {
    setBusy(true);
    setError(null);
    saveName(name);
    try {
      // Key pair for private game info (cards, secret words); see core/seal.ts.
      const sealer = canSeal() ? await Sealer.create().catch(() => undefined) : undefined;
      const me = { id: playerId(code), name, joinedAt: Date.now(), ...(sealer ? { key: sealer.publicKey } : {}) };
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

  if (active) return <Room room={active.room} code={active.code} transportLabel={transport.label} onLeave={leave} />;
  return <Home onJoin={join} busy={busy} error={error} online={isOnline()} warmUp={() => transport.warmUp?.()} />;
}
