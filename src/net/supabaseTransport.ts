import { createClient, type RealtimeChannel, type SupabaseClient } from '@supabase/supabase-js';
import { Emitter, sortPeers, type Envelope, type PeerMeta, type RoomLink, type Transport } from './transport';

/**
 * Online transport using Supabase Realtime: Broadcast for messages and Presence
 * for the member list. No database tables are needed.
 */
export class SupabaseTransport implements Transport {
  readonly label = 'Çevrim içi';
  private client: SupabaseClient;

  constructor(url: string, key: string) {
    this.client = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
      realtime: { params: { eventsPerSecond: 30 } },
    });
  }

  connect(room: string, me: PeerMeta): Promise<RoomLink> {
    const channel: RealtimeChannel = this.client.channel(`mgb-${room}`, {
      config: { broadcast: { self: false, ack: false }, presence: { key: me.id } },
    });
    const messages = new Emitter<Envelope>();
    const peers = new Emitter<PeerMeta[]>();
    let current: PeerMeta[] = [me];

    channel.on('broadcast', { event: 'm' }, ({ payload }) => messages.emit(payload as Envelope));
    channel.on('presence', { event: 'sync' }, () => {
      const state = channel.presenceState<PeerMeta>();
      const list = new Map<string, PeerMeta>([[me.id, me]]);
      for (const metas of Object.values(state)) {
        const m = metas[0];
        if (m?.id) list.set(m.id, { id: m.id, name: m.name, joinedAt: m.joinedAt });
      }
      current = sortPeers([...list.values()]);
      peers.emit(current);
    });

    return new Promise((resolve, reject) => {
      let settled = false;
      channel.subscribe(async (status, err) => {
        if (status === 'SUBSCRIBED') {
          await channel.track(me);
          if (settled) return; // re-subscribed after a reconnect: tracking again is enough
          settled = true;
          resolve({
            selfId: me.id,
            send(type, data) {
              void channel.send({ type: 'broadcast', event: 'm', payload: { from: me.id, type, data } });
            },
            onMessage: (cb) => messages.on(cb),
            onPeers: (cb) => {
              const off = peers.on(cb);
              queueMicrotask(() => cb(current));
              return off;
            },
            close: async () => {
              messages.clear();
              peers.clear();
              await channel.untrack().catch(() => {});
              await this.client.removeChannel(channel);
            },
          });
        } else if (!settled && (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT')) {
          settled = true;
          void this.client.removeChannel(channel);
          reject(err ?? new Error(`Bağlantı kurulamadı (${status})`));
        }
      });
    });
  }
}
