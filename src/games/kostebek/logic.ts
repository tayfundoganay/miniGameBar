import { createRng, secretSeed, shuffle, type Rng } from '../../core/rng';
import { cleanText, fold } from '../../core/text';
import type { GameResult, PlayerId } from '../../core/types';
import { preferFresh, remember } from '../../core/recent';
import { CATEGORIES } from './words';

/**
 * Köstebek: everyone gets the same secret word except one player, the mole.
 * Players write short clues in turn, talk, then vote. A caught mole can
 * still win the hand by picking the word from the category list.
 *
 * Host-only secrets (`secret`): who the mole is, the word, the decoy and the
 * votes. Each player learns their own card through `privateView`.
 */

export const MIN_PLAYERS = 3;
export const CLUE_ROUNDS = 2;
export const CLUE_MS = 35_000;
export const DISCUSS_MS = 75_000;
export const VOTE_MS = 30_000;
export const GUESS_MS = 30_000;
export const REVEAL_MS = 10_000;
export const MAX_CLUE = 24;
export const MAX_TEXT = 80;
export const MAX_CHAT = 60;

/** Points of a hand. */
export const PTS = {
  /** Mole not caught. */
  escape: 4,
  /** Mole caught but named the word. */
  steal: 2,
  /** Each non-mole when the mole is caught and misses the word. */
  caught: 2,
  /** Extra for every player who voted for the mole. */
  sharp: 1,
};

export type Phase = 'clue' | 'discuss' | 'vote' | 'guess' | 'reveal' | 'over';

export interface Clue {
  by: PlayerId;
  /** Empty when the player ran out of time. */
  text: string;
}

export interface ChatLine {
  n: number;
  by: PlayerId | null;
  text: string;
}

export interface HandSecret {
  mole: PlayerId;
  cat: number;
  word: string;
  /** Efsane: the mole's own (different) word from the same category. */
  decoy: string | null;
  votes: Record<PlayerId, PlayerId>;
}

export interface Outcome {
  mole: PlayerId;
  word: string;
  decoy: string | null;
  votes: Record<PlayerId, PlayerId>;
  /** Most voted player, or null when the vote tied. */
  accused: PlayerId | null;
  /** What the caught mole picked (null: not caught / no pick / mole left). */
  guess: string | null;
  gains: Record<PlayerId, number>;
  /** escape | steal | caught | void (mole left). */
  kind: 'escape' | 'steal' | 'caught' | 'void';
}

export interface KostebekState {
  level: number;
  order: PlayerId[];
  gone: PlayerId[];
  hands: number;
  /** 0-based hand number. */
  hand: number;
  phase: Phase;
  /** Host clock when the phase ends; 0 = start the clock at the next tick. */
  phaseEnd: number;
  /** Category name, public only at Çaylak. */
  category: string | null;
  clues: Clue[];
  /** Index into clueOrder of whose clue is due. */
  clueTurn: number;
  /** Clue order of this hand (rotates every hand), repeated CLUE_ROUNDS times. */
  clueOrder: PlayerId[];
  /** Players who want to vote now (discussion phase). */
  ready: PlayerId[];
  /** Who has voted (the votes themselves are secret). */
  voted: PlayerId[];
  /** The caught mole picks from these. */
  options: string[];
  /** Set in the guess phase: the caught player (they now know they were the mole). */
  accused: PlayerId | null;
  outcome: Outcome | null;
  scores: Record<PlayerId, number>;
  chat: ChatLine[];
  chatN: number;
  /** Categories already used, not dealt again. */
  usedCats: number[];
  seed: number;
  /** Host-only. Null in the public copy. */
  secret: HandSecret | null;
  epoch: number;
}

export type KostebekAction =
  | { t: 'clue'; text: string }
  | { t: 'say'; text: string }
  | { t: 'ready' }
  | { t: 'vote'; who: PlayerId }
  | { t: 'guess'; word: string };

/** What one player is told about this hand. */
export interface Card {
  /** The word you see (the decoy for an Efsane mole), or null for a mole who knows. */
  word: string | null;
  /** True when you know you are the mole. */
  mole: boolean;
  category: string | null;
}

export function handsFor(players: number): number {
  return players <= 4 ? 4 : 3;
}

export function active(s: KostebekState): PlayerId[] {
  return s.order.filter((p) => !s.gone.includes(p));
}

function rngFor(s: KostebekState, salt: number): Rng {
  return createRng((s.seed ^ Math.imul(s.hand + 1, 0x9e3779b1) ^ Math.imul(s.epoch + 1, 0x85ebca6b) ^ salt) >>> 0);
}

function say(s: KostebekState, by: PlayerId | null, text: string): Pick<KostebekState, 'chat' | 'chatN'> {
  const n = s.chatN + 1;
  return { chat: [...s.chat, { n, by, text }].slice(-MAX_CHAT), chatN: n };
}

/** Deals hand `hand`: a new category, word and mole. Ends the game after the last hand. */
function deal(s: KostebekState, hand: number, now: number): KostebekState {
  const players = active(s);
  if (hand >= s.hands || players.length < MIN_PLAYERS) {
    return { ...s, hand: Math.min(hand, s.hands), phase: 'over', phaseEnd: 0, secret: null, accused: null };
  }
  const base = { ...s, hand };
  const rng = rngFor(base, 1);
  const fresh = CATEGORIES.map((_, i) => i).filter((i) => !s.usedCats.includes(i));
  const cat = preferFresh('kostebek.kat', shuffle(rng, fresh.length ? fresh : CATEGORIES.map((_, i) => i)), (i) => CATEGORIES[i].name)[0];
  const [word, decoy] = preferFresh('kostebek', shuffle(rng, CATEGORIES[cat].words), (w) => w);
  remember('kostebek.kat', [CATEGORIES[cat].name]);
  remember('kostebek', [word]);
  const mole = shuffle(rng, players)[0];
  // Clue order rotates so a different player opens every hand.
  const start = hand % players.length;
  const lap = [...players.slice(start), ...players.slice(0, start)];
  return {
    ...base,
    phase: 'clue',
    phaseEnd: now ? now + CLUE_MS : 0,
    category: s.level === 0 ? CATEGORIES[cat].name : null,
    clues: [],
    clueTurn: 0,
    clueOrder: Array.from({ length: CLUE_ROUNDS }, () => lap).flat(),
    ready: [],
    voted: [],
    options: [],
    accused: null,
    outcome: null,
    usedCats: [...s.usedCats, cat],
    secret: { mole, cat, word, decoy: s.level === 2 ? decoy : null, votes: {} },
  };
}

export function init(players: PlayerId[], _rng: Rng, level: number, now = 0): KostebekState {
  const lvl = Math.max(0, Math.min(2, level | 0));
  const s: KostebekState = {
    level: lvl,
    order: players.slice(),
    gone: [],
    hands: handsFor(players.length),
    hand: 0,
    phase: 'clue',
    phaseEnd: 0,
    category: null,
    clues: [],
    clueTurn: 0,
    clueOrder: [],
    ready: [],
    voted: [],
    options: [],
    accused: null,
    outcome: null,
    scores: Object.fromEntries(players.map((p) => [p, 0])),
    chat: [],
    chatN: 0,
    usedCats: [],
    seed: secretSeed(),
    secret: null,
    epoch: 0,
  };
  return deal(s, 0, now);
}

// ---------- Phase flow ----------

/** Whose clue is due, skipping players who left. */
function nextClue(s: KostebekState, from: number, now: number): KostebekState {
  let t = from;
  while (t < s.clueOrder.length && s.gone.includes(s.clueOrder[t])) t++;
  if (t >= s.clueOrder.length) {
    return { ...s, clueTurn: t, phase: 'discuss', phaseEnd: now + DISCUSS_MS, ready: [] };
  }
  return { ...s, clueTurn: t, phaseEnd: now + CLUE_MS };
}

export function clueDue(s: KostebekState): PlayerId | null {
  return s.phase === 'clue' ? (s.clueOrder[s.clueTurn] ?? null) : null;
}

function toVote(s: KostebekState, now: number): KostebekState {
  return { ...s, phase: 'vote', phaseEnd: now + VOTE_MS, voted: [], secret: s.secret && { ...s.secret, votes: {} } };
}

/** Most voted player; null on a tie or when nobody voted. */
export function tally(votes: Record<PlayerId, PlayerId>): PlayerId | null {
  const count = new Map<PlayerId, number>();
  for (const who of Object.values(votes)) count.set(who, (count.get(who) ?? 0) + 1);
  let best: PlayerId | null = null;
  let top = 0;
  let tie = false;
  for (const [who, n] of count) {
    if (n > top) {
      best = who;
      top = n;
      tie = false;
    } else if (n === top) tie = true;
  }
  return tie ? null : best;
}

function closeVote(s: KostebekState, now: number): KostebekState {
  const sec = s.secret!;
  const accused = tally(sec.votes);
  if (accused && accused === sec.mole) {
    const options = shuffle(rngFor(s, 3), CATEGORIES[sec.cat].words);
    return { ...s, phase: 'guess', phaseEnd: now + GUESS_MS, accused, options };
  }
  return finishHand(s, accused, null, now);
}

function finishHand(s: KostebekState, accused: PlayerId | null, guess: string | null, now: number, moleLeft = false): KostebekState {
  const sec = s.secret!;
  const gains: Record<PlayerId, number> = {};
  const add = (id: PlayerId, n: number) => (gains[id] = (gains[id] ?? 0) + n);
  let kind: Outcome['kind'];
  if (moleLeft) kind = 'void';
  else if (accused !== sec.mole) kind = 'escape';
  else if (guess === sec.word) kind = 'steal';
  else kind = 'caught';

  if (kind === 'escape') add(sec.mole, PTS.escape);
  if (kind === 'steal') add(sec.mole, PTS.steal);
  if (kind === 'caught') for (const p of active(s)) if (p !== sec.mole) add(p, PTS.caught);
  if (kind !== 'void') {
    for (const [voter, who] of Object.entries(sec.votes)) if (who === sec.mole && voter !== sec.mole) add(voter, PTS.sharp);
  }
  const scores = { ...s.scores };
  for (const [id, n] of Object.entries(gains)) scores[id] = (scores[id] ?? 0) + n;
  return {
    ...s,
    phase: 'reveal',
    phaseEnd: now + REVEAL_MS,
    accused,
    scores,
    category: CATEGORIES[sec.cat].name,
    outcome: { mole: sec.mole, word: sec.word, decoy: sec.decoy, votes: sec.votes, accused, guess, gains, kind },
  };
}

// ---------- Moves ----------

/** The word a player was shown (the Efsane mole sees the decoy). */
export function seenWord(sec: HandSecret, id: PlayerId): string | null {
  return id === sec.mole ? sec.decoy : sec.word;
}

export function act(s: KostebekState, by: PlayerId, a: KostebekAction, now = 0): KostebekState | null {
  if (!a || typeof a !== 'object' || s.phase === 'over') return null;
  if (!s.order.includes(by) || s.gone.includes(by)) return null;
  const sec = s.secret;
  if (!sec && a.t !== 'say') return null;

  switch (a.t) {
    case 'clue': {
      if (clueDue(s) !== by) return null;
      const text = cleanText(a.text, MAX_CLUE);
      if (!text) return null;
      // Saying the word you were given is not allowed.
      const seen = seenWord(sec!, by);
      if (seen && fold(text).includes(fold(seen))) return null;
      return nextClue({ ...s, clues: [...s.clues, { by, text }] }, s.clueTurn + 1, now);
    }
    case 'say': {
      const text = cleanText(a.text, MAX_TEXT);
      if (!text || s.phase === 'clue') return null;
      return { ...s, ...say(s, by, text) };
    }
    case 'ready': {
      if (s.phase !== 'discuss' || s.ready.includes(by)) return null;
      const ready = [...s.ready, by];
      const next = { ...s, ready };
      return active(s).every((p) => ready.includes(p)) ? toVote(next, now) : next;
    }
    case 'vote': {
      if (s.phase !== 'vote' || s.voted.includes(by) || a.who === by || !active(s).includes(a.who)) return null;
      const next = { ...s, voted: [...s.voted, by], secret: { ...sec!, votes: { ...sec!.votes, [by]: a.who } } };
      return active(s).every((p) => next.voted.includes(p)) ? closeVote(next, now) : next;
    }
    case 'guess': {
      if (s.phase !== 'guess' || by !== sec!.mole || !s.options.includes(a.word)) return null;
      return finishHand(s, s.accused, a.word, now);
    }
  }
  return null;
}

export function tick(s: KostebekState, now: number): KostebekState {
  if (s.phase === 'over') return s;
  if (s.phaseEnd === 0) {
    const len = { clue: CLUE_MS, discuss: DISCUSS_MS, vote: VOTE_MS, guess: GUESS_MS, reveal: REVEAL_MS }[s.phase];
    return { ...s, phaseEnd: now + len };
  }
  if (now < s.phaseEnd) return s;
  switch (s.phase) {
    case 'clue':
      return nextClue({ ...s, clues: [...s.clues, { by: s.clueOrder[s.clueTurn], text: '' }] }, s.clueTurn + 1, now);
    case 'discuss':
      return toVote(s, now);
    case 'vote':
      return closeVote(s, now);
    case 'guess':
      return finishHand(s, s.accused, null, now);
    case 'reveal':
      return deal(s, s.hand + 1, now);
  }
  return s;
}

export function drop(s: KostebekState, id: PlayerId, now: number): KostebekState {
  if (s.gone.includes(id) || !s.order.includes(id)) return s;
  let next: KostebekState = { ...s, gone: [...s.gone, id], ...say(s, id, 'oyundan ayrıldı.') };
  if (next.phase === 'over' || next.phase === 'reveal' || !next.secret) return next;
  const sec = next.secret;
  // Without the mole, or with too few players, the hand cannot be played out.
  if (sec.mole === id || active(next).length < MIN_PLAYERS) return finishHand(next, null, null, now, true);
  // Forget votes for or by the leaver.
  const votes = Object.fromEntries(Object.entries(sec.votes).filter(([v, w]) => v !== id && w !== id));
  next = { ...next, secret: { ...sec, votes }, voted: next.voted.filter((v) => votes[v] !== undefined) };
  if (next.phase === 'clue' && clueDue(s) === id) return nextClue(next, next.clueTurn + 1, now);
  if (next.phase === 'discuss' && active(next).every((p) => next.ready.includes(p))) return toVote(next, now);
  if (next.phase === 'vote' && active(next).every((p) => next.voted.includes(p))) return closeVote(next, now);
  return next;
}

export function result(s: KostebekState): GameResult | null {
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

// ---------- Hidden info ----------

export function publicView(s: KostebekState): KostebekState {
  // The seed drives secret draws (mole, option order), so it never leaves the host.
  return { ...s, secret: null, seed: 0 };
}

export function privateView(s: KostebekState, id: PlayerId): Card | null {
  const sec = s.secret;
  if (!sec || s.phase === 'over' || !s.order.includes(id) || s.gone.includes(id)) return null;
  const cat = CATEGORIES[sec.cat].name;
  if (id === sec.mole) {
    if (sec.decoy && s.phase !== 'guess') return { word: sec.decoy, mole: false, category: cat };
    return { word: null, mole: true, category: s.level === 0 ? cat : null };
  }
  return { word: sec.word, mole: false, category: cat };
}

/** A new host does not know the mole: the hand is dealt again (scores stay). */
export function restore(pub: KostebekState): KostebekState {
  const s: KostebekState = { ...pub, seed: secretSeed(), epoch: pub.epoch + 1 };
  if (s.phase === 'over') return s;
  if (s.phase === 'reveal') return { ...s, phaseEnd: 0, secret: null };
  const dealt = deal({ ...s, usedCats: s.usedCats.slice(0, -1) }, s.hand, 0);
  return { ...dealt, ...say(dealt, null, 'Bağlantı değişti, bu el yeniden dağıtıldı.') };
}
