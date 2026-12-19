import { randInt, type Rng } from '../../core/rng';
import type { GameResult, PlayerId } from '../../core/types';

/**
 * Dost Kazığı: a table of "friends" and a treasure chest every round.
 *
 *  1. Anlaşma (deal): everyone may hold out a hand to one player. Two players
 *     who hold out hands to each other become partners for this round. Hands
 *     are public: everybody sees who trusts whom.
 *  2. Hamle (move): everyone secretly picks one card:
 *     🤝 Paylaş: split the chest with the other sharers.
 *     🔪 Kazıkla: pick a player and steal from their purse.
 *     🛡️ Kalkan: limited uses; a dagger aimed at you bounces back and the
 *        stabber pays you a fine.
 *  3. Açılış (reveal): the cards flip and play out one by one.
 *
 * Partners who both share get a loyalty bonus. Stabbing your own partner is a
 * betrayal and steals much more, but everyone sees the snake 🐍 next to your
 * name. Two players who stab each other clash and nothing happens.
 * Most gold after the last round wins.
 */

export const MIN_PLAYERS = 3;
export const MAX_PLAYERS = 8;
export const START_GOLD = 5;
export const INTRO_MS = 10_000;
export const DEAL_MS = 25_000;
export const MOVE_MS = 20_000;
/** Reveal: base time plus time per animated event. */
export const REVEAL_BASE_MS = 3_000;
export const REVEAL_STEP_MS = 1_600;
export const REVEAL_MAX_MS = 20_000;
export const LOYAL_BONUS = 2;
export const SHIELD_FINE = 2;

/** Per level: rounds, shields, steal and betrayal steal. */
export const LEVELS = [
  { rounds: 5, shields: 3, steal: 2, betray: 4 },
  { rounds: 7, shields: 2, steal: 3, betray: 6 },
  { rounds: 9, shields: 1, steal: 3, betray: 9 },
];
export const levelOf = (l: number) => LEVELS[l] ?? LEVELS[1];

export type Phase = 'intro' | 'deal' | 'move' | 'reveal' | 'over';

export type Move = { t: 'share' } | { t: 'stab'; target: PlayerId } | { t: 'shield' };

/** One animated step of the reveal. `d` is the gold change it causes per player. */
export type RevealEvent =
  | { k: 'share'; ids: PlayerId[]; each: number; d: Record<PlayerId, number> }
  | { k: 'burn'; amount: number; d: Record<PlayerId, number> }
  | { k: 'loyal'; a: PlayerId; b: PlayerId; bonus: number; d: Record<PlayerId, number> }
  | { k: 'clash'; a: PlayerId; b: PlayerId; d: Record<PlayerId, number> }
  | { k: 'block'; from: PlayerId; to: PlayerId; paid: number; d: Record<PlayerId, number> }
  | { k: 'stab'; from: PlayerId; to: PlayerId; amount: number; betrayal: boolean; d: Record<PlayerId, number> };

export interface RoundReveal {
  round: number;
  chest: number;
  moves: Record<PlayerId, Move>;
  pacts: [PlayerId, PlayerId][];
  events: RevealEvent[];
  /** Gold carried to the next chest (nobody shared, or a remainder). */
  carry: number;
}

export interface KazikState {
  level: number;
  players: PlayerId[];
  gone: PlayerId[];
  rounds: number;
  round: number;
  phase: Phase;
  phaseEnd: number;
  /** Chest value per round (index = round - 1), before carry. */
  chests: number[];
  /** Gold carried from earlier rounds into this round's chest. */
  carry: number;
  gold: Record<PlayerId, number>;
  shields: Record<PlayerId, number>;
  /** Times each player stabbed their own partner. */
  snakes: Record<PlayerId, number>;
  /** Public: whom each player holds a hand out to this round. */
  hands: Record<PlayerId, PlayerId | null>;
  /** Partners frozen when the move phase starts. */
  pacts: [PlayerId, PlayerId][];
  ready: PlayerId[];
  /** Sealed moves. Null in the public copy. */
  moves: Record<PlayerId, Move> | null;
  moved: PlayerId[];
  last: RoundReveal | null;
}

export type KazikAction = { t: 'ready' } | { t: 'hand'; to: PlayerId | null } | { t: 'move'; move: Move };

export const active = (s: KazikState) => s.players.filter((p) => !s.gone.includes(p));

/** Chest on the table this round (the last round's chest is doubled). */
export const chestNow = (s: KazikState) => (s.chests[s.round - 1] ?? 0) + s.carry;

/** Partners from mutual hands. */
export function pactsOf(players: PlayerId[], hands: Record<PlayerId, PlayerId | null>): [PlayerId, PlayerId][] {
  const out: [PlayerId, PlayerId][] = [];
  for (let i = 0; i < players.length; i++)
    for (let j = i + 1; j < players.length; j++) {
      const a = players[i];
      const b = players[j];
      if (hands[a] === b && hands[b] === a) out.push([a, b]);
    }
  return out;
}

export const partnerOf = (pacts: [PlayerId, PlayerId][], id: PlayerId): PlayerId | null => {
  const p = pacts.find(([a, b]) => a === id || b === id);
  return p ? (p[0] === id ? p[1] : p[0]) : null;
};

export function init(players: PlayerId[], rng: Rng, level: number, now = 0): KazikState {
  const lvl = Math.max(0, Math.min(2, level | 0));
  const L = levelOf(lvl);
  const n = players.length;
  const chests = Array.from({ length: L.rounds }, (_, i) => {
    const base = 2 * n + i + randInt(rng, 0, 3);
    return i === L.rounds - 1 ? base * 2 : base;
  });
  return {
    level: lvl,
    players: players.slice(),
    gone: [],
    rounds: L.rounds,
    round: 1,
    phase: 'intro',
    phaseEnd: now ? now + INTRO_MS : 0,
    chests,
    carry: 0,
    gold: Object.fromEntries(players.map((p) => [p, START_GOLD])),
    shields: Object.fromEntries(players.map((p) => [p, L.shields])),
    snakes: Object.fromEntries(players.map((p) => [p, 0])),
    hands: Object.fromEntries(players.map((p) => [p, null])),
    pacts: [],
    ready: [],
    moves: {},
    moved: [],
    last: null,
  };
}

const add = (d: Record<PlayerId, number>, id: PlayerId, n: number) => {
  d[id] = (d[id] ?? 0) + n;
};

/**
 * Plays out one round. Pure, exported for tests. Players without a move share.
 * Order: chest share, loyalty bonuses, clashes, shield blocks, stabs (the
 * betrayals first, then in seat order starting from the round's first seat).
 */
export function settle(
  players: PlayerId[],
  goldIn: Record<PlayerId, number>,
  moves: Record<PlayerId, Move>,
  pacts: [PlayerId, PlayerId][],
  chest: number,
  level: number,
  round = 1,
): { gold: Record<PlayerId, number>; events: RevealEvent[]; carry: number } {
  const L = levelOf(level);
  const gold = { ...goldIn };
  const events: RevealEvent[] = [];
  const mv = (id: PlayerId): Move => {
    const m = moves[id];
    if (m?.t === 'stab' && (!players.includes(m.target) || m.target === id)) return { t: 'share' };
    return m ?? { t: 'share' };
  };
  const apply = (d: Record<PlayerId, number>) => {
    for (const [id, n] of Object.entries(d)) gold[id] = (gold[id] ?? 0) + n;
  };

  // 1. Chest.
  const sharers = players.filter((p) => mv(p).t === 'share');
  let carry = 0;
  if (sharers.length) {
    const each = Math.floor(chest / sharers.length);
    carry = chest - each * sharers.length;
    const d: Record<PlayerId, number> = {};
    for (const p of sharers) add(d, p, each);
    apply(d);
    events.push({ k: 'share', ids: sharers, each, d });
  } else {
    carry = chest;
    events.push({ k: 'burn', amount: chest, d: {} });
  }

  // 2. Partners who both shared.
  for (const [a, b] of pacts) {
    if (mv(a).t === 'share' && mv(b).t === 'share') {
      const d = { [a]: LOYAL_BONUS, [b]: LOYAL_BONUS };
      apply(d);
      events.push({ k: 'loyal', a, b, bonus: LOYAL_BONUS, d });
    }
  }

  // 3. Stabs, in a fair order.
  const start = (round - 1) % players.length;
  const seat = [...players.slice(start), ...players.slice(0, start)];
  const stabbers = seat.filter((p) => mv(p).t === 'stab');
  const target = (p: PlayerId) => (mv(p) as { target: PlayerId }).target;
  const clashed = new Set<PlayerId>();
  for (const a of stabbers) {
    const b = target(a);
    if (clashed.has(a) || clashed.has(b)) continue;
    if (mv(b).t === 'stab' && target(b) === a) {
      clashed.add(a);
      clashed.add(b);
      events.push({ k: 'clash', a, b, d: {} });
    }
  }
  const left = stabbers.filter((p) => !clashed.has(p));
  for (const a of left) {
    const b = target(a);
    if (mv(b).t !== 'shield') continue;
    const paid = Math.min(SHIELD_FINE, Math.max(0, gold[a]));
    const d = { [a]: -paid, [b]: paid };
    apply(d);
    events.push({ k: 'block', from: a, to: b, paid, d });
  }
  const isBetrayal = (a: PlayerId) => partnerOf(pacts, a) === target(a);
  const stabs = left.filter((a) => mv(target(a)).t !== 'shield');
  const ordered = [...stabs.filter(isBetrayal), ...stabs.filter((a) => !isBetrayal(a))];
  for (const a of ordered) {
    const b = target(a);
    const betrayal = isBetrayal(a);
    const amount = Math.min(betrayal ? L.betray : L.steal, Math.max(0, gold[b]));
    const d = { [a]: amount, [b]: -amount };
    apply(d);
    events.push({ k: 'stab', from: a, to: b, amount, betrayal, d });
  }
  return { gold, events, carry };
}

function startDeal(s: KazikState, now: number): KazikState {
  return {
    ...s,
    phase: 'deal',
    phaseEnd: now + DEAL_MS,
    hands: Object.fromEntries(s.players.map((p) => [p, null])),
    pacts: [],
    ready: [],
    moves: {},
    moved: [],
  };
}

function startMove(s: KazikState, now: number): KazikState {
  const live = active(s);
  const hands = Object.fromEntries(Object.entries(s.hands).map(([k, v]) => [k, v && live.includes(v) ? v : null]));
  return { ...s, phase: 'move', phaseEnd: now + MOVE_MS, hands, pacts: pactsOf(live, hands), ready: [], moves: {}, moved: [] };
}

export function revealMs(events: number): number {
  return Math.min(REVEAL_MAX_MS, REVEAL_BASE_MS + REVEAL_STEP_MS * events);
}

function reveal(s: KazikState, now: number): KazikState {
  const live = active(s);
  const moves: Record<PlayerId, Move> = {};
  for (const p of live) {
    const m = s.moves?.[p];
    moves[p] = m && !(m.t === 'stab' && !live.includes(m.target)) ? m : { t: 'share' };
  }
  const chest = chestNow(s);
  const r = settle(live, s.gold, moves, s.pacts, chest, s.level, s.round);
  const shields = { ...s.shields };
  const snakes = { ...s.snakes };
  for (const p of live) if (moves[p].t === 'shield') shields[p] = Math.max(0, shields[p] - 1);
  for (const e of r.events) if (e.k === 'stab' && e.betrayal) snakes[e.from] += 1;
  return {
    ...s,
    gold: r.gold,
    shields,
    snakes,
    carry: r.carry,
    moves: {},
    moved: [],
    ready: [],
    last: { round: s.round, chest, moves, pacts: s.pacts, events: r.events, carry: r.carry },
    phase: 'reveal',
    phaseEnd: now + revealMs(r.events.length),
  };
}

function afterReveal(s: KazikState, now: number): KazikState {
  if (s.round >= s.rounds) return { ...s, phase: 'over', phaseEnd: 0 };
  return startDeal({ ...s, round: s.round + 1 }, now);
}

export function act(s: KazikState, by: PlayerId, a: KazikAction, now = 0): KazikState | null {
  const live = active(s);
  if (!live.includes(by) || !a || typeof a !== 'object') return null;
  if (a.t === 'ready') {
    if ((s.phase !== 'intro' && s.phase !== 'deal' && s.phase !== 'reveal') || s.ready.includes(by)) return null;
    const next = { ...s, ready: [...s.ready, by] };
    if (!live.every((p) => next.ready.includes(p))) return next;
    if (s.phase === 'intro') return startDeal(next, now);
    if (s.phase === 'deal') return startMove(next, now);
    return afterReveal(next, now);
  }
  if (a.t === 'hand') {
    if (s.phase !== 'deal') return null;
    const to = a.to ?? null;
    if (to !== null && (to === by || !live.includes(to))) return null;
    if (s.hands[by] === to) return null;
    return { ...s, hands: { ...s.hands, [by]: to }, ready: s.ready.filter((p) => p !== by) };
  }
  if (a.t === 'move') {
    if (s.phase !== 'move' || s.moves === null) return null;
    const m = a.move;
    if (!m || typeof m !== 'object') return null;
    let clean: Move;
    if (m.t === 'share') clean = { t: 'share' };
    else if (m.t === 'shield') {
      if ((s.shields[by] ?? 0) <= 0) return null;
      clean = { t: 'shield' };
    } else if (m.t === 'stab') {
      if (typeof m.target !== 'string' || m.target === by || !live.includes(m.target)) return null;
      clean = { t: 'stab', target: m.target };
    } else return null;
    const moves = { ...s.moves, [by]: clean };
    const moved = s.moved.includes(by) ? s.moved : [...s.moved, by];
    const next = { ...s, moves, moved };
    return live.every((p) => moved.includes(p)) ? reveal(next, now) : next;
  }
  return null;
}

export function tick(s: KazikState, now: number): KazikState {
  if (s.phase === 'over') return s;
  if (s.phaseEnd === 0) {
    const ms = s.phase === 'intro' ? INTRO_MS : s.phase === 'deal' ? DEAL_MS : s.phase === 'move' ? MOVE_MS : REVEAL_BASE_MS;
    return { ...s, phaseEnd: now + ms };
  }
  if (now < s.phaseEnd) return s;
  if (s.phase === 'intro') return startDeal(s, now);
  if (s.phase === 'deal') return startMove(s, now);
  if (s.phase === 'move') return reveal(s, now);
  return afterReveal(s, now);
}

export function drop(s: KazikState, id: PlayerId, now: number): KazikState {
  if (s.gone.includes(id) || !s.players.includes(id)) return s;
  const hands = Object.fromEntries(Object.entries(s.hands).map(([k, v]) => [k, k === id || v === id ? null : v]));
  const next: KazikState = {
    ...s,
    gone: [...s.gone, id],
    hands,
    pacts: s.pacts.filter(([a, b]) => a !== id && b !== id),
    ready: s.ready.filter((p) => p !== id),
    moved: s.moved.filter((p) => p !== id),
    moves: s.moves === null ? null : Object.fromEntries(Object.entries(s.moves).filter(([k]) => k !== id)),
  };
  if (next.phase === 'over') return next;
  const live = active(next);
  if (live.length < 2) return { ...next, phase: 'over', phaseEnd: 0 };
  if (next.phase === 'move' && next.moves && live.every((p) => next.moved.includes(p))) return reveal(next, now);
  if ((next.phase === 'intro' || next.phase === 'deal' || next.phase === 'reveal') && live.every((p) => next.ready.includes(p))) {
    if (next.phase === 'intro') return startDeal(next, now);
    if (next.phase === 'deal') return startMove(next, now);
    return afterReveal(next, now);
  }
  return next;
}

export function result(s: KazikState): GameResult | null {
  if (s.phase !== 'over') return null;
  const live = active(s);
  const ranked = live.slice().sort((a, b) => s.gold[b] - s.gold[a]);
  const ranking: PlayerId[][] = [];
  for (const id of ranked) {
    const g = ranking[ranking.length - 1];
    if (g && s.gold[g[0]] === s.gold[id]) g.push(id);
    else ranking.push([id]);
  }
  const left = s.gone.filter((g) => s.players.includes(g));
  if (left.length) ranking.push(left);
  const total = s.players.reduce((n, p) => n + (s.snakes[p] ?? 0), 0);
  return {
    ranking,
    scores: Object.fromEntries(live.map((p) => [p, Math.max(0, s.gold[p])])),
    summary: total > 0 ? `🐍 Bu masada ${total} kez ortak kazıklandı.` : '🤝 Kimse ortağını kazıklamadı. Ne dostluk!',
  };
}

export function publicView(s: KazikState): KazikState {
  return { ...s, moves: null };
}

export function privateView(s: KazikState, id: PlayerId): Move | null {
  return s.moves?.[id] ?? null;
}

export function restore(pub: KazikState): KazikState {
  if (pub.moves !== null) return pub;
  return { ...pub, moves: {}, moved: [] };
}
