/** Who is in a room channel right now (presence). */
export interface PeerMeta {
  id: string;
  name: string;
  joinedAt: number;
  /** The page is in the background (phone locked, other app or tab). */
  away?: boolean;
  /** Public key for private messages (see `core/seal.ts`). */
  key?: string;
  /** Account level of a signed-in player (shown next to the name). */
  lvl?: number;
}

/** Copies only the known presence fields (presence data comes from other peers). */
export function cleanMeta(m: Partial<PeerMeta> | undefined): PeerMeta | null {
  if (!m || typeof m.id !== 'string' || !m.id) return null;
  const out: PeerMeta = { id: m.id, name: String(m.name ?? ''), joinedAt: Number(m.joinedAt) || 0 };
  if (m.away) out.away = true;
  if (typeof m.key === 'string' && m.key.length < 200) out.key = m.key;
  if (Number.isInteger(m.lvl) && m.lvl! > 0 && m.lvl! < 1000) out.lvl = m.lvl;
  return out;
}

/** 'ok' while connected; 'lost' while the connection is down and being retried. */
export type LinkStatus = 'ok' | 'lost';

export interface Envelope {
  from: string;
  type: string;
  data: unknown;
}

/** A live connection to one room. Messages are broadcast to every other peer. */
export interface RoomLink {
  readonly selfId: string;
  send(type: string, data: unknown): void;
  onMessage(cb: (msg: Envelope) => void): () => void;
  /** Called with the full peer list (including self) whenever it changes. */
  onPeers(cb: (peers: PeerMeta[]) => void): () => void;
  /** Changes what others see about us in presence (e.g. `away`). */
  updateMeta?(patch: Partial<PeerMeta>): void;
  /** Connection drops and recoveries. */
  onStatus?(cb: (s: LinkStatus) => void): () => void;
  close(): Promise<void>;
}

export interface Transport {
  /** Human readable label, shown in the UI ("Çevrim içi" / "Yerel"). */
  readonly label: string;
  connect(room: string, me: PeerMeta): Promise<RoomLink>;
  /** Optional: start loading what connect() needs before the player asks to join. */
  warmUp?(): void;
}

/** Shared helper for transports: listener sets with unsubscribe. */
export class Emitter<T> {
  private listeners = new Set<(v: T) => void>();
  on(cb: (v: T) => void): () => void {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }
  emit(v: T): void {
    for (const cb of [...this.listeners]) cb(v);
  }
  clear(): void {
    this.listeners.clear();
  }
}

export function sortPeers(peers: PeerMeta[]): PeerMeta[] {
  return peers.slice().sort((a, b) => a.joinedAt - b.joinedAt || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}
