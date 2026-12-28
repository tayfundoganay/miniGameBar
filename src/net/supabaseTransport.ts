import type { RealtimeChannel } from '@supabase/supabase-js';
import { supabaseClient } from './supabaseClient';
import { Emitter, cleanMeta, sortPeers, type Envelope, type LinkStatus, type PeerMeta, type RoomLink, type Transport } from './transport';

/**
 * Online transport using Supabase Realtime: Broadcast for messages and Presence
 * for the member list. No database tables are needed.
 */
export class SupabaseTransport implements Transport {
  readonly label = 'Çevrim içi';

  constructor(
    private url: string,
    private key: string,
  ) {}

  /** Starts downloading the client early, e.g. while the home form is filled in. */
  warmUp(): void {
    void supabaseClient(this.url, this.key).catch(() => {});
  }

  async connect(room: string, meta: PeerMeta): Promise<RoomLink> {
    let me: PeerMeta = { ...meta };
    const client = await supabaseClient(this.url, this.key);
    const channel: RealtimeChannel = client.channel(`mgb-${room}`, {
      config: { broadcast: { self: false, ack: false }, presence: { key: me.id } },
    });
    const messages = new Emitter<Envelope>();
    const peers = new Emitter<PeerMeta[]>();
    const statusEmitter = new Emitter<LinkStatus>();
    let current: PeerMeta[] = [me];
    let lastStatus: LinkStatus = 'ok';
    const setStatus = (s: LinkStatus) => {
      if (s === lastStatus) return;
      lastStatus = s;
      statusEmitter.emit(s);
    };
    const onOffline = () => setStatus('lost');
    // Back from the background or the network: make sure the socket reconnects soon.
    const onWake = () => {
      if (document.visibilityState !== 'visible') return;
      if (!client.realtime.isConnected()) client.realtime.connect();
      // The network blinked but the connection survived: nothing will re-subscribe, so say it is fine.
      else if (navigator.onLine && channel.state === 'joined') setStatus('ok');
    };
    const listen = (on: boolean) => {
      const f = on ? 'addEventListener' : 'removeEventListener';
      window[f]('offline', onOffline);
      window[f]('online', onWake);
      document[f]('visibilitychange', onWake);
    };
    listen(true);

    channel.on('broadcast', { event: 'm' }, ({ payload }) => messages.emit(payload as Envelope));
    channel.on('presence', { event: 'sync' }, () => {
      const state = channel.presenceState<PeerMeta>();
      const list = new Map<string, PeerMeta>([[me.id, me]]);
      for (const metas of Object.values(state)) {
        const m = cleanMeta(metas[metas.length - 1]);
        if (m && m.id !== me.id) list.set(m.id, m);
      }
      current = sortPeers([...list.values()]);
      peers.emit(current);
    });

    return new Promise((resolve, reject) => {
      let settled = false;
      channel.subscribe(async (status, err) => {
        if (status === 'SUBSCRIBED') {
          setStatus('ok');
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
            updateMeta(patch) {
              me = { ...me, ...patch };
              current = sortPeers(current.map((p) => (p.id === me.id ? me : p)));
              peers.emit(current);
              void channel.track(me).catch(() => {});
            },
            onStatus: (cb) => statusEmitter.on(cb),
            close: async () => {
              listen(false);
              messages.clear();
              peers.clear();
              statusEmitter.clear();
              await channel.untrack().catch(() => {});
              await client.removeChannel(channel);
            },
          });
        } else if (settled) {
          // CHANNEL_ERROR / TIMED_OUT / CLOSED after we were in: supabase-js retries on its own.
          setStatus('lost');
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          settled = true;
          listen(false);
          void client.removeChannel(channel);
          reject(err ?? new Error(`Bağlantı kurulamadı (${status})`));
        }
      });
    });
  }
}
