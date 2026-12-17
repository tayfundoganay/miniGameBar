import { cleanText } from './text';
import type { RoomState } from './roomState';
import type { GameDefinition } from './types';

/**
 * Room chat. Lines travel peer to peer over the room channel (no host and no
 * database involved) and only live in memory, so they disappear when everyone
 * leaves. Limits keep a room well under the realtime message quota.
 */

/** Longest chat line (characters). */
export const CHAT_MAX_LEN = 200;
/** Lines kept on each device. */
export const CHAT_KEEP = 100;
/** Lines the host passes to a newcomer. */
export const CHAT_HISTORY = 30;
/** Sending: at most this many lines per window, and a short gap between lines. */
export const CHAT_BURST = 5;
export const CHAT_WINDOW_MS = 10_000;
export const CHAT_GAP_MS = 600;
/** Receiving: lines beyond this per sender per window are dropped (spam guard). */
export const CHAT_RECV_BURST = 8;

export interface ChatMessage {
  /** Unique: sender id + their own counter. */
  id: string;
  from: string;
  /** Sender's name when sent; the current name in the room wins when shown. */
  name: string;
  text: string;
  /** Sender's clock (ms epoch). */
  at: number;
}

/** What goes over the wire. */
export interface ChatWire {
  n: number;
  name: string;
  text: string;
  at: number;
}

/** Sliding-window rate limiter: `burst` events per `windowMs`, `gapMs` apart. */
export class RateLimiter {
  private times: number[] = [];
  constructor(
    private burst: number,
    private windowMs: number,
    private gapMs = 0,
  ) {}

  /** Records an event at `now` when allowed; returns ms to wait otherwise. */
  take(now: number): number {
    this.times = this.times.filter((t) => now - t < this.windowMs);
    const last = this.times[this.times.length - 1];
    if (last !== undefined && now - last < this.gapMs) return this.gapMs - (now - last);
    if (this.times.length >= this.burst) return this.windowMs - (now - this.times[0]);
    this.times.push(now);
    return 0;
  }
}

/** Validates a line received from `from`; null when it is malformed. */
export function parseChat(from: string, data: unknown): ChatMessage | null {
  if (!data || typeof data !== 'object') return null;
  const d = data as Partial<ChatWire>;
  const text = cleanText(d.text, CHAT_MAX_LEN);
  if (!text || typeof d.n !== 'number' || !Number.isFinite(d.n)) return null;
  const at = typeof d.at === 'number' && Number.isFinite(d.at) ? d.at : 0;
  return { id: `${from}:${d.n}`, from, name: cleanText(d.name, 24) || '?', text, at };
}

/** Adds lines (deduplicated by id, ordered by time) and keeps the latest `CHAT_KEEP`. */
export function mergeChat(list: ChatMessage[], add: ChatMessage[]): ChatMessage[] {
  const seen = new Set(list.map((m) => m.id));
  const fresh = add.filter((m) => !seen.has(m.id) && (seen.add(m.id), true));
  if (!fresh.length) return list;
  const out = [...list, ...fresh];
  // Most lines arrive in order; only sort when one does not.
  if (fresh.some((m, i) => m.at < (i === 0 ? list[list.length - 1]?.at ?? -Infinity : fresh[i - 1].at))) {
    out.sort((a, b) => a.at - b.at);
  }
  return out.slice(-CHAT_KEEP);
}

/**
 * Some games have their own chat as part of play (e.g. guessing the drawn word).
 * While such a round runs, the room chat is paused so answers do not leak there.
 */
export function chatPaused(state: RoomState | null, game: GameDefinition | undefined): boolean {
  return !!state && state.phase === 'playing' && !!game && !!game.ownChat;
}
