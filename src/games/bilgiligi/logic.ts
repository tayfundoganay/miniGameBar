import { createRng, secretSeed, shuffle, type Rng } from '../../core/rng';
import type { GameResult, PlayerId } from '../../core/types';
import { preferFresh, remember } from '../../core/recent';
import { QUESTIONS } from './questions';

/**
 * Bilgi Ligi: a quiz tournament with wagers. Each question first shows only
 * its category; everyone picks a stake (see STAKES) before seeing it. Right
 * answers pay the stake plus a speed bonus; wrong or missing ones cost its
 * penalty, and scores may drop below zero. The lowest stake is always safe.
 *
 * An answer can be changed until the question closes. Once everyone has
 * answered, the question stays open for a short last chance (GRACE_MS).
 *
 * Host-only secrets: the correct option, wagers until the question opens,
 * and the answers until the reveal.
 */

export const MIN_PLAYERS = 2;
export const BET_MS = 10_000;
export const ASK_MS = 20_000;
export const REVEAL_MS = 7_000;
/** Questions per level. */
export const COUNT = [10, 12, 15];
/** Time left to change an answer once everyone has given one. */
export const GRACE_MS = 3_000;
export const SPEED_BONUS = 50;

export interface Stake {
  /** Multiplier shown to players; a right answer pays x * 100. */
  x: number;
  win: number;
  lose: number;
}

/**
 * Stakes from safe to bold; a bet is a 1-based position in this list. Each
 * step adds 50 to the win but a growing amount to the penalty, so going up
 * pays off only when you are more than 50%, 60% and 71% sure.
 */
export const STAKES: readonly Stake[] = [
  { x: 1, win: 100, lose: 0 },
  { x: 1.5, win: 150, lose: 50 },
  { x: 2, win: 200, lose: 125 },
  { x: 2.5, win: 250, lose: 250 },
];
/** The last stake is only offered on the final question. */
export const MAX_BET = 3;
export const MAX_FINAL_BET = STAKES.length;

export type Phase = 'bet' | 'ask' | 'reveal' | 'over';

export interface Secret {
  /** Index of the right option in `options`. */
  right: number;
  bets: Record<PlayerId, number>;
  answers: Record<PlayerId, { i: number; at: number }>;
}

export interface Reveal {
  right: number;
  answers: Record<PlayerId, number>;
  gains: Record<PlayerId, number>;
}

export interface BilgiState {
  level: number;
  order: PlayerId[];
  gone: PlayerId[];
  /** Question ids of the tournament, in order. */
  plan: number[];
  /** 0-based question number. */
  n: number;
  phase: Phase;
  phaseEnd: number;
  askStart: number;
  category: number;
  /** Ask phase on: question text and shuffled options. */
  question: string | null;
  options: string[];
  /** Positions in STAKES. Public once the question opens (sealed while betting). */
  bets: Record<PlayerId, number>;
  /** Who has bet / answered (public). */
  betDone: PlayerId[];
  answered: PlayerId[];
  /** Reveal phase: who pressed "next"; when everyone has, the next question opens early. */
  ready?: PlayerId[];
  reveal: Reveal | null;
  scores: Record<PlayerId, number>;
  /** Right answers per player, for the summary. */
  rights: Record<PlayerId, number>;
  seed: number;
  secret: Secret | null;
  epoch: number;
}

export type BilgiAction = { t: 'bet'; v: number } | { t: 'answer'; i: number } | { t: 'next' };

export interface Mine {
  bet: number;
  answer: number | null;
}

export function isFinal(s: BilgiState): boolean {
  return s.n === s.plan.length - 1;
}

export function maxBet(s: BilgiState): number {
  return isFinal(s) ? MAX_FINAL_BET : MAX_BET;
}

export function active(s: BilgiState): PlayerId[] {
  return s.order.filter((p) => !s.gone.includes(p));
}

function rngFor(s: BilgiState, salt: number): Rng {
  return createRng((s.seed ^ Math.imul(s.n + 1, 0x9e3779b1) ^ Math.imul(s.epoch + 1, 0x85ebca6b) ^ salt) >>> 0);
}

/**
 * Picks the questions: tier by level, unseen ones first, at most a fair share
 * per category, then dealt round-robin so the same category never comes
 * twice in a row.
 */
export function makePlan(level: number, rng: Rng, order: (ids: number[]) => number[] = freshFirst): number[] {
  const want = COUNT[level];
  const ids = QUESTIONS.map((_, i) => i);
  const pool =
    level === 0
      ? ids.filter((i) => QUESTIONS[i].tier === 1)
      : level === 2
        ? ids.filter((i) => QUESTIONS[i].tier === 2)
        : ids;
  const ranked = order(shuffle(rng, pool));
  const cats = shuffle(rng, [...new Set(pool.map((i) => QUESTIONS[i].c))]);
  const cap = Math.ceil(want / cats.length);
  const byCat = new Map<number, number[]>(cats.map((c) => [c, []]));
  const chosen = new Set<number>();
  for (const i of ranked) {
    if (chosen.size >= want) break;
    const list = byCat.get(QUESTIONS[i].c)!;
    if (list.length < cap) {
      list.push(i);
      chosen.add(i);
    }
  }
  // Fuller categories first, so the last laps never pair a category with itself.
  const deal = [...cats].sort((a, b) => byCat.get(b)!.length - byCat.get(a)!.length);
  const plan: number[] = [];
  while (plan.length < chosen.size) {
    for (const c of deal) {
      const q = byCat.get(c)!.shift();
      if (q !== undefined) plan.push(q);
    }
  }
  return plan;
}

/** Questions this device showed in recent games go to the back of the line. */
function freshFirst(ids: number[]): number[] {
  return preferFresh('bilgiligi', ids, (i) => QUESTIONS[i].q);
}

function openBet(s: BilgiState, n: number, now: number): BilgiState {
  if (n >= s.plan.length || active(s).length < MIN_PLAYERS) {
    return { ...s, n: Math.min(n, s.plan.length), phase: 'over', phaseEnd: 0, secret: null };
  }
  return {
    ...s,
    n,
    phase: 'bet',
    phaseEnd: now ? now + BET_MS : 0,
    askStart: 0,
    category: QUESTIONS[s.plan[n]].c,
    question: null,
    options: [],
    bets: {},
    betDone: [],
    answered: [],
    ready: [],
    reveal: null,
    secret: { right: -1, bets: {}, answers: {} },
  };
}

function openAsk(s: BilgiState, now: number): BilgiState {
  const q = QUESTIONS[s.plan[s.n]];
  const order = shuffle(rngFor(s, 5), [0, 1, 2, 3]);
  const bets = Object.fromEntries(active(s).map((p) => [p, s.secret!.bets[p] ?? 1]));
  return {
    ...s,
    phase: 'ask',
    phaseEnd: now + ASK_MS,
    askStart: now,
    question: q.q,
    options: order.map((i) => q.a[i]),
    bets,
    secret: { ...s.secret!, right: order.indexOf(0) },
  };
}

/** Points for one answer; `bet` is a position in STAKES. */
export function points(right: boolean, bet: number, remainingFrac: number): number {
  const stake = STAKES[bet - 1] ?? STAKES[0];
  if (!right) return stake.lose ? -stake.lose : 0; // no -0
  return stake.win + Math.round(SPEED_BONUS * Math.max(0, Math.min(1, remainingFrac)));
}

/** Once everyone has answered, only a short last chance to change remains. */
function hurry(s: BilgiState, now: number): BilgiState {
  if (!active(s).every((p) => s.answered.includes(p))) return s;
  return { ...s, phaseEnd: Math.min(s.phaseEnd, now + GRACE_MS) };
}

function closeAsk(s: BilgiState, now: number): BilgiState {
  const sec = s.secret!;
  const gains: Record<PlayerId, number> = {};
  const answers: Record<PlayerId, number> = {};
  const scores = { ...s.scores };
  const rights = { ...s.rights };
  for (const p of active(s)) {
    const a = sec.answers[p];
    const ok = !!a && a.i === sec.right;
    const frac = a ? 1 - (a.at - s.askStart) / ASK_MS : 0;
    gains[p] = points(ok, s.bets[p] ?? 1, frac);
    scores[p] += gains[p];
    if (ok) rights[p] = (rights[p] ?? 0) + 1;
    if (a) answers[p] = a.i;
  }
  return { ...s, phase: 'reveal', phaseEnd: now + REVEAL_MS, ready: [], scores, rights, reveal: { right: sec.right, answers, gains } };
}

export function init(players: PlayerId[], _rng: Rng, level: number, now = 0): BilgiState {
  const lvl = Math.max(0, Math.min(2, level | 0));
  const seed = secretSeed();
  const plan = makePlan(lvl, createRng(seed));
  remember('bilgiligi', plan.map((i) => QUESTIONS[i].q));
  const s: BilgiState = {
    level: lvl,
    order: players.slice(),
    gone: [],
    plan,
    n: 0,
    phase: 'bet',
    phaseEnd: 0,
    askStart: 0,
    category: 0,
    question: null,
    options: [],
    bets: {},
    betDone: [],
    answered: [],
    ready: [],
    reveal: null,
    scores: Object.fromEntries(players.map((p) => [p, 0])),
    rights: Object.fromEntries(players.map((p) => [p, 0])),
    seed,
    secret: null,
    epoch: 0,
  };
  return openBet(s, 0, now);
}

export function act(s: BilgiState, by: PlayerId, a: BilgiAction, now = 0): BilgiState | null {
  if (!a || typeof a !== 'object' || !s.secret || !s.order.includes(by) || s.gone.includes(by)) return null;
  const sec = s.secret;
  if (a.t === 'bet') {
    if (s.phase !== 'bet' || !Number.isInteger(a.v) || a.v < 1 || a.v > maxBet(s)) return null;
    if (sec.bets[by] === a.v) return null;
    const next = {
      ...s,
      betDone: s.betDone.includes(by) ? s.betDone : [...s.betDone, by],
      secret: { ...sec, bets: { ...sec.bets, [by]: a.v } },
    };
    return active(s).every((p) => next.betDone.includes(p)) ? openAsk(next, now) : next;
  }
  if (a.t === 'answer') {
    if (s.phase !== 'ask' || !Number.isInteger(a.i) || a.i < 0 || a.i > 3) return null;
    if (sec.answers[by]?.i === a.i) return null;
    // A changed answer counts from the moment of the change for the speed bonus.
    const next = {
      ...s,
      answered: s.answered.includes(by) ? s.answered : [...s.answered, by],
      secret: { ...sec, answers: { ...sec.answers, [by]: { i: a.i, at: Math.min(now, s.phaseEnd) } } },
    };
    return hurry(next, now);
  }
  if (a.t === 'next') {
    const ready = s.ready ?? [];
    if (s.phase !== 'reveal' || ready.includes(by)) return null;
    const next = { ...s, ready: [...ready, by] };
    return active(s).every((p) => next.ready.includes(p)) ? openBet(next, s.n + 1, now) : next;
  }
  return null;
}

export function tick(s: BilgiState, now: number): BilgiState {
  if (s.phase === 'over') return s;
  if (s.phaseEnd === 0) {
    const len = { bet: BET_MS, ask: ASK_MS, reveal: REVEAL_MS }[s.phase];
    return { ...s, phaseEnd: now + len };
  }
  if (now < s.phaseEnd) return s;
  if (s.phase === 'bet') return openAsk(s, now);
  if (s.phase === 'ask') return closeAsk(s, now);
  return openBet(s, s.n + 1, now);
}

export function drop(s: BilgiState, id: PlayerId, now: number): BilgiState {
  if (s.gone.includes(id) || !s.order.includes(id)) return s;
  const next: BilgiState = { ...s, gone: [...s.gone, id], ready: (s.ready ?? []).filter((p) => p !== id) };
  if (next.phase === 'reveal') {
    const ready = next.ready ?? [];
    return ready.length && active(next).every((p) => ready.includes(p)) ? openBet(next, s.n + 1, now) : next;
  }
  if (next.phase === 'over' || !next.secret) return next;
  if (active(next).length < MIN_PLAYERS) return { ...next, phase: 'over', secret: null };
  if (next.phase === 'bet' && active(next).every((p) => next.betDone.includes(p))) return openAsk(next, now);
  return next.phase === 'ask' ? hurry(next, now) : next;
}

export function result(s: BilgiState): GameResult | null {
  if (s.phase !== 'over') return null;
  const stayed = active(s).sort((a, b) => s.scores[b] - s.scores[a]);
  const ranking: PlayerId[][] = [];
  for (const id of stayed) {
    const last = ranking[ranking.length - 1];
    if (last && s.scores[last[0]] === s.scores[id]) last.push(id);
    else ranking.push([id]);
  }
  if (s.gone.length) ranking.push(s.gone.slice());
  const best = stayed[0];
  return { ranking, scores: Object.fromEntries(stayed.map((p) => [p, s.scores[p]])), summary: best ? `Şampiyon ${s.scores[best]} puan, ${s.rights[best]}/${s.plan.length} doğru` : undefined };
}

export function publicView(s: BilgiState): BilgiState {
  // The seed drives secret draws (mole, option order), so it never leaves the host.
  return { ...s, secret: null, seed: 0 };
}

export function privateView(s: BilgiState, id: PlayerId): Mine | null {
  const sec = s.secret;
  if (!sec || (s.phase !== 'bet' && s.phase !== 'ask')) return null;
  return { bet: sec.bets[id] ?? s.bets[id] ?? 1, answer: sec.answers[id]?.i ?? null };
}

/** A new host does not know the answers: the current question starts again from the stake. */
export function restore(pub: BilgiState): BilgiState {
  const s: BilgiState = { ...pub, seed: secretSeed(), epoch: pub.epoch + 1 };
  if (s.phase === 'over') return s;
  if (s.phase === 'reveal') return { ...s, phaseEnd: 0, secret: { right: -1, bets: {}, answers: {} } };
  return openBet(s, s.n, 0);
}
