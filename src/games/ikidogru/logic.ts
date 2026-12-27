import { rankByScore } from '../../core/ranking';
import { createRng, randInt, secretSeed, shuffle, type Rng } from '../../core/rng';
import { cleanText, fold } from '../../core/text';
import type { GameResult, PlayerId } from '../../core/types';
import { NAP_MS, NAP_WRITE_MS, napEnd, sleep, wake } from '../parti/asleep';

/**
 * İki Doğru Bir Yalan: everybody writes two true things about themselves and
 * one lie. Then they take the stage one after the other and the rest look for
 * the lie.
 */

export const MIN_PLAYERS = 3;
export const MAX_PLAYERS = 10;
export const LEVELS = [
  { rounds: 1, sure: false },
  { rounds: 1, sure: true },
  { rounds: 2, sure: true },
];
export const WRITE_MS = 150_000;
export const VOTE_MS = 35_000;
export const REVEAL_MS = 10_000;
export const TEXT_LEN = 90;
export const FOUND = 2;
/** Won or lost on top by those who said "Eminim". */
export const SURE = 1;
export const FOOLED = 1;
/** For fooling everybody (two voters or more). */
export const MASTER = 2;

export interface Entry {
  texts: [string, string, string];
  /** Index of the lie in `texts`. */
  lie: number;
}
export interface Vote {
  v: number;
  sure: boolean;
}
export interface Reveal {
  p: PlayerId;
  texts: string[];
  lie: number;
  votes: Record<PlayerId, Vote>;
  gained: Record<PlayerId, number>;
}

export interface IkiState {
  level: number;
  players: PlayerId[];
  gone: PlayerId[];
  /** Players who let the clock run out; nobody waits long for them. */
  asleep: PlayerId[];
  round: number;
  phase: 'write' | 'vote' | 'reveal' | 'over';
  phaseEnd: number;
  /** Null in the public copy. */
  entries: Record<PlayerId, Entry> | null;
  written: PlayerId[];
  /** Players still to take the stage this round; the first one is on it. */
  todo: PlayerId[];
  /** Counts turns on stage; votes name it. */
  turn: number;
  texts: string[];
  /** Null in the public copy. */
  votes: Record<PlayerId, Vote> | null;
  voted: PlayerId[];
  ready: PlayerId[];
  scores: Record<PlayerId, number>;
  last: Reveal | null;
  /** Best liar so far. */
  best: { p: PlayerId; lie: string; n: number } | null;
}

export type IkiAction = { t: 'write'; truths: [string, string]; lie: string } | { t: 'vote'; v: number; sure: boolean; n: number } | { t: 'ready'; n: number };

export const active = (s: IkiState) => s.players.filter((p) => !s.gone.includes(p));
export const voters = (s: IkiState) => active(s).filter((p) => p !== s.todo[0]);

const writing = (s: IkiState, now: number): IkiState => ({ ...s, phase: 'write', phaseEnd: now ? now + WRITE_MS : 0, entries: {}, written: [], texts: [], votes: {}, voted: [], ready: [] });

export function init(players: PlayerId[], rng: Rng, level = 1, now = 0): IkiState {
  return writing(
    {
      level: LEVELS[level] ? level : 1,
      players: players.slice(),
      gone: [],
      asleep: [],
      round: 1,
      phase: 'write',
      phaseEnd: 0,
      entries: {},
      written: [],
      todo: shuffle(rng, players),
      turn: 0,
      texts: [],
      votes: {},
      voted: [],
      ready: [],
      scores: Object.fromEntries(players.map((p) => [p, 0])),
      last: null,
      best: null,
    },
    now,
  );
}

/** Puts the first of `todo` on stage, or starts the next round, or ends the game. */
function stage(s: IkiState, now: number): IkiState {
  const p = s.todo[0];
  if (!p) {
    if (s.round >= LEVELS[s.level].rounds) return { ...s, phase: 'over', phaseEnd: 0, texts: [] };
    return writing({ ...s, round: s.round + 1, todo: shuffle(createRng(secretSeed()), active(s)) }, now);
  }
  return { ...s, phase: 'vote', phaseEnd: now + VOTE_MS, turn: s.turn + 1, texts: s.entries![p].texts, votes: {}, voted: [], ready: [] };
}

/** Everybody wrote or time is up: whoever wrote nothing sits this round out. */
const curtain = (s: IkiState, now: number) => stage({ ...s, todo: s.todo.filter((p) => s.entries![p]) }, now);

export function count(entry: Entry, votes: Record<PlayerId, Vote>, author: PlayerId): Record<PlayerId, number> {
  const all = Object.entries(votes);
  const gained: Record<PlayerId, number> = {};
  for (const [p, v] of all) gained[p] = v.v === entry.lie ? FOUND + (v.sure ? SURE : 0) : v.sure ? -SURE : 0;
  const fooled = all.filter(([, v]) => v.v !== entry.lie).length;
  gained[author] = fooled * FOOLED + (fooled > 1 && fooled === all.length ? MASTER : 0);
  return gained;
}

function reveal(s: IkiState, now: number): IkiState {
  const p = s.todo[0];
  const entry = s.entries![p];
  const who = voters(s);
  const votes = Object.fromEntries(Object.entries(s.votes ?? {}).filter(([x]) => who.includes(x)));
  const gained = count(entry, votes, p);
  const scores = { ...s.scores };
  for (const [x, n] of Object.entries(gained)) scores[x] = Math.max(0, scores[x] + n);
  const n = Object.values(votes).filter((v) => v.v !== entry.lie).length;
  const best = n && (!s.best || n > s.best.n) ? { p, lie: entry.texts[entry.lie], n } : s.best;
  return { ...s, scores, best, last: { p, texts: entry.texts, lie: entry.lie, votes, gained }, todo: s.todo.slice(1), votes: {}, voted: [], ready: [], phase: 'reveal', phaseEnd: now + REVEAL_MS };
}

/** Who still has to answer in this phase. */
const missing = (s: IkiState) => (s.phase === 'write' ? s.todo.filter((p) => !s.written.includes(p)) : s.phase === 'vote' ? voters(s).filter((p) => !s.voted.includes(p)) : active(s).filter((p) => !s.ready.includes(p)));

function advance(s: IkiState, now: number): IkiState {
  if (!s.entries) return s;
  if (s.phase === 'write' && s.todo.every((p) => s.entries![p])) return curtain(s, now);
  if (s.phase === 'vote' && voters(s).every((p) => s.voted.includes(p))) return reveal(s, now);
  if (s.phase === 'reveal' && active(s).every((p) => s.ready.includes(p))) return after(s, now);
  if (s.phase === 'over') return s;
  return { ...s, phaseEnd: napEnd(s.phaseEnd, now, missing(s), s.asleep, s.phase === 'write' ? NAP_WRITE_MS : NAP_MS) };
}

/** After a reveal; with a new host the missing sentences are asked for again first. */
function after(s: IkiState, now: number): IkiState {
  return s.todo.length && !s.todo.some((p) => s.entries![p]) ? writing(s, now) : curtain(s, now);
}

export function act(was: IkiState, by: PlayerId, a: IkiAction, now = 0): IkiState | null {
  if (!a || !was.entries || !active(was).includes(by)) return null;
  const s = { ...was, asleep: wake(was.asleep, by) };
  if (a.t === 'write') {
    if (s.phase !== 'write' || !s.todo.includes(by) || !Array.isArray(a.truths) || a.truths.length !== 2) return null;
    const all = [a.lie, ...a.truths].map((x) => cleanText(x, TEXT_LEN));
    if (all.some((x) => !x) || new Set(all.map(fold)).size < 3) return null;
    const lie = randInt(createRng(secretSeed()), 0, 2);
    const texts = [all[1], all[2]];
    texts.splice(lie, 0, all[0]);
    const entry: Entry = { texts: texts as Entry['texts'], lie };
    return advance({ ...s, entries: { ...s.entries, [by]: entry }, written: s.written.includes(by) ? s.written : [...s.written, by] }, now);
  }
  if (a.n !== s.turn) return null;
  if (a.t === 'vote') {
    if (s.phase !== 'vote' || !voters(s).includes(by) || ![0, 1, 2].includes(a.v)) return null;
    const vote = { v: a.v, sure: LEVELS[s.level].sure && a.sure === true };
    return advance({ ...s, votes: { ...s.votes, [by]: vote }, voted: s.voted.includes(by) ? s.voted : [...s.voted, by] }, now);
  }
  if (a.t === 'ready') {
    if (s.phase !== 'reveal' || s.ready.includes(by)) return null;
    return advance({ ...s, ready: [...s.ready, by] }, now);
  }
  return null;
}

export function tick(was: IkiState, now: number): IkiState {
  if (was.phase === 'over') return was;
  if (!was.phaseEnd) return { ...was, phaseEnd: now + (was.phase === 'write' ? WRITE_MS : REVEAL_MS) };
  if (now < was.phaseEnd) return was;
  const s = was.phase === 'reveal' ? was : { ...was, asleep: sleep(was.asleep, missing(was)) };
  return s.phase === 'write' ? curtain(s, now) : s.phase === 'vote' ? reveal(s, now) : after(s, now);
}

export function drop(s: IkiState, id: PlayerId, now: number): IkiState {
  if (s.gone.includes(id) || !s.players.includes(id)) return s;
  const not = (p: PlayerId) => p !== id;
  const onStage = s.phase === 'vote' && s.todo[0] === id;
  const t: IkiState = { ...s, gone: [...s.gone, id], todo: s.todo.filter(not), written: s.written.filter(not), voted: s.voted.filter(not), ready: s.ready.filter(not) };
  if (t.phase === 'over') return t;
  if (active(t).length < 2) return { ...t, phase: 'over', phaseEnd: 0, texts: [] };
  return onStage ? after(t, now) : advance(t, now);
}

export function result(s: IkiState): GameResult | null {
  if (s.phase !== 'over') return null;
  return rankByScore(active(s), s.scores, s.gone, s.best ? `🤥 En iyi yalan ${s.best.n} kişiyi kandırdı: “${s.best.lie}”` : undefined);
}

export const publicView = (s: IkiState): IkiState => ({ ...s, entries: null, votes: null });

export interface IkiSecret {
  entry: Entry | null;
  vote: Vote | null;
}
export const privateView = (s: IkiState, id: PlayerId): IkiSecret | null => (s.players.includes(id) ? { entry: s.entries?.[id] ?? null, vote: s.phase === 'vote' ? (s.votes?.[id] ?? null) : null } : null);

/** The sentences left with the old host: everyone who has not been on stage yet writes again. */
export function restore(pub: IkiState): IkiState {
  if (pub.entries) return pub;
  if (pub.phase === 'reveal' || pub.phase === 'over') return { ...pub, entries: {}, votes: {} };
  return writing(pub, 0);
}
