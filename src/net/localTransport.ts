import { Emitter, sortPeers, type Envelope, type PeerMeta, type RoomLink, type Transport } from './transport';

const HEARTBEAT_MS = 1000;
const EXPIRE_MS = 3500;

/**
 * Same-browser transport over BroadcastChannel (works across tabs). Used when no
 * Supabase keys are configured, so the site is still playable for local testing.
 */
export class LocalTransport implements Transport {
  readonly label = 'Yerel (aynı tarayıcı)';

  async connect(room: string, meta: PeerMeta): Promise<RoomLink> {
    let me: PeerMeta = { ...meta };
    const bc = new BroadcastChannel(`mgb:${room}`);
    const messages = new Emitter<Envelope>();
    const peersEmitter = new Emitter<PeerMeta[]>();
    const seen = new Map<string, { meta: PeerMeta; at: number }>();
    let lastKey = '';

    const publishPeers = () => {
      const list = sortPeers([me, ...[...seen.values()].map((s) => s.meta)]);
      const key = list.map((p) => `${p.id}:${p.joinedAt}:${p.away ? 1 : 0}:${p.key ?? ''}`).join(',');
      if (key !== lastKey) {
        lastKey = key;
        peersEmitter.emit(list);
      }
    };

    bc.onmessage = (ev: MessageEvent) => {
      const msg = ev.data as { kind: 'hb' | 'bye' | 'msg'; meta?: PeerMeta; env?: Envelope; reply?: boolean };
      if (msg.kind === 'hb' && msg.meta) {
        const isNew = !seen.has(msg.meta.id);
        if (msg.meta.id === me.id) return;
        seen.set(msg.meta.id, { meta: msg.meta, at: Date.now() });
        if (isNew && !msg.reply) bc.postMessage({ kind: 'hb', meta: me, reply: true });
        publishPeers();
      } else if (msg.kind === 'bye' && msg.meta) {
        seen.delete(msg.meta.id);
        publishPeers();
      } else if (msg.kind === 'msg' && msg.env) {
        messages.emit(msg.env);
      }
    };

    const beat = () => {
      bc.postMessage({ kind: 'hb', meta: me });
      const now = Date.now();
      for (const [id, s] of seen) if (now - s.at > EXPIRE_MS) seen.delete(id);
      publishPeers();
    };
    const timer = setInterval(beat, HEARTBEAT_MS);
    const onUnload = () => bc.postMessage({ kind: 'bye', meta: me });
    window.addEventListener('pagehide', onUnload);
    beat();
    queueMicrotask(publishPeers);

    let closed = false;
    return {
      selfId: me.id,
      send(type, data) {
        if (!closed) bc.postMessage({ kind: 'msg', env: { from: me.id, type, data } });
      },
      onMessage: (cb) => messages.on(cb),
      updateMeta(patch) {
        me = { ...me, ...patch };
        beat();
      },
      onPeers: (cb) => {
        const off = peersEmitter.on(cb);
        lastKey = '';
        queueMicrotask(publishPeers);
        return off;
      },
      async close() {
        if (closed) return;
        closed = true;
        clearInterval(timer);
        window.removeEventListener('pagehide', onUnload);
        onUnload();
        bc.close();
        messages.clear();
        peersEmitter.clear();
      },
    };
  }
}
