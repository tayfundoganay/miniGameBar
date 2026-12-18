import { Emitter, sortPeers, type Envelope, type PeerMeta, type RoomLink, type Transport } from './transport';

interface Member {
  meta: PeerMeta;
  messages: Emitter<Envelope>;
  peers: Emitter<PeerMeta[]>;
}

/** In-process transport for tests. Delivery is async (microtask), like a real network. */
export class MemoryTransport implements Transport {
  readonly label = 'Bellek';
  private rooms = new Map<string, Map<string, Member>>();

  async connect(room: string, me: PeerMeta): Promise<RoomLink> {
    const members = this.rooms.get(room) ?? new Map<string, Member>();
    this.rooms.set(room, members);
    const self: Member = { meta: { ...me }, messages: new Emitter(), peers: new Emitter() };
    members.set(me.id, self);
    const notifyPeers = () => {
      const list = sortPeers([...members.values()].map((m) => m.meta));
      for (const m of members.values()) queueMicrotask(() => m.peers.emit(list));
    };
    notifyPeers();
    let closed = false;
    return {
      selfId: me.id,
      send(type, data) {
        if (closed) return;
        const env: Envelope = { from: me.id, type, data: structuredClone(data) };
        for (const m of members.values()) {
          if (m !== self) queueMicrotask(() => m.messages.emit(env));
        }
      },
      onMessage: (cb) => self.messages.on(cb),
      updateMeta(patch) {
        self.meta = { ...self.meta, ...patch };
        notifyPeers();
      },
      onPeers: (cb) => {
        const off = self.peers.on(cb);
        // Replay the current list, like presence does for a fresh subscriber.
        queueMicrotask(() => cb(sortPeers([...members.values()].map((m) => m.meta))));
        return off;
      },
      async close() {
        if (closed) return;
        closed = true;
        members.delete(me.id);
        self.messages.clear();
        self.peers.clear();
        notifyPeers();
      },
    };
  }
}
