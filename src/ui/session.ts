import type { RoomCopy } from '../core/room';

const ALPHABET = 'ABCDEFGHJKLMNPRSTUVYZ'; // no look-alikes (I/O/Q/W/X)

export function newRoomCode(): string {
  let code = '';
  for (let i = 0; i < 4; i++) code += ALPHABET[Math.floor(Math.random() * ALPHABET.length)];
  return code;
}

export function normalizeCode(input: string): string {
  return input
    .toLocaleUpperCase('tr-TR')
    .replace(/İ/g, 'I')
    .replace(/[^A-Z]/g, '')
    .slice(0, 4);
}

/** The code in what was typed or pasted: a bare code or a whole invite link. */
export function codeFromText(text: string): string {
  const link = /#\/?([a-z]{4})\b/i.exec(text);
  return normalizeCode(link ? link[1] : text);
}

/** A seat whose page has not checked in for this long belonged to a closed tab. */
const SEAT_STALE_MS = 6_000;
/** Seats older than this are not taken back (the room has moved on). */
const SEAT_MAX_AGE_MS = 3 * 60 * 60 * 1000;

interface Seat {
  id: string;
  /** Last time the page holding this seat was alive. */
  alive: number;
  /** Name the player had there. */
  name?: string;
  /** The page holding it closed, so the seat can be taken back right away. */
  closed?: boolean;
  /** The player left the room on purpose: do not bring them back by themselves. */
  left?: boolean;
}

const seatKey = (code: string) => `mgb.seat.${code}`;
const TAB_ROOM = 'mgb.in';
const LAST_ROOM = 'mgb.last';
/** The home page offers the last room for this long. */
const LAST_ROOM_MS = 30 * 60 * 1000;

function readSeat(code: string): Seat | null {
  try {
    const s = JSON.parse(localStorage.getItem(seatKey(code)) ?? 'null') as Seat | null;
    return s && typeof s.id === 'string' && typeof s.alive === 'number' ? s : null;
  } catch {
    return null;
  }
}

/** Not held by another open tab, and not too old. */
function seatFree(seat: Seat): boolean {
  const age = Date.now() - seat.alive;
  return (!!seat.closed || age > SEAT_STALE_MS) && age < SEAT_MAX_AGE_MS;
}

/**
 * Per-tab player id: reloading keeps your seat, a second tab is a second
 * player. If the phone closed the tab (or the player opened the invite link
 * again), the seat this device last held in this room is taken back, so the
 * player keeps their name, color and points instead of joining as someone new.
 */
export function playerId(code?: string): string {
  let id = sessionStorage.getItem('mgb.id');
  if (!id && code) {
    const seat = readSeat(code);
    // A seat still checking in belongs to another open tab: do not share it.
    if (seat && seatFree(seat)) id = seat.id;
  }
  if (!id) id = Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
  sessionStorage.setItem('mgb.id', id);
  return id;
}

function write(store: () => Storage, key: string, value: unknown): void {
  try {
    store().setItem(key, JSON.stringify(value));
  } catch {
    /* storage full or blocked: coming back by itself just does not happen */
  }
}

function read<T>(store: () => Storage, key: string): T | null {
  try {
    return JSON.parse(store().getItem(key) ?? 'null') as T | null;
  } catch {
    return null;
  }
}

const local = () => localStorage;
const tab = () => sessionStorage;

/** Keeps this tab's seat in the room marked as alive (see `playerId`). Returns a stop function. */
export function holdSeat(code: string, id: string, name: string): () => void {
  const beat = () => write(local, seatKey(code), { id, alive: Date.now(), name } satisfies Seat);
  beat();
  write(tab, TAB_ROOM, { code, name });
  write(local, LAST_ROOM, code);
  const t = setInterval(beat, 2_000);
  return () => clearInterval(t);
}

/** The page closes (`left` false) or the player leaves the room (`left` true). */
export function releaseSeat(code: string, id: string, name: string, left: boolean): void {
  write(local, seatKey(code), { id, alive: Date.now(), name, closed: true, ...(left ? { left } : {}) } satisfies Seat);
  if (!left) return;
  sessionStorage.removeItem(TAB_ROOM);
  if (read<string>(local, LAST_ROOM) === code) localStorage.removeItem(LAST_ROOM);
  dropCopy(code, id);
}

export interface Return {
  code: string;
  name: string;
}

/**
 * The room this page should go back to by itself: it was reloaded, or the
 * player opened the room's link again on the device they were playing on.
 */
export function roomToReturnTo(): Return | null {
  const code = codeFromHash();
  if (code.length !== 4) return null;
  const seat = readSeat(code);
  const id = sessionStorage.getItem('mgb.id');
  if (id) {
    const was = read<Return>(tab, TAB_ROOM);
    // A copied tab has our id while the first one still uses it.
    const copied = seat?.id === id && !seatFree(seat);
    return was?.code === code && was.name && !copied ? { code, name: was.name } : null;
  }
  return seat && seat.name && !seat.left && seatFree(seat) ? { code, name: seat.name } : null;
}

/** The room this device dropped out of a moment ago, for the home page. */
export function lastRoom(): Return | null {
  const code = read<string>(local, LAST_ROOM);
  const seat = code ? readSeat(code) : null;
  if (!code || !seat?.name || seat.left || !seatFree(seat) || Date.now() - seat.alive > LAST_ROOM_MS) return null;
  return { code, name: seat.name };
}

// ---- What this device knows about a room and its running race, to go on after coming back ----

const copyKey = (code: string, id: string) => `mgb.copy.${code}.${id}`;
/** Older room copies are not reopened: everyone has moved on. */
const COPY_MAX_AGE_MS = 30 * 60 * 1000;

export function saveCopy(code: string, id: string, copy: RoomCopy): void {
  write(local, copyKey(code, id), { at: Date.now(), copy });
}

export function loadCopy(code: string, id: string): RoomCopy | undefined {
  const c = read<{ at: number; copy: RoomCopy }>(local, copyKey(code, id));
  return c && Date.now() - c.at < COPY_MAX_AGE_MS && c.copy?.state?.code === code ? c.copy : undefined;
}

function dropCopy(code: string, id: string): void {
  localStorage.removeItem(copyKey(code, id));
  localStorage.removeItem(playKey(id));
}

/** This player's own progress in the running race. */
export interface SavedPlay {
  at: number;
  /** Room and round it belongs to. */
  key: string;
  /** When the round's countdown started here (this device's clock). */
  start: number;
  score: number;
  ended: boolean;
  /** What the view keeps (`src/games/kept.ts`), encoded. */
  data: string;
}

const playKey = (id: string) => `mgb.play.${id}`;

export function savePlay(id: string, play: SavedPlay): void {
  write(local, playKey(id), play);
}

export function loadPlay(id: string, key: string): SavedPlay | null {
  const p = read<SavedPlay>(local, playKey(id));
  return p?.key === key ? p : null;
}

/** Removes saved rooms and races nobody will come back to. */
export function pruneSaved(): void {
  try {
    for (const key of Object.keys(localStorage)) {
      if (!key.startsWith('mgb.copy.') && !key.startsWith('mgb.play.')) continue;
      const at = read<{ at: number }>(local, key)?.at ?? 0;
      if (Date.now() - at > COPY_MAX_AGE_MS) localStorage.removeItem(key);
    }
  } catch {
    /* storage blocked: nothing saved either */
  }
}

export function savedName(): string {
  return localStorage.getItem('mgb.name') ?? '';
}

export function saveName(name: string): void {
  localStorage.setItem('mgb.name', name);
}

export function cleanName(input: string): string {
  return input.replace(/\s+/g, ' ').trim().slice(0, 16);
}

export function codeFromHash(): string {
  return normalizeCode(location.hash.replace(/^#\/?/, ''));
}

export function inviteLink(code: string): string {
  return `${location.origin}${location.pathname}#/${code}`;
}
