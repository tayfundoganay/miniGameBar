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

/** A seat whose page has not checked in for this long belonged to a closed tab. */
const SEAT_STALE_MS = 6_000;
/** Seats older than this are not taken back (the room has moved on). */
const SEAT_MAX_AGE_MS = 3 * 60 * 60 * 1000;

interface Seat {
  id: string;
  /** Last time the page holding this seat was alive. */
  alive: number;
}

function readSeat(code: string): Seat | null {
  try {
    const s = JSON.parse(localStorage.getItem(`mgb.seat.${code}`) ?? 'null') as Seat | null;
    return s && typeof s.id === 'string' && typeof s.alive === 'number' ? s : null;
  } catch {
    return null;
  }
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
    const age = seat ? Date.now() - seat.alive : Infinity;
    // A seat still checking in belongs to another open tab: do not share it.
    if (seat && age > SEAT_STALE_MS && age < SEAT_MAX_AGE_MS) id = seat.id;
  }
  if (!id) id = Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
  sessionStorage.setItem('mgb.id', id);
  return id;
}

/** Keeps this tab's seat in the room marked as alive (see `playerId`). Returns a stop function. */
export function holdSeat(code: string, id: string): () => void {
  const beat = () => {
    try {
      localStorage.setItem(`mgb.seat.${code}`, JSON.stringify({ id, alive: Date.now() } satisfies Seat));
    } catch {
      /* storage full or blocked: seat recovery just does not happen */
    }
  };
  beat();
  const t = setInterval(beat, 2_000);
  return () => clearInterval(t);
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
