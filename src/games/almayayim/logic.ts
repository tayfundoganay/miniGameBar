import { rankByScore } from '../../core/ranking';
import { createRng, secretSeed, shuffle, type Rng } from '../../core/rng';
import type { GameResult, PlayerId } from '../../core/types';
import { sleep, wake } from '../parti/asleep';

/**
 * Yok, Almayayım: a plate goes round the table. Refusing costs an excuse,
 * which stays on the plate; whoever takes the plate also gets the excuses
 * lying on it. Plates cost their calories, but of a row of neighbouring
 * plates (12-13-14) only the smallest counts. Some plates never leave the
 * kitchen, so nobody knows whether the missing one will come.
 */

export const MIN_PLAYERS = 3;
export const MAX_PLAYERS = 7;
export const LOW = 3;
export const HIGH = 35;
export const TURN_MS = 15_000;
/** Turn of somebody who let the last one run out. */
export const NAP_TURN_MS = 5_000;
export const SUMMARY_MS = 10_000;
/** Everyone starts a meal with this much room. */
export const ROOM = 100;
/** Per level: meals and plates that stay in the kitchen. */
export const LEVELS = [
  { meals: 1, hidden: 6, extra: 2 },
  { meals: 2, hidden: 9, extra: 0 },
  { meals: 2, hidden: 11, extra: -2 },
];
export const excusesFor = (players: number, level: number) => (players <= 5 ? 11 : players === 6 ? 9 : 7) + LEVELS[level].extra;

export const EXCUSES = [
  'Yeni yedim teyzecim.',
  'Diyetteyim, pazartesi başladım.',
  'Vallahi doydum!',
  'Doktor yasakladı.',
  'Elim değmişken su alayım ben.',
  'Çok güzel görünüyor ama…',
  'Önce büyükler alsın.',
  'Gelirken bir şeyler atıştırdık.',
  'Paket yapsanız olur mu?',
  'Ben bir çay daha alayım.',
  'Tarifini alayım, kendisini değil.',
  'Göz hakkımı aldım, yeter.',
  'Dişim ağrıyor da.',
  'Son lokmada düğmem koptu.',
  'Arkadaş çok istiyor, ona verin.',
  'Bir dahaki sefere inşallah.',
];

export interface AlmaState {
  level: number;
  players: PlayerId[];
  gone: PlayerId[];
  /** Players who let the clock run out; nobody waits long for them. */
  asleep: PlayerId[];
  meal: number;
  meals: number;
  phase: 'turn' | 'summary' | 'over';
  phaseEnd: number;
  /** Null in the public copy. The next plate is the last one. */
  deck: number[] | null;
  /** Plates still to come after the one on the table (public). */
  left: number;
  plate: number;
  /** Excuses lying on the plate. */
  pot: number;
  turn: PlayerId;
  excuses: Record<PlayerId, number>;
  taken: Record<PlayerId, number[]>;
  /** Points of the finished meals. */
  total: Record<PlayerId, number>;
  /** Points of the meal that just ended. */
  gained: Record<PlayerId, number>;
  last: { p: PlayerId; t: 'pass' | 'take'; plate: number; pot: number; line: number } | null;
  /** Counts moves; actions name it so a late tap cannot hit the next turn. */
  move: number;
  ready: PlayerId[];
}

export type AlmaAction = { t: 'pass' | 'take'; m: number } | { t: 'ready' };

export const active = (s: AlmaState) => s.players.filter((p) => !s.gone.includes(p));

/** Splits plates into rows of neighbours, e.g. [3,4,9] into [[3,4],[9]]. */
export function rows(plates: number[]): number[][] {
  const out: number[][] = [];
  for (const c of plates.slice().sort((a, b) => a - b)) {
    const r = out[out.length - 1];
    if (r && r[r.length - 1] === c - 1) r.push(c);
    else out.push([c]);
  }
  return out;
}
export const calories = (plates: number[]) => rows(plates).reduce((n, r) => n + r[0], 0);
/** Points of a player in this meal so far. */
export const pointsOf = (s: AlmaState, p: PlayerId) => Math.max(0, ROOM - calories(s.taken[p] ?? []) + (s.excuses[p] ?? 0));

function serve(s: AlmaState, now: number): AlmaState {
  const live = active(s);
  const all = shuffle(createRng(secretSeed()), Array.from({ length: HIGH - LOW + 1 }, (_, i) => LOW + i));
  const deck = all.slice(LEVELS[s.level].hidden);
  const plate = deck.pop()!;
  const n = excusesFor(live.length, s.level);
  return {
    ...s,
    phase: 'turn',
    phaseEnd: now ? now + TURN_MS : 0,
    deck,
    left: deck.length,
    plate,
    pot: 0,
    turn: live[(s.meal - 1) % live.length],
    excuses: Object.fromEntries(s.players.map((p) => [p, live.includes(p) ? n : 0])),
    taken: Object.fromEntries(s.players.map((p) => [p, []])),
    last: null,
    move: s.move + 1,
    ready: [],
  };
}

export function init(players: PlayerId[], rng: Rng, level = 1, now = 0): AlmaState {
  const lvl = LEVELS[level] ? level : 1;
  return serve(
    {
      level: lvl,
      players: shuffle(rng, players),
      gone: [],
      asleep: [],
      meal: 1,
      meals: LEVELS[lvl].meals,
      phase: 'turn',
      phaseEnd: 0,
      deck: [],
      left: 0,
      plate: 0,
      pot: 0,
      turn: players[0],
      excuses: {},
      taken: {},
      total: Object.fromEntries(players.map((p) => [p, 0])),
      gained: {},
      last: null,
      move: 0,
      ready: [],
    },
    now,
  );
}

const turnEnd = (s: AlmaState, p: PlayerId, now: number) => now + (s.asleep.includes(p) ? NAP_TURN_MS : TURN_MS);

function after(s: AlmaState, p: PlayerId): PlayerId {
  const i = s.players.indexOf(p);
  for (let k = 1; k <= s.players.length; k++) {
    const q = s.players[(i + k) % s.players.length];
    if (!s.gone.includes(q)) return q;
  }
  return p;
}

function pass(s: AlmaState, now: number): AlmaState {
  const p = s.turn;
  return {
    ...s,
    excuses: { ...s.excuses, [p]: s.excuses[p] - 1 },
    pot: s.pot + 1,
    turn: after(s, p),
    last: { p, t: 'pass', plate: s.plate, pot: s.pot + 1, line: (s.move * 7 + s.plate) % EXCUSES.length },
    move: s.move + 1,
    phaseEnd: turnEnd(s, after(s, p), now),
  };
}

/** The next plate, offered to the player whose turn it is; the meal ends when the kitchen is empty. */
function bring(s: AlmaState, now: number): AlmaState {
  const deck = s.deck!.slice();
  const plate = deck.pop();
  if (plate === undefined) {
    const gained = Object.fromEntries(s.players.map((p) => [p, s.gone.includes(p) ? 0 : pointsOf(s, p)]));
    const total = Object.fromEntries(s.players.map((p) => [p, s.total[p] + gained[p]]));
    return { ...s, gained, total, plate: 0, pot: 0, phase: 'summary', phaseEnd: now + SUMMARY_MS, ready: [] };
  }
  return { ...s, deck, left: deck.length, plate, pot: 0, phaseEnd: turnEnd(s, s.turn, now) };
}

function take(s: AlmaState, now: number): AlmaState {
  const p = s.turn;
  const t: AlmaState = {
    ...s,
    taken: { ...s.taken, [p]: [...s.taken[p], s.plate].sort((a, b) => a - b) },
    excuses: { ...s.excuses, [p]: s.excuses[p] + s.pot },
    last: { p, t: 'take', plate: s.plate, pot: s.pot, line: 0 },
    move: s.move + 1,
  };
  return bring(t, now);
}

function next(s: AlmaState, now: number): AlmaState {
  if (s.meal >= s.meals) return { ...s, phase: 'over', phaseEnd: 0 };
  return serve({ ...s, meal: s.meal + 1 }, now);
}

export function act(was: AlmaState, by: PlayerId, a: AlmaAction, now = 0): AlmaState | null {
  if (!a || !active(was).includes(by)) return null;
  const s = { ...was, asleep: wake(was.asleep, by) };
  if (a.t === 'ready') {
    if (s.phase !== 'summary' || s.ready.includes(by)) return null;
    const t = { ...s, ready: [...s.ready, by] };
    return active(t).every((p) => t.ready.includes(p)) ? next(t, now) : t;
  }
  if (s.phase !== 'turn' || !s.deck || s.turn !== by || a.m !== s.move) return null;
  if (a.t === 'pass') return s.excuses[by] > 0 ? pass(s, now) : null;
  if (a.t === 'take') return take(s, now);
  return null;
}

export function tick(s: AlmaState, now: number): AlmaState {
  if (s.phase === 'over') return s;
  if (!s.phaseEnd) return { ...s, phaseEnd: now + TURN_MS };
  if (now < s.phaseEnd) return s;
  if (s.phase === 'summary') return next(s, now);
  // Out of time: refuse, unless the excuses on the plate already make up for half of it.
  const t = { ...s, asleep: sleep(s.asleep, [s.turn]) };
  return s.excuses[s.turn] > 0 && s.pot * 2 < s.plate ? pass(t, now) : take(t, now);
}

export function drop(s: AlmaState, id: PlayerId, now: number): AlmaState {
  if (s.gone.includes(id) || !s.players.includes(id)) return s;
  let t: AlmaState = { ...s, gone: [...s.gone, id], ready: s.ready.filter((p) => p !== id) };
  if (t.phase === 'over') return t;
  if (active(t).length < 2) {
    if (t.phase === 'turn') t = { ...t, total: Object.fromEntries(t.players.map((p) => [p, t.total[p] + pointsOf(t, p)])) };
    return { ...t, phase: 'over', phaseEnd: 0 };
  }
  if (t.phase === 'turn' && t.turn === id) return { ...t, turn: after(t, id), move: t.move + 1, phaseEnd: turnEnd(t, after(t, id), now) };
  if (t.phase === 'summary' && active(t).every((p) => t.ready.includes(p))) return next(t, now);
  return t;
}

export function result(s: AlmaState): GameResult | null {
  if (s.phase !== 'over') return null;
  return rankByScore(active(s), s.total, s.gone, 'Afiyet olsun! En hafif kalkan kazandı.');
}

export const publicView = (s: AlmaState): AlmaState => ({ ...s, deck: null });

/** The kitchen stayed with the old host: fill it again from the plates nobody has seen. */
export function restore(pub: AlmaState): AlmaState {
  if (pub.deck) return pub;
  const seen = new Set([pub.plate, ...Object.values(pub.taken).flat()]);
  const rest = Array.from({ length: HIGH - LOW + 1 }, (_, i) => LOW + i).filter((c) => !seen.has(c));
  return { ...pub, deck: shuffle(createRng(secretSeed()), rest).slice(0, pub.left) };
}
