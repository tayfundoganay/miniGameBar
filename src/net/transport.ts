/** Who is in a room channel right now (presence). */
export interface PeerMeta {
  id: string;
  name: string;
  joinedAt: number;
}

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
