import { createRng, secretSeed, type Rng } from '../../core/rng';
import type { GameResult, PlayerId } from '../../core/types';

/**
 * Yalancı Zar: a bluffing dice game for 3-6 players.
 *
 * Everyone rolls their dice under a cup and only sees their own. In turn each
 * player raises the bid ("at least 4 dice on the table show five") or calls
 * the last bid a lie. On a call all dice are shown: if the bid holds, the
 * caller loses a die, otherwise the bidder does. Whoever loses all dice is out;
 * the last player with dice wins.
 *
 * Levels: Çaylak 2 dice each, ones are plain; Usta 3 dice, ones are jokers
 * (count as any face); Efsane 4 dice, jokers and the "Tam!" call (exactly that
 * many: right wins a die back, wrong loses one).
 *
 * Dice are host-only: the public copy only has dice counts, each player gets
 * their own dice through `privateView`, and the rolling seed is secret.
 */

export const TURN_MS = 35_000;
export const REVEAL_MS = 8_000;
export const DICE = [2, 3, 4] as const;

export type Phase = 'bid' | 'reveal' | 'over';

export interface Bid {
  by: PlayerId;
  /** How many dice. */
  q: number;
  /** Face 1-6. */
  f: number;
}

export interface Reveal {
  call: 'yalan' | 'tam';
  caller: PlayerId;
  bid: Bid;
  /** All dice of the round, shown to everyone. */
  dice: Record<PlayerId, number[]>;
  /** Dice that matched the bid face (jokers included). */
  count: number;
  /** Of `count`: dice that show the bid face itself. */
  faces: number;
  /** Of `count`: ones that counted as jokers (0 without jokers or on a bid of ones). */
  wild: number;
  /** Who lost a die (null when a "Tam!" call won one back). */
  loser: PlayerId | null;
  /** Who won a die back with a correct "Tam!". */
  gainer: PlayerId | null;
  /** Player knocked out by this call. */
  out: PlayerId | null;
}

export type YalanciZarAction = { t: 'bid'; q: number; f: number } | { t: 'yalan' } | { t: 'tam' } | { t: 'next' };

export interface YalanciZarState {
  level: number;
  order: PlayerId[];
  gone: PlayerId[];
  /** Players who lost all dice, in order of elimination. */
  out: PlayerId[];
  /** Starting dice per player. */
  start: number;
  jokers: boolean;
  exact: boolean;
  /** 0-based round (one roll of the dice). */
  round: number;
  phase: Phase;
  /** Dice left per player (public). */
  counts: Record<PlayerId, number>;
  /** Host only; empty in the public copy. */
  dice: Record<PlayerId, number[]>;
  starter: PlayerId;
  turn: PlayerId | null;
  turnEnd: number;
  bid: Bid | null;
  /** Bids of this round, oldest first. */
  bids: Bid[];
  reveal: Reveal | null;
  phaseEnd: number;
  ready: PlayerId[];
  seed: number;
  epoch: number;
  note: string | null;
}

export const inGame = (s: YalanciZarState) => s.order.filter((p) => !s.gone.includes(p) && (s.counts[p] ?? 0) > 0);
export const totalDice = (s: YalanciZarState) => inGame(s).reduce((n, p) => n + s.counts[p], 0);

function rollRng(s: YalanciZarState): Rng {
  return createRng((s.seed ^ Math.imul(s.round + 1, 0x9e3779b1) ^ Math.imul(s.epoch + 1, 0x85ebca6b)) >>> 0);
}

function nextIn(s: YalanciZarState, id: PlayerId): PlayerId {
  const live = new Set(inGame(s));
  const n = s.order.length;
  let i = s.order.indexOf(id);
  for (let k = 0; k < n; k++) {
    i = (i + 1) % n;
    if (live.has(s.order[i])) return s.order[i];
  }
  return id;
}

/** Rolls new dice and opens a round started by `starter` (or the next player still in). */
function roll(s: YalanciZarState, starter: PlayerId, now: number): YalanciZarState {
  const live = inGame(s);
  if (live.length <= 1) return { ...s, phase: 'over', turn: null, turnEnd: 0, phaseEnd: 0, dice: {}, ready: [] };
  const first = live.includes(starter) ? starter : nextIn(s, starter);
  const rng = rollRng(s);
  const dice: Record<PlayerId, number[]> = {};
  for (const p of live) dice[p] = Array.from({ length: s.counts[p] }, () => 1 + Math.floor(rng() * 6)).sort((a, b) => a - b);
  return {
    ...s,
    phase: 'bid',
    dice,
    starter: first,
    turn: first,
    turnEnd: now ? now + TURN_MS : 0,
    bid: null,
    bids: [],
    phaseEnd: 0,
    ready: [],
  };
}

export function init(players: PlayerId[], _rng: Rng, level = 1, now = 0, seed = secretSeed()): YalanciZarState {
  const lvl = Math.max(0, Math.min(2, Math.round(level) || 0));
  const start = DICE[lvl];
  const s: YalanciZarState = {
    level: lvl,
    order: players.slice(),
    gone: [],
    out: [],
    start,
    jokers: lvl > 0,
    exact: lvl === 2,
    round: 0,
    phase: 'bid',
    counts: Object.fromEntries(players.map((p) => [p, start])),
    dice: {},
    starter: players[0],
    turn: null,
    turnEnd: 0,
    bid: null,
    bids: [],
    reveal: null,
    phaseEnd: 0,
    ready: [],
    seed,
    epoch: 0,
    note: null,
  };
  return roll(s, players[0], now);
}

/** Faces a player may bid on: with jokers, ones are wild and cannot be bid. */
export const lowestFace = (s: Pick<YalanciZarState, 'jokers'>) => (s.jokers ? 2 : 1);

/** True when q×f is a legal raise over `bid`: more dice, or as many dice of a higher face. */
export function isRaise(s: YalanciZarState, q: number, f: number): boolean {
  if (!Number.isInteger(q) || !Number.isInteger(f)) return false;
  if (f < lowestFace(s) || f > 6 || q < 1 || q > totalDice(s)) return false;
  const b = s.bid;
  return !b || q > b.q || (q === b.q && f > b.f);
}

/** Dice that count for face `f`, split into the face itself and joker ones. */
export function tally(dice: Record<PlayerId, number[]>, f: number, jokers: boolean): { faces: number; wild: number; count: number } {
  let faces = 0;
  let wild = 0;
  for (const list of Object.values(dice))
    for (const d of list) {
      if (d === f) faces++;
      else if (jokers && d === 1) wild++;
    }
  return { faces, wild, count: faces + wild };
}

/** Dice that count for face `f` (ones too when they are jokers). */
export const countFace = (dice: Record<PlayerId, number[]>, f: number, jokers: boolean): number => tally(dice, f, jokers).count;

function resolve(s: YalanciZarState, caller: PlayerId, call: 'yalan' | 'tam', now: number): YalanciZarState {
  const bid = s.bid!;
  const { count, faces, wild } = tally(s.dice, bid.f, s.jokers);
  let loser: PlayerId | null;
  let gainer: PlayerId | null = null;
  if (call === 'yalan') loser = count >= bid.q ? caller : bid.by;
  else if (count === bid.q) {
    loser = null;
    gainer = caller;
  } else loser = caller;
  const counts = { ...s.counts };
  if (loser) counts[loser] = Math.max(0, counts[loser] - 1);
  if (gainer) counts[gainer] = Math.min(s.start, counts[gainer] + 1);
  const knocked = loser && counts[loser] === 0 ? loser : null;
  const reveal: Reveal = { call, caller, bid, dice: s.dice, count, faces, wild, loser, gainer, out: knocked };
  return {
    ...s,
    counts,
    out: knocked ? [...s.out, knocked] : s.out,
    phase: 'reveal',
    reveal,
    turn: null,
    turnEnd: 0,
    phaseEnd: now + REVEAL_MS,
    ready: [],
    note: null,
  };
}

/** After a reveal: the player who lost a die starts (the caller after a correct "Tam!"). */
function nextRound(s: YalanciZarState, now: number): YalanciZarState {
  const r = s.reveal;
  const starter = r?.loser ?? r?.caller ?? s.starter;
  return roll({ ...s, round: s.round + 1 }, starter, now);
}

export function act(s: YalanciZarState, id: PlayerId, a: YalanciZarAction, now = 0): YalanciZarState | null {
  if (!a || typeof a !== 'object' || !s.order.includes(id) || s.gone.includes(id) || s.phase === 'over') return null;
  if (a.t === 'next') {
    if (s.phase !== 'reveal' || s.ready.includes(id)) return null;
    const ready = [...s.ready, id];
    const t = { ...s, ready };
    // Everyone still at the table (players who are out may watch) pressed "next".
    const waiting = s.order.filter((p) => !s.gone.includes(p) && (s.counts[p] > 0 || p === s.reveal?.out));
    return waiting.every((p) => ready.includes(p)) ? nextRound(t, now) : t;
  }
  if (s.phase !== 'bid' || s.turn !== id) return null;
  if (a.t === 'bid') {
    if (!isRaise(s, a.q, a.f)) return null;
    const bid: Bid = { by: id, q: a.q, f: a.f };
    const next = nextIn(s, id);
    return { ...s, bid, bids: [...s.bids, bid], turn: next, turnEnd: now + TURN_MS, note: null };
  }
  if (a.t === 'yalan') {
    if (!s.bid || s.bid.by === id) return null;
    return resolve(s, id, 'yalan', now);
  }
  if (a.t === 'tam') {
    if (!s.exact || !s.bid || s.bid.by === id) return null;
    return resolve(s, id, 'tam', now);
  }
  return null;
}

/** What happens when time runs out: open with one die of your most common face, or call the bid a lie. */
export function autoAction(s: YalanciZarState, id: PlayerId): YalanciZarAction {
  if (s.bid) return { t: 'yalan' };
  const mine = s.dice[id] ?? [];
  let best = lowestFace(s);
  let most = -1;
  for (let f = lowestFace(s); f <= 6; f++) {
    const n = mine.filter((d) => d === f || (s.jokers && d === 1)).length;
    if (n > most) [best, most] = [f, n];
  }
  return { t: 'bid', q: 1, f: best };
}

export function tick(s: YalanciZarState, now: number): YalanciZarState {
  if (s.phase === 'over') return s;
  if (s.phase === 'reveal') {
    if (!s.phaseEnd) return { ...s, phaseEnd: now + REVEAL_MS };
    return now >= s.phaseEnd ? nextRound(s, now) : s;
  }
  if (!s.turn) return s;
  if (!s.turnEnd) return { ...s, turnEnd: now + TURN_MS };
  if (now < s.turnEnd) return s;
  return act(s, s.turn, autoAction(s, s.turn), now) ?? s;
}

/** A player who left: their dice leave the table and the round is rolled again. */
export function drop(s: YalanciZarState, id: PlayerId, now: number): YalanciZarState {
  if (s.gone.includes(id) || !s.order.includes(id)) return s;
  const t: YalanciZarState = { ...s, gone: [...s.gone, id], ready: s.ready.filter((p) => p !== id) };
  if (t.phase === 'over') return t;
  if (inGame(t).length <= 1) return { ...t, phase: 'over', turn: null, turnEnd: 0, phaseEnd: 0, dice: {} };
  if (t.phase === 'reveal') return t;
  const rolled = roll({ ...t, round: t.round + 1 }, t.turn === id ? nextIn(s, id) : (t.turn ?? t.starter), now);
  return { ...rolled, note: 'Bir oyuncu ayrıldı: zarlar yeniden atıldı.' };
}

export function result(s: YalanciZarState): GameResult | null {
  if (s.phase !== 'over') return null;
  const ranking: PlayerId[][] = [];
  const winners = inGame(s);
  if (winners.length) ranking.push(winners);
  for (let i = s.out.length - 1; i >= 0; i--) if (!s.gone.includes(s.out[i])) ranking.push([s.out[i]]);
  if (s.gone.length) ranking.push(s.gone.slice());
  const top = winners[0];
  const summary = top ? `Masada son kalan ${s.counts[top]} zarla kazandı.` : undefined;
  return { ranking, summary };
}

// ---------- Hidden info ----------

export function publicView(s: YalanciZarState): YalanciZarState {
  return { ...s, dice: {}, seed: 0 };
}

export interface YalanciZarSecret {
  dice: number[];
}

export function privateView(s: YalanciZarState, id: PlayerId): YalanciZarSecret | null {
  if (s.phase !== 'bid' || !s.dice[id]) return null;
  return { dice: s.dice[id].slice() };
}

/** A new host does not know the dice: this round is rolled again (bids are cleared). */
export function restore(pub: YalanciZarState, seed = secretSeed()): YalanciZarState {
  const s: YalanciZarState = { ...pub, seed, epoch: pub.epoch + 1 };
  if (s.phase !== 'bid') return { ...s, phaseEnd: 0 };
  return { ...roll(s, s.turn ?? s.starter, 0), note: 'Bağlantı değişti: zarlar yeniden atıldı.' };
}
