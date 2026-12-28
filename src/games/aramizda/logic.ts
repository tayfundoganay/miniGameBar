import { rankByScore } from '../../core/ranking';
import { preferFresh, remember } from '../../core/recent';
import { createRng, shuffle, type Rng } from '../../core/rng';
import type { GameResult, PlayerId } from '../../core/types';
import { FUNNY, KIND, SPICY } from './questions';

/**
 * Aramızda Kim: a question about the group ("aramızda kim uçağı kaçırır?"),
 * everyone secretly points at a friend. You score for pointing at the same
 * person as the others, and you may bet that everybody will point at you.
 */

export const MIN_PLAYERS = 3;
export const VOTE_MS = 25_000;
export const REVEAL_MS = 9_000;
/** For pointing at the person who got the most votes. */
export const TOP_POINTS = 2;
/** Extra when every voter agreed. */
export const UNANIMOUS_BONUS = 1;
/** Betting "kesin ben" and being right / wrong. */
export const BET_WIN = 3;
export const BET_LOSS = 1;

export interface Reveal {
  question: string;
  votes: Record<PlayerId, PlayerId>;
  bets: PlayerId[];
  /** The chosen ones (several when tied, none when nobody got two votes). */
  top: PlayerId[];
  gained: Record<PlayerId, number>;
}

export interface AramizdaState {
  players: PlayerId[];
  gone: PlayerId[];
  questions: string[];
  /** 0-based. */
  round: number;
  phase: 'vote' | 'reveal' | 'over';
  phaseEnd: number;
  /** Null in the public copy. */
  votes: Record<PlayerId, { p: PlayerId; bet: boolean }> | null;
  voted: PlayerId[];
  skip: PlayerId[];
  scores: Record<PlayerId, number>;
  history: Reveal[];
}

export type AramizdaAction = { t: 'vote'; r: number; p: PlayerId; bet: boolean } | { t: 'next'; r: number };

export const active = (s: AramizdaState) => s.players.filter((p) => !s.gone.includes(p));

/** The questions of one game that plays by these rules (Aramızda Kim, Çakmak). */
export interface Deck {
  /** Game id, for remembering what was asked lately. */
  id: string;
  /** Picks the questions in play order; `fresh` puts the ones to prefer first and may leave some out. */
  draw: (rng: Rng, fresh: (qs: string[]) => string[]) => string[];
}

const DECK: Deck = {
  id: 'aramizda',
  // A bit of everything; the last question is always a teasing one.
  draw: (rng, fresh) => {
    const pick = (pool: string[], n: number) => fresh(shuffle(rng, pool)).slice(0, n);
    const spicy = pick(SPICY, 2);
    return [...shuffle(rng, [...pick(KIND, 2), ...pick(FUNNY, 4), spicy[0]]), spicy[1]];
  },
};

export function start(deck: Deck, players: PlayerId[], rng: Rng, now = 0): AramizdaState {
  const questions = deck.draw(rng, (qs) => preferFresh(deck.id, qs, (q) => q));
  remember(deck.id, questions);
  return {
    players: players.slice(),
    gone: [],
    questions,
    round: 0,
    phase: 'vote',
    phaseEnd: now ? now + VOTE_MS + 5_000 : 0,
    votes: {},
    voted: [],
    skip: [],
    scores: Object.fromEntries(players.map((p) => [p, 0])),
    history: [],
  };
}

export const init = (players: PlayerId[], rng: Rng, _level = 1, now = 0): AramizdaState => start(DECK, players, rng, now);

/** Counts a round. Exported for tests. */
export function count(votes: Record<PlayerId, { p: PlayerId; bet: boolean }>, question = ''): Reveal {
  const tally = new Map<PlayerId, number>();
  for (const v of Object.values(votes)) tally.set(v.p, (tally.get(v.p) ?? 0) + 1);
  const most = Math.max(0, ...tally.values());
  const top = most >= 2 ? [...tally.keys()].filter((p) => tally.get(p) === most) : [];
  const voters = Object.keys(votes);
  const all = voters.length > 2 && top.length === 1 && most === voters.length;
  const gained: Record<PlayerId, number> = {};
  const bets = voters.filter((p) => votes[p].bet);
  for (const p of voters) {
    gained[p] = top.includes(votes[p].p) ? TOP_POINTS + (all ? UNANIMOUS_BONUS : 0) : 0;
    if (votes[p].bet) gained[p] += top.includes(p) ? BET_WIN : -BET_LOSS;
  }
  return { question, votes: Object.fromEntries(voters.map((p) => [p, votes[p].p])), bets, top, gained };
}

function reveal(s: AramizdaState, now: number): AramizdaState {
  const votes = Object.fromEntries(Object.entries(s.votes ?? {}).filter(([p]) => active(s).includes(p)));
  const r = count(votes, s.questions[s.round]);
  const scores = { ...s.scores };
  for (const [p, n] of Object.entries(r.gained)) scores[p] = Math.max(0, scores[p] + n);
  return { ...s, scores, history: [...s.history, r], votes: {}, voted: [], skip: [], phase: 'reveal', phaseEnd: now + REVEAL_MS };
}

function next(s: AramizdaState, now: number): AramizdaState {
  if (s.round >= s.questions.length - 1) return { ...s, phase: 'over', phaseEnd: 0 };
  return { ...s, round: s.round + 1, phase: 'vote', phaseEnd: now + VOTE_MS, votes: {}, voted: [], skip: [] };
}

/** Moves on when nobody is left to wait for. */
function advance(s: AramizdaState, now: number): AramizdaState {
  if (s.phase === 'vote' && s.votes && active(s).every((p) => s.voted.includes(p))) return reveal(s, now);
  if (s.phase === 'reveal' && active(s).every((p) => s.skip.includes(p))) return next(s, now);
  return s;
}

export function act(s: AramizdaState, by: PlayerId, a: AramizdaAction, now = 0): AramizdaState | null {
  if (!a || a.r !== s.round || !active(s).includes(by)) return null;
  if (a.t === 'vote') {
    if (s.phase !== 'vote' || !s.votes || !active(s).includes(a.p)) return null;
    const voted = s.voted.includes(by) ? s.voted : [...s.voted, by];
    return advance({ ...s, votes: { ...s.votes, [by]: { p: a.p, bet: a.bet === true } }, voted }, now);
  }
  if (a.t === 'next') {
    if (s.phase !== 'reveal' || s.skip.includes(by)) return null;
    return advance({ ...s, skip: [...s.skip, by] }, now);
  }
  return null;
}

export function tick(s: AramizdaState, now: number): AramizdaState {
  if (s.phase === 'over') return s;
  if (!s.phaseEnd) return { ...s, phaseEnd: now + (s.phase === 'vote' ? VOTE_MS : REVEAL_MS) };
  if (now < s.phaseEnd) return s;
  return s.phase === 'vote' ? reveal(s, now) : next(s, now);
}

export function drop(s: AramizdaState, id: PlayerId, now: number): AramizdaState {
  if (s.gone.includes(id) || !s.players.includes(id)) return s;
  const without = (list: PlayerId[]) => list.filter((p) => p !== id);
  let t: AramizdaState = { ...s, gone: [...s.gone, id], voted: without(s.voted), skip: without(s.skip) };
  if (t.phase === 'over') return t;
  if (active(t).length < 2) return { ...t, phase: 'over', phaseEnd: 0 };
  if (t.votes) {
    // Votes for someone who left no longer count: those players choose again.
    const lost = Object.keys(t.votes).filter((p) => p === id || t.votes![p].p === id);
    if (lost.length) {
      t = { ...t, votes: Object.fromEntries(Object.entries(t.votes).filter(([p]) => !lost.includes(p))), voted: t.voted.filter((p) => !lost.includes(p)) };
    }
  }
  return advance(t, now);
}

export function result(s: AramizdaState): GameResult | null {
  if (s.phase !== 'over') return null;
  return rankByScore(active(s), s.scores, s.gone, 'Birbirinizi ne kadar tanıyorsunuz, belli oldu!');
}

export const publicView = (s: AramizdaState): AramizdaState => ({
  ...s,
  votes: null,
  // Later questions stay a surprise.
  questions: s.questions.map((q, i) => (i <= s.round ? q : '')),
});
export const privateView = (s: AramizdaState, id: PlayerId) => (s.phase === 'vote' ? (s.votes?.[id] ?? null) : null);

/** Votes and later questions left with the old host: draw new ones and vote again. */
export function restoreWith(deck: Deck, pub: AramizdaState): AramizdaState {
  if (pub.votes) return pub;
  const again = deck.draw(createRng(pub.phaseEnd + pub.round), (qs) => qs.filter((q) => !pub.questions.includes(q)));
  const questions = pub.questions.map((q, i) => q || again[i]);
  return { ...pub, questions, votes: {}, voted: [] };
}

export const restore = (pub: AramizdaState): AramizdaState => restoreWith(DECK, pub);
