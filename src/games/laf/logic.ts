import { rankByScore } from '../../core/ranking';
import { preferFresh, remember } from '../../core/recent';
import { createRng, secretSeed, shuffle, type Rng } from '../../core/rng';
import { cleanText } from '../../core/text';
import type { GameResult, PlayerId } from '../../core/types';
import { NAP_MS, NAP_WRITE_MS, napEnd, sleep, wake } from '../parti/asleep';
import { PROMPTS } from './prompts';

/**
 * Laf Cambazı: everybody answers two prompts with something funny; each prompt
 * goes to two players. The two answers then meet without names and the others
 * vote for the better one.
 */

export const MIN_PLAYERS = 3;
export const MAX_PLAYERS = 8;
export const ROUNDS = [1, 2, 3];
export const WRITE_MS = 90_000;
export const VOTE_MS = 18_000;
export const REVEAL_MS = 7_000;
export const TEXT_LEN = 80;
/** Shared by the two answers according to the votes. */
export const POT = 100;
/** For taking every vote (two voters or more). */
export const SWEEP = 50;

export interface Duel {
  prompt: string;
  by: [PlayerId, PlayerId];
  texts: [string, string];
}

/** The duel on stage. Names and votes appear with the reveal. */
export interface Stage {
  prompt: string;
  texts: [string, string];
  by: [PlayerId, PlayerId] | null;
  votes: Record<PlayerId, 0 | 1> | null;
  gained: [number, number];
}

export interface Hit {
  prompt: string;
  text: string;
  by: PlayerId;
  votes: number;
  of: number;
}

export interface LafState {
  level: number;
  players: PlayerId[];
  gone: PlayerId[];
  /** Players who let the clock run out; nobody waits long for them. */
  asleep: PlayerId[];
  rounds: number;
  /** 1-based. */
  round: number;
  phase: 'write' | 'vote' | 'reveal' | 'over';
  phaseEnd: number;
  /** Null in the public copy. */
  duels: Duel[] | null;
  /** Number of duels in this round, and the one on stage. */
  count: number;
  at: number;
  /** Write phase: players whose answers are all in. */
  done: PlayerId[];
  stage: Stage | null;
  /** The two on stage, who may not vote. Null in the public copy until the reveal. */
  votes: Record<PlayerId, 0 | 1> | null;
  voted: PlayerId[];
  /** How many votes are expected (public, so nobody learns who the authors are). */
  need: number;
  ready: PlayerId[];
  scores: Record<PlayerId, number>;
  /** Best answers of the game. */
  hits: Hit[];
}

export type LafAction = { t: 'write'; r: number; i: number; text: string } | { t: 'vote'; r: number; i: number; v: 0 | 1 } | { t: 'ready'; r: number; i: number };

export const active = (s: LafState) => s.players.filter((p) => !s.gone.includes(p));

function startRound(s: LafState, now: number): LafState {
  const rng = createRng(secretSeed());
  const seats = shuffle(rng, active(s));
  const prompts = preferFresh('laf', shuffle(rng, PROMPTS), (p) => p).slice(0, seats.length);
  remember('laf', prompts);
  const duels = prompts.map((prompt, i): Duel => ({ prompt, by: shuffle(rng, [seats[i], seats[(i + 1) % seats.length]]) as [PlayerId, PlayerId], texts: ['', ''] }));
  return { ...s, phase: 'write', phaseEnd: now ? now + WRITE_MS : 0, duels, count: duels.length, at: 0, done: [], stage: null, votes: {}, voted: [], need: 0, ready: [] };
}

export function init(players: PlayerId[], _rng: Rng, level = 1, now = 0): LafState {
  const lvl = ROUNDS[level] ? level : 1;
  return startRound(
    {
      level: lvl,
      players: players.slice(),
      gone: [],
      asleep: [],
      rounds: ROUNDS[lvl],
      round: 1,
      phase: 'write',
      phaseEnd: 0,
      duels: [],
      count: 0,
      at: 0,
      done: [],
      stage: null,
      votes: {},
      voted: [],
      need: 0,
      ready: [],
      scores: Object.fromEntries(players.map((p) => [p, 0])),
      hits: [],
    },
    now,
  );
}

const voters = (s: LafState) => active(s).filter((p) => !s.duels![s.at].by.includes(p));

/** Puts duel `at` on stage; ones without two answers need no vote. */
function show(s: LafState, at: number, now: number): LafState {
  if (at >= s.count) {
    if (s.round >= s.rounds) return { ...s, phase: 'over', phaseEnd: 0, stage: null };
    return startRound({ ...s, round: s.round + 1 }, now);
  }
  const d = s.duels![at];
  if (!d.texts[0] && !d.texts[1]) return show(s, at + 1, now);
  const t: LafState = { ...s, at, votes: {}, voted: [], ready: [], stage: { prompt: d.prompt, texts: d.texts, by: null, votes: null, gained: [0, 0] } };
  const need = voters(t).length;
  if (!d.texts[0] || !d.texts[1] || !need) return reveal({ ...t, need: 0 }, now);
  return { ...t, need, phase: 'vote', phaseEnd: now + VOTE_MS };
}

/** Points of the two answers. Exported for tests. */
export function share(votes: (0 | 1)[], texts: [string, string]): [number, number] {
  if (!texts[0] || !texts[1]) return [texts[0] ? POT : 0, texts[1] ? POT : 0];
  if (!votes.length) return [POT / 2, POT / 2];
  const b = votes.filter((v) => v === 1).length;
  const a = votes.length - b;
  const pts = (n: number) => Math.round((POT * n) / votes.length) + (n === votes.length && n > 1 ? SWEEP : 0);
  return [pts(a), pts(b)];
}

function reveal(s: LafState, now: number): LafState {
  const d = s.duels![s.at];
  const who = voters(s);
  const votes = Object.fromEntries(Object.entries(s.votes ?? {}).filter(([p]) => who.includes(p)));
  const all = Object.values(votes);
  // The last round counts double.
  const times = s.rounds > 1 && s.round === s.rounds ? 2 : 1;
  const gained = share(all, d.texts).map((n) => n * times) as [number, number];
  const scores = { ...s.scores };
  d.by.forEach((p, i) => (scores[p] += gained[i]));
  const hits = [...s.hits];
  d.by.forEach((by, i) => {
    const n = all.filter((v) => v === i).length;
    if (n) hits.push({ prompt: d.prompt, text: d.texts[i], by, votes: n, of: all.length });
  });
  hits.sort((a, b) => b.votes / b.of - a.votes / a.of || b.of - a.of);
  return { ...s, scores, hits: hits.slice(0, 3), stage: { ...s.stage!, by: d.by, votes, gained }, votes: {}, voted: [], ready: [], phase: 'reveal', phaseEnd: now + REVEAL_MS };
}

const written = (s: LafState, p: PlayerId) => s.duels!.every((d) => d.by.every((b, i) => b !== p || !!d.texts[i]));

/** Who still has to answer in this phase. */
const missing = (s: LafState) => (s.phase === 'write' ? active(s).filter((p) => !s.done.includes(p)) : s.phase === 'vote' ? voters(s).filter((p) => !s.voted.includes(p)) : active(s).filter((p) => !s.ready.includes(p)));

function advance(s: LafState, now: number): LafState {
  const live = active(s);
  if (!s.duels) return s;
  if (s.phase === 'write' && live.every((p) => s.done.includes(p))) return show(s, 0, now);
  if (s.phase === 'vote' && voters(s).every((p) => s.voted.includes(p))) return reveal(s, now);
  if (s.phase === 'reveal' && live.every((p) => s.ready.includes(p))) return show(s, s.at + 1, now);
  if (s.phase === 'over') return s;
  return { ...s, phaseEnd: napEnd(s.phaseEnd, now, missing(s), s.asleep, s.phase === 'write' ? NAP_WRITE_MS : NAP_MS) };
}

export function act(was: LafState, by: PlayerId, a: LafAction, now = 0): LafState | null {
  if (!a || !was.duels || a.r !== was.round || !active(was).includes(by)) return null;
  const s = { ...was, duels: was.duels, asleep: wake(was.asleep, by) };
  if (a.t === 'write') {
    const d = s.duels[a.i];
    const text = cleanText(a.text, TEXT_LEN);
    const k = d ? d.by.indexOf(by) : -1;
    if (s.phase !== 'write' || k < 0 || !text) return null;
    const texts = d.texts.slice() as [string, string];
    texts[k] = text;
    const t = { ...s, duels: s.duels.map((x, i) => (i === a.i ? { ...x, texts } : x)) };
    return advance({ ...t, done: written(t, by) && !s.done.includes(by) ? [...s.done, by] : s.done }, now);
  }
  if (a.i !== s.at) return null;
  if (a.t === 'vote') {
    if (s.phase !== 'vote' || (a.v !== 0 && a.v !== 1) || !voters(s).includes(by)) return null;
    return advance({ ...s, votes: { ...s.votes, [by]: a.v }, voted: s.voted.includes(by) ? s.voted : [...s.voted, by] }, now);
  }
  if (a.t === 'ready') {
    if (s.phase !== 'reveal' || s.ready.includes(by)) return null;
    return advance({ ...s, ready: [...s.ready, by] }, now);
  }
  return null;
}

export function tick(was: LafState, now: number): LafState {
  if (was.phase === 'over') return was;
  if (!was.phaseEnd) return { ...was, phaseEnd: now + (was.phase === 'write' ? WRITE_MS : REVEAL_MS) };
  if (now < was.phaseEnd) return was;
  const s = was.phase === 'reveal' ? was : { ...was, asleep: sleep(was.asleep, missing(was)) };
  if (s.phase === 'write') return show(s, 0, now);
  return s.phase === 'vote' ? reveal(s, now) : show(s, s.at + 1, now);
}

export function drop(s: LafState, id: PlayerId, now: number): LafState {
  if (s.gone.includes(id) || !s.players.includes(id)) return s;
  const not = (p: PlayerId) => p !== id;
  const t: LafState = { ...s, gone: [...s.gone, id], done: s.done.filter(not), voted: s.voted.filter(not), ready: s.ready.filter(not) };
  if (t.phase === 'over') return t;
  if (active(t).length < 2) return { ...t, phase: 'over', phaseEnd: 0, stage: null };
  return advance(t.phase === 'vote' && t.duels ? { ...t, need: voters(t).length } : t, now);
}

export function result(s: LafState): GameResult | null {
  if (s.phase !== 'over') return null;
  const top = s.hits[0];
  return rankByScore(active(s), s.scores, s.gone, top ? `🎤 Gecenin lafı: “${top.text}”` : undefined);
}

export const publicView = (s: LafState): LafState => ({ ...s, duels: null, votes: null });

export interface LafSecret {
  /** Prompts this player answers. */
  mine: { i: number; prompt: string; text: string }[];
  /** Is one of the answers on stage theirs? Then they do not vote. */
  author: number;
  vote: 0 | 1 | null;
}

export function privateView(s: LafState, id: PlayerId): LafSecret | null {
  if (!s.duels || s.phase === 'over' || !s.players.includes(id)) return null;
  const mine = s.phase === 'write' ? s.duels.flatMap((d, i) => (d.by.includes(id) ? [{ i, prompt: d.prompt, text: d.texts[d.by.indexOf(id)] }] : [])) : [];
  return { mine, author: s.phase === 'write' ? -1 : (s.duels[s.at]?.by.indexOf(id) ?? -1), vote: s.votes?.[id] ?? null };
}

/** The answers left with the old host: this round is written again with new prompts. */
export function restore(pub: LafState): LafState {
  if (pub.duels) return pub;
  if (pub.phase === 'over') return { ...pub, duels: [], votes: {} };
  return startRound(pub, 0);
}
