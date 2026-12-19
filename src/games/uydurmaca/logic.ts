import { createRng, secretSeed, shuffle, type Rng } from '../../core/rng';
import { cleanText, fold } from '../../core/text';
import type { GameResult, PlayerId } from '../../core/types';
import { preferFresh, remember } from '../../core/recent';
import { ENTRIES, type Entry } from './words';

/**
 * Uydurmaca: a rare word is shown, everyone writes a believable fake meaning,
 * then all meanings (the real one mixed in) are put to a vote.
 * A vote for the real meaning scores, and so does every vote your fake fools.
 *
 * Host-only secrets: the fakes and who wrote what, which option is real and
 * the votes. The option texts become public at the vote (without authors).
 */

export const MIN_PLAYERS = 3;
export const WRITE_MS = 70_000;
export const VOTE_MS = 40_000;
export const REVEAL_MS = 12_000;
export const MAX_FAKE = 110;
/** Rounds per level. */
export const ROUNDS = [5, 6, 7];
export const PTS = { truth: 2, fooled: 1 };

export type Phase = 'write' | 'vote' | 'reveal' | 'over';

export interface Option {
  text: string;
  /** Authors of this text (several when two fakes were the same); empty for the real one. Revealed at the end of the round. */
  by: PlayerId[];
  real: boolean;
  votes: PlayerId[];
}

export interface RoundSecret {
  fakes: Record<PlayerId, string>;
  /** Vote phase: full options (authors, real flag). */
  options: Option[];
  votes: Record<PlayerId, number>;
}

export interface UydurmacaState {
  level: number;
  order: PlayerId[];
  gone: PlayerId[];
  rounds: number;
  /** 0-based round. */
  round: number;
  phase: Phase;
  phaseEnd: number;
  word: string;
  /** Entry index of this round (public: the word is public anyway). */
  entry: number;
  /** Who has written a fake / voted (public). */
  written: PlayerId[];
  voted: PlayerId[];
  /** Vote phase: option texts only. Reveal: full options. */
  choices: string[];
  revealed: Option[] | null;
  /** Points of the last round. */
  gains: Record<PlayerId, number>;
  scores: Record<PlayerId, number>;
  used: number[];
  seed: number;
  secret: RoundSecret | null;
  epoch: number;
}

export type UydurmacaAction = { t: 'write'; text: string } | { t: 'vote'; i: number };

export interface Mine {
  /** Your fake this round. */
  fake: string | null;
  /** Index of your own option in `choices` (you cannot vote for it). */
  own: number | null;
  /** The option you voted for. */
  vote: number | null;
}

export function poolFor(level: number): number[] {
  return ENTRIES.map((e, i) => [e, i] as [Entry, number])
    .filter(([e]) => (level === 0 ? e.tier === 1 : level === 2 ? e.tier === 2 : true))
    .map(([, i]) => i);
}

export function active(s: UydurmacaState): PlayerId[] {
  return s.order.filter((p) => !s.gone.includes(p));
}

function rngFor(s: UydurmacaState, salt: number): Rng {
  return createRng((s.seed ^ Math.imul(s.round + 1, 0x9e3779b1) ^ Math.imul(s.epoch + 1, 0x85ebca6b) ^ salt) >>> 0);
}

function startRound(s: UydurmacaState, round: number, now: number): UydurmacaState {
  if (round >= s.rounds || active(s).length < MIN_PLAYERS) {
    return { ...s, round: Math.min(round, s.rounds), phase: 'over', phaseEnd: 0, secret: null };
  }
  const base = { ...s, round };
  const pool = poolFor(s.level);
  const fresh = pool.filter((i) => !s.used.includes(i));
  const entry = preferFresh('uydurmaca', shuffle(rngFor(base, 1), fresh.length ? fresh : pool), (i) => ENTRIES[i].word)[0];
  remember('uydurmaca', [ENTRIES[entry].word]);
  return {
    ...base,
    phase: 'write',
    phaseEnd: now ? now + WRITE_MS : 0,
    entry,
    word: ENTRIES[entry].word,
    written: [],
    voted: [],
    choices: [],
    revealed: null,
    gains: {},
    used: [...s.used, entry],
    secret: { fakes: {}, options: [], votes: {} },
  };
}

export function init(players: PlayerId[], _rng: Rng, level: number, now = 0): UydurmacaState {
  const lvl = Math.max(0, Math.min(2, level | 0));
  return startRound(
    {
      level: lvl,
      order: players.slice(),
      gone: [],
      rounds: ROUNDS[lvl],
      round: 0,
      phase: 'write',
      phaseEnd: 0,
      word: '',
      entry: -1,
      written: [],
      voted: [],
      choices: [],
      revealed: null,
      gains: {},
      scores: Object.fromEntries(players.map((p) => [p, 0])),
      used: [],
      seed: secretSeed(),
      secret: null,
      epoch: 0,
    },
    0,
    now,
  );
}

/** Real meaning plus every distinct fake, shuffled. Identical fakes are merged. */
function buildOptions(s: UydurmacaState): Option[] {
  const real = ENTRIES[s.entry].meaning;
  const opts: Option[] = [{ text: real, by: [], real: true, votes: [] }];
  for (const id of s.order) {
    const text = s.secret!.fakes[id];
    if (!text) continue;
    const same = opts.find((o) => fold(o.text) === fold(text));
    if (same) same.by.push(id);
    else opts.push({ text, by: [id], real: false, votes: [] });
  }
  return shuffle(rngFor(s, 2), opts);
}

function toVote(s: UydurmacaState, now: number): UydurmacaState {
  const options = buildOptions(s);
  // Nobody wrote anything: nothing to vote on, show the answer.
  if (options.length < 2) return reveal({ ...s, secret: { ...s.secret!, options } }, now);
  return {
    ...s,
    phase: 'vote',
    phaseEnd: now + VOTE_MS,
    choices: options.map((o) => o.text),
    voted: [],
    secret: { ...s.secret!, options, votes: {} },
  };
}

function reveal(s: UydurmacaState, now: number): UydurmacaState {
  const sec = s.secret!;
  const options = sec.options.map((o) => ({ ...o, by: o.by.slice(), votes: [] as PlayerId[] }));
  const gains: Record<PlayerId, number> = {};
  const add = (id: PlayerId, n: number) => (gains[id] = (gains[id] ?? 0) + n);
  for (const [voter, i] of Object.entries(sec.votes)) {
    const o = options[i];
    if (!o) continue;
    o.votes.push(voter);
    if (o.real) add(voter, PTS.truth);
    else for (const author of o.by) if (author !== voter) add(author, PTS.fooled);
  }
  const scores = { ...s.scores };
  for (const [id, n] of Object.entries(gains)) scores[id] = (scores[id] ?? 0) + n;
  return { ...s, phase: 'reveal', phaseEnd: now + REVEAL_MS, revealed: options, choices: options.map((o) => o.text), gains, scores };
}

export function act(s: UydurmacaState, by: PlayerId, a: UydurmacaAction, now = 0): UydurmacaState | null {
  if (!a || typeof a !== 'object' || !s.secret || !s.order.includes(by) || s.gone.includes(by)) return null;
  const sec = s.secret;
  if (a.t === 'write') {
    if (s.phase !== 'write') return null;
    const text = cleanText(a.text, MAX_FAKE);
    if (!text) return null;
    // Rewriting is allowed until everyone is done.
    const next = {
      ...s,
      written: s.written.includes(by) ? s.written : [...s.written, by],
      secret: { ...sec, fakes: { ...sec.fakes, [by]: text } },
    };
    return active(s).every((p) => next.written.includes(p)) ? toVote(next, now) : next;
  }
  if (a.t === 'vote') {
    if (s.phase !== 'vote' || s.voted.includes(by)) return null;
    const o = sec.options[a.i];
    if (!o || !Number.isInteger(a.i) || o.by.includes(by)) return null;
    const next = { ...s, voted: [...s.voted, by], secret: { ...sec, votes: { ...sec.votes, [by]: a.i } } };
    return active(s).every((p) => next.voted.includes(p) || !canVote(next, p)) ? reveal(next, now) : next;
  }
  return null;
}

/** A player whose fake is the only other option has nothing to vote for. */
function canVote(s: UydurmacaState, id: PlayerId): boolean {
  return (s.secret?.options ?? []).some((o) => !o.by.includes(id));
}

export function tick(s: UydurmacaState, now: number): UydurmacaState {
  if (s.phase === 'over') return s;
  if (s.phaseEnd === 0) {
    const len = { write: WRITE_MS, vote: VOTE_MS, reveal: REVEAL_MS }[s.phase];
    return { ...s, phaseEnd: now + len };
  }
  if (now < s.phaseEnd) return s;
  if (s.phase === 'write') return toVote(s, now);
  if (s.phase === 'vote') return reveal(s, now);
  return startRound(s, s.round + 1, now);
}

export function drop(s: UydurmacaState, id: PlayerId, now: number): UydurmacaState {
  if (s.gone.includes(id) || !s.order.includes(id)) return s;
  const next: UydurmacaState = { ...s, gone: [...s.gone, id] };
  if (next.phase === 'over' || next.phase === 'reveal' || !next.secret) return next;
  if (active(next).length < MIN_PLAYERS) return { ...next, phase: 'over', secret: null };
  if (next.phase === 'write' && active(next).every((p) => next.written.includes(p))) return toVote(next, now);
  if (next.phase === 'vote' && active(next).every((p) => next.voted.includes(p) || !canVote(next, p))) return reveal(next, now);
  return next;
}

export function result(s: UydurmacaState): GameResult | null {
  if (s.phase !== 'over') return null;
  const stayed = active(s).sort((a, b) => s.scores[b] - s.scores[a]);
  const ranking: PlayerId[][] = [];
  for (const id of stayed) {
    const last = ranking[ranking.length - 1];
    if (last && s.scores[last[0]] === s.scores[id]) last.push(id);
    else ranking.push([id]);
  }
  if (s.gone.length) ranking.push(s.gone.slice());
  return { ranking, scores: Object.fromEntries(stayed.map((p) => [p, s.scores[p]])), summary: stayed[0] ? `En yüksek puan: ${s.scores[stayed[0]]}` : undefined };
}

export function publicView(s: UydurmacaState): UydurmacaState {
  // The seed drives secret draws (mole, option order), so it never leaves the host.
  return { ...s, secret: null, seed: 0 };
}

export function privateView(s: UydurmacaState, id: PlayerId): Mine | null {
  const sec = s.secret;
  if (!sec || (s.phase !== 'write' && s.phase !== 'vote')) return null;
  const own = s.phase === 'vote' ? sec.options.findIndex((o) => o.by.includes(id)) : -1;
  return {
    fake: sec.fakes[id] ?? null,
    own: own >= 0 ? own : null,
    vote: sec.votes[id] ?? null,
  };
}

/** A new host does not know the fakes: the round starts over with a fresh word. */
export function restore(pub: UydurmacaState): UydurmacaState {
  const s: UydurmacaState = { ...pub, seed: secretSeed(), epoch: pub.epoch + 1 };
  if (s.phase === 'over') return s;
  if (s.phase === 'reveal') return { ...s, phaseEnd: 0, secret: { fakes: {}, options: [], votes: {} } };
  return startRound(s, s.round, 0);
}
