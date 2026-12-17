import type { Rng } from '../../core/rng';
import { sha256 } from '../../core/sha256';
import type { GameResult, PlayerId } from '../../core/types';

/**
 * Battleship-style game where each fleet never leaves its owner's device.
 * At the start every player publishes only a SHA-256 commitment of
 * (fleet + secret salt). Shots are answered by the defender's own client.
 * When a fleet is sunk both players reveal; the host checks every answer
 * against the commitment, and a player caught lying loses.
 */
export const N = 8;
export const SHIPS = [4, 3, 3, 2, 2];
export const SHIP_CELLS = SHIPS.reduce((a, b) => a + b, 0);

/** A fleet: one array of cell indexes (row * N + col) per ship, in SHIPS order. */
export type Fleet = number[][];

export type Mark = 'hit' | 'miss';

export interface SeaState {
  /** Random id of this match, used to keep each player's fleet in session storage. */
  id: string;
  seats: PlayerId[];
  phase: 'setup' | 'battle' | 'reveal' | 'over';
  commits: (string | null)[];
  /** marks[target seat][cell]: what the shooter learned about that cell. */
  marks: Record<number, Mark>[];
  /** Ships announced as sunk on each seat's board (cells of each). */
  sunk: number[][][];
  turn: number;
  /** A shot waiting for the defender's answer. */
  pending: { by: number; cell: number } | null;
  /** Number of shots fired, used by clients to answer each shot once. */
  shotNo: number;
  reveals: (Fleet | null)[];
  /** Seats whose reveal did not match their answers or commitment. */
  cheaters: number[];
  /** Seat whose fleet was sunk first (-1 while playing). */
  sunkSeat: number;
  last: { target: number; cell: number } | null;
}

export type SeaAction =
  | { t: 'commit'; hash: string }
  | { t: 'shoot'; cell: number }
  | { t: 'answer'; shotNo: number; hit: boolean; sunk: number[] | null }
  | { t: 'reveal'; fleet: Fleet; salt: string };

export function init(seats: PlayerId[], rng: Rng): SeaState {
  const two = seats.slice(0, 2);
  return {
    id: Math.floor(rng() * 2 ** 32).toString(36),
    seats: two,
    phase: 'setup',
    commits: [null, null],
    marks: [{}, {}],
    sunk: [[], []],
    turn: 0,
    pending: null,
    shotNo: 0,
    reveals: [null, null],
    cheaters: [],
    sunkSeat: -1,
    last: null,
  };
}

// ---------- Fleets (client side) ----------

export function commitment(fleet: Fleet, salt: string): string {
  return sha256(`${JSON.stringify(fleet)}|${salt}`);
}

/** True when the fleet has the right ship sizes, straight, in bounds and not touching each other. */
export function validFleet(fleet: unknown): fleet is Fleet {
  if (!Array.isArray(fleet) || fleet.length !== SHIPS.length) return false;
  const used = new Set<number>();
  for (let i = 0; i < SHIPS.length; i++) {
    const ship = fleet[i];
    if (!Array.isArray(ship) || ship.length !== SHIPS[i]) return false;
    if (!ship.every((c) => Number.isInteger(c) && c >= 0 && c < N * N)) return false;
    const sorted = ship.slice().sort((a, b) => a - b);
    const rows = sorted.map((c) => Math.floor(c / N));
    const cols = sorted.map((c) => c % N);
    const horizontal = rows.every((r) => r === rows[0]) && cols.every((c, k) => c === cols[0] + k);
    const vertical = cols.every((c) => c === cols[0]) && rows.every((r, k) => r === rows[0] + k);
    if (!horizontal && !vertical) return false;
    for (const c of ship) {
      if (used.has(c)) return false;
    }
    for (const c of ship) used.add(c);
  }
  // Ships may not touch, not even diagonally.
  for (let i = 0; i < fleet.length; i++) {
    for (const c of fleet[i]) {
      for (let j = 0; j < fleet.length; j++) {
        if (i === j) continue;
        for (const d of fleet[j]) {
          if (Math.abs(Math.floor(c / N) - Math.floor(d / N)) <= 1 && Math.abs((c % N) - (d % N)) <= 1) return false;
        }
      }
    }
  }
  return true;
}

export function randomFleet(rng: Rng): Fleet {
  for (;;) {
    const fleet: Fleet = [];
    let ok = true;
    for (const len of SHIPS) {
      let placed = false;
      for (let attempt = 0; attempt < 200 && !placed; attempt++) {
        const horizontal = rng() < 0.5;
        const r = Math.floor(rng() * (horizontal ? N : N - len + 1));
        const c = Math.floor(rng() * (horizontal ? N - len + 1 : N));
        const ship = Array.from({ length: len }, (_, k) => (horizontal ? r * N + c + k : (r + k) * N + c));
        if (partialOk(fleet, ship)) {
          fleet.push(ship);
          placed = true;
        }
      }
      if (!placed) {
        ok = false;
        break;
      }
    }
    if (ok && validFleet(fleet)) return fleet;
  }
}

function partialOk(fleet: Fleet, ship: number[]): boolean {
  for (const other of fleet)
    for (const c of ship)
      for (const d of other)
        if (Math.abs(Math.floor(c / N) - Math.floor(d / N)) <= 1 && Math.abs((c % N) - (d % N)) <= 1) return false;
  return true;
}

/** How the defender answers a shot: hit or miss, plus the ship's cells when it just sank. */
export function answerFor(fleet: Fleet, marks: Record<number, Mark>, cell: number): { hit: boolean; sunk: number[] | null } {
  const ship = fleet.find((s) => s.includes(cell));
  if (!ship) return { hit: false, sunk: null };
  const sunk = ship.every((c) => c === cell || marks[c] === 'hit');
  return { hit: true, sunk: sunk ? ship.slice().sort((a, b) => a - b) : null };
}

// ---------- Host logic ----------

function verify(state: SeaState, seat: number, fleet: Fleet, salt: string): boolean {
  if (!validFleet(fleet) || commitment(fleet, salt) !== state.commits[seat]) return false;
  const ships = new Set(fleet.flat());
  for (const [cell, mark] of Object.entries(state.marks[seat])) {
    if ((mark === 'hit') !== ships.has(Number(cell))) return false;
  }
  // Every ship that is fully hit must have been announced, and announcements must be real ships.
  const announced = state.sunk[seat].map((s) => s.join(','));
  for (const ship of fleet) {
    const key = ship.slice().sort((a, b) => a - b).join(',');
    const allHit = ship.every((c) => state.marks[seat][c] === 'hit');
    if (allHit !== announced.includes(key)) return false;
  }
  return announced.length === new Set(announced).size;
}

export function act(state: SeaState, playerId: PlayerId, a: SeaAction): SeaState | null {
  const seat = state.seats.indexOf(playerId);
  if (seat < 0 || !a || typeof a !== 'object') return null;
  switch (a.t) {
    case 'commit': {
      if (state.phase !== 'setup' || state.commits[seat] || typeof a.hash !== 'string' || !/^[0-9a-f]{64}$/.test(a.hash)) return null;
      const commits = state.commits.slice();
      commits[seat] = a.hash;
      return { ...state, commits, phase: commits.every(Boolean) ? 'battle' : 'setup' };
    }
    case 'shoot': {
      if (state.phase !== 'battle' || state.pending || seat !== state.turn) return null;
      const target = 1 - seat;
      if (!Number.isInteger(a.cell) || a.cell < 0 || a.cell >= N * N || state.marks[target][a.cell]) return null;
      return { ...state, pending: { by: seat, cell: a.cell }, shotNo: state.shotNo + 1 };
    }
    case 'answer': {
      const p = state.pending;
      if (state.phase !== 'battle' || !p || seat !== 1 - p.by || a.shotNo !== state.shotNo) return null;
      const target = seat;
      const marks = state.marks.slice();
      marks[target] = { ...marks[target], [p.cell]: a.hit ? 'hit' : 'miss' };
      const sunk = state.sunk.slice();
      if (a.hit && Array.isArray(a.sunk) && a.sunk.length && a.sunk.includes(p.cell)) {
        const cells = a.sunk.filter((c) => Number.isInteger(c)).sort((x, y) => x - y);
        sunk[target] = [...sunk[target], cells];
      }
      const hits = Object.values(marks[target]).filter((m) => m === 'hit').length;
      const allSunk = sunk[target].length === SHIPS.length || hits === SHIP_CELLS;
      return {
        ...state,
        marks,
        sunk,
        pending: null,
        last: { target, cell: p.cell },
        // A hit earns another shot.
        turn: a.hit ? p.by : target,
        phase: allSunk ? 'reveal' : 'battle',
        sunkSeat: allSunk ? target : -1,
      };
    }
    case 'reveal': {
      if (state.phase !== 'reveal' || state.reveals[seat]) return null;
      const reveals = state.reveals.slice();
      const cheaters = state.cheaters.slice();
      const ok = typeof a.salt === 'string' && verify(state, seat, a.fleet, a.salt);
      reveals[seat] = validFleet(a.fleet) ? a.fleet : [];
      if (!ok) cheaters.push(seat);
      return { ...state, reveals, cheaters, phase: reveals.every(Boolean) ? 'over' : 'reveal' };
    }
  }
  return null;
}

export function result(state: SeaState): GameResult | null {
  if (state.phase !== 'over') return null;
  const [a, b] = state.seats;
  if (state.cheaters.length === 2) return { ranking: [[a, b]], summary: 'İki taraf da tutarsız cevap verdi.' };
  if (state.cheaters.length === 1) {
    const c = state.cheaters[0];
    return { ranking: [[state.seats[1 - c]], [state.seats[c]]], summary: 'Bir oyuncunun cevapları gemileriyle uyuşmadı!' };
  }
  const loser = state.sunkSeat;
  // Score: enemy ship cells hit, so a near-sinking loss still counts.
  const hits = (target: number) => Object.values(state.marks[target] ?? {}).filter((m) => m === 'hit').length;
  const scores = { [a]: hits(1), [b]: hits(0) };
  return {
    ranking: [[state.seats[1 - loser]], [state.seats[loser]]],
    scores,
    summary: `Bütün filo battı (isabet ${scores[state.seats[1 - loser]]} - ${scores[state.seats[loser]]}). Cevaplar doğrulandı ✓`,
  };
}
