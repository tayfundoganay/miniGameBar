import { rankByScore } from '../../core/ranking';
import { createRng, randInt, secretSeed, shuffle, type Rng } from '../../core/rng';
import { cleanText, fold } from '../../core/text';
import type { GameResult, PlayerId } from '../../core/types';
import { NAP_WRITE_MS, napEnd, sleep, wake } from '../parti/asleep';

/**
 * Renk Tarifi: one player sees a single square on a big colour board and has
 * to describe it without naming a colour ("limon", "yağmurlu İstanbul").
 * Everybody marks the square they think of; the nearer, the better, and the
 * describer earns what the others earn on average.
 */

export const MIN_PLAYERS = 3;
export const MAX_PLAYERS = 10;
export const LEVELS = [
  { w: 12, h: 8, clues: 2, twice: false },
  { w: 16, h: 10, clues: 2, twice: true },
  { w: 20, h: 12, clues: 1, twice: true },
];
export const MAX_TURNS = 8;
export const CLUE_MS = 45_000;
export const GUESS_MS = 25_000;
export const REVEAL_MS = 10_000;
export const CLUE_LEN = 30;
/** Points by distance (squares, diagonals count as one). */
export const POINTS = [5, 3, 2, 1];

/** Words that would name the colour outright (folded). */
const COLOURS = [
  'kirmizi', 'mavi', 'yesil', 'sari', 'turuncu', 'mor', 'pembe', 'kahverengi', 'kahve', 'siyah', 'beyaz', 'gri', 'lacivert', 'turkuaz',
  'bordo', 'eflatun', 'lila', 'bej', 'fusya', 'krem', 'camgobegi', 'haki', 'indigo', 'magenta', 'fume', 'kizil', 'acik', 'koyu', 'renk', 'rengi',
];

export interface Reveal {
  teller: PlayerId;
  target: number;
  clues: string[];
  marks: Record<PlayerId, number>[];
  gained: Record<PlayerId, number>;
}

export interface RenkState {
  level: number;
  players: PlayerId[];
  gone: PlayerId[];
  /** Players who let the clock run out; nobody waits long for them. */
  asleep: PlayerId[];
  /** Who describes, in order. */
  tellers: PlayerId[];
  turn: number;
  /** 0 or 1: first or second clue. */
  stage: number;
  phase: 'clue' | 'guess' | 'reveal' | 'over';
  phaseEnd: number;
  /** Null in the public copy. */
  target: number | null;
  clues: string[];
  /** Marks of the finished stages of this turn (public). */
  shown: Record<PlayerId, number>[];
  /** Marks being placed. Null in the public copy. */
  marks: Record<PlayerId, number> | null;
  marked: PlayerId[];
  ready: PlayerId[];
  scores: Record<PlayerId, number>;
  last: Reveal | null;
}

export type RenkAction = { t: 'clue'; text: string } | { t: 'mark'; c: number; n: number } | { t: 'ready'; n: number };

export const active = (s: RenkState) => s.players.filter((p) => !s.gone.includes(p));
export const teller = (s: RenkState) => s.tellers[s.turn];
export const guessers = (s: RenkState) => active(s).filter((p) => p !== teller(s));
/** Names the open question, so a late tap cannot land in the next one. */
export const askNo = (s: RenkState) => s.turn * 4 + s.stage * 2 + (s.phase === 'reveal' ? 1 : 0);

export function colorAt(c: number, w: number, h: number): string {
  const x = c % w;
  const y = Math.floor(c / w);
  return `hsl(${Math.round((x * 360) / w)} 78% ${Math.round(88 - (y * 66) / (h - 1))}%)`;
}

export const distance = (a: number, b: number, w: number) => Math.max(Math.abs((a % w) - (b % w)), Math.abs(Math.floor(a / w) - Math.floor(b / w)));
export const pointsFor = (d: number) => POINTS[d] ?? 0;

/** Why a clue is not allowed, or null when it is fine. */
export function clueProblem(text: string, stage: number): string | null {
  const t = cleanText(text, CLUE_LEN);
  if (!t) return 'Bir ipucu yaz.';
  if (/\d/.test(t)) return 'Sayı kullanma.';
  const words = t.split(' ');
  if (words.length > (stage === 0 ? 1 : 3)) return stage === 0 ? 'İlk ipucu tek kelime olmalı.' : 'En fazla üç kelime.';
  const bad = words.find((w) => COLOURS.some((c) => fold(w) === c || (c.length > 3 && fold(w).startsWith(c))));
  return bad ? `Renk adı yasak: “${bad}”` : null;
}

function begin(s: RenkState, now: number): RenkState {
  const { w, h } = LEVELS[s.level];
  return {
    ...s,
    stage: 0,
    phase: 'clue',
    phaseEnd: now ? now + CLUE_MS : 0,
    target: randInt(createRng(secretSeed()), 0, w * h - 1),
    clues: [],
    shown: [],
    marks: {},
    marked: [],
    ready: [],
  };
}

export function init(players: PlayerId[], rng: Rng, level = 1, now = 0): RenkState {
  const lvl = LEVELS[level] ? level : 1;
  const order = shuffle(rng, players);
  const tellers = (LEVELS[lvl].twice && players.length <= 4 ? [...order, ...order] : order).slice(0, MAX_TURNS);
  return begin(
    {
      level: lvl,
      players: players.slice(),
      gone: [],
      asleep: [],
      tellers,
      turn: 0,
      stage: 0,
      phase: 'clue',
      phaseEnd: 0,
      target: null,
      clues: [],
      shown: [],
      marks: {},
      marked: [],
      ready: [],
      scores: Object.fromEntries(players.map((p) => [p, 0])),
      last: null,
    },
    now,
  );
}

function reveal(s: RenkState, now: number): RenkState {
  const { w } = LEVELS[s.level];
  const who = guessers(s);
  const gained: Record<PlayerId, number> = Object.fromEntries(active(s).map((p) => [p, 0]));
  for (const m of s.shown) for (const p of who) if (p in m) gained[p] += pointsFor(distance(m[p], s.target!, w));
  const t = teller(s);
  if (!s.gone.includes(t) && who.length && s.clues.length) gained[t] = Math.ceil(who.reduce((n, p) => n + gained[p], 0) / who.length);
  const scores = { ...s.scores };
  for (const p of active(s)) scores[p] += gained[p];
  return { ...s, scores, last: { teller: t, target: s.target!, clues: s.clues, marks: s.shown, gained }, phase: 'reveal', phaseEnd: now + REVEAL_MS, marks: {}, marked: [], ready: [] };
}

/** Closes the open guess and goes on to the second clue or the answer. */
function endGuess(s: RenkState, now: number): RenkState {
  const t: RenkState = { ...s, shown: [...s.shown, s.marks ?? {}], marks: {}, marked: [], ready: [] };
  if (s.stage + 1 < LEVELS[s.level].clues) return { ...t, stage: s.stage + 1, phase: 'clue', phaseEnd: clueEnd(s, now) };
  return reveal(t, now);
}

function next(s: RenkState, now: number): RenkState {
  let turn = s.turn + 1;
  while (turn < s.tellers.length && s.gone.includes(s.tellers[turn])) turn++;
  if (turn >= s.tellers.length) return { ...s, phase: 'over', phaseEnd: 0 };
  return begin({ ...s, turn }, now);
}

/** Who still has to answer in this phase. */
const missing = (s: RenkState) => (s.phase === 'clue' ? [teller(s)] : (s.phase === 'guess' ? guessers(s) : active(s)).filter((p) => !s.ready.includes(p)));
const clueEnd = (s: RenkState, now: number) => now + (s.asleep.includes(teller(s)) ? NAP_WRITE_MS : CLUE_MS);

function advance(s: RenkState, now: number): RenkState {
  if (s.phase === 'guess' && s.marks && guessers(s).every((p) => s.ready.includes(p))) return endGuess(s, now);
  if (s.phase === 'reveal' && active(s).every((p) => s.ready.includes(p))) return next(s, now);
  return s.phase === 'clue' ? s : { ...s, phaseEnd: napEnd(s.phaseEnd, now, missing(s), s.asleep) };
}

export function act(was: RenkState, by: PlayerId, a: RenkAction, now = 0): RenkState | null {
  if (!a || was.target === null || !was.marks || !active(was).includes(by)) return null;
  const s = { ...was, marks: was.marks, asleep: wake(was.asleep, by) };
  if (a.t === 'clue') {
    if (s.phase !== 'clue' || by !== teller(s) || typeof a.text !== 'string' || clueProblem(a.text, s.stage)) return null;
    return { ...s, clues: [...s.clues, cleanText(a.text, CLUE_LEN)], phase: 'guess', phaseEnd: now + GUESS_MS };
  }
  if (a.n !== askNo(s)) return null;
  if (a.t === 'mark') {
    const { w, h } = LEVELS[s.level];
    if (s.phase !== 'guess' || by === teller(s) || s.ready.includes(by) || !Number.isInteger(a.c) || a.c < 0 || a.c >= w * h) return null;
    return { ...s, marks: { ...s.marks, [by]: a.c }, marked: s.marked.includes(by) ? s.marked : [...s.marked, by] };
  }
  if (a.t === 'ready') {
    if (s.ready.includes(by) || (s.phase !== 'reveal' && !(s.phase === 'guess' && by in s.marks))) return null;
    return advance({ ...s, ready: [...s.ready, by] }, now);
  }
  return null;
}

export function tick(was: RenkState, now: number): RenkState {
  if (was.phase === 'over') return was;
  if (!was.phaseEnd) return { ...was, phaseEnd: now + CLUE_MS };
  if (now < was.phaseEnd) return was;
  const s = was.phase === 'reveal' ? was : { ...was, asleep: sleep(was.asleep, was.phase === 'clue' ? [teller(was)] : guessers(was).filter((p) => !was.marked.includes(p))) };
  if (s.phase === 'clue') return reveal(s, now);
  return s.phase === 'guess' ? endGuess(s, now) : next(s, now);
}

export function drop(s: RenkState, id: PlayerId, now: number): RenkState {
  if (s.gone.includes(id) || !s.players.includes(id)) return s;
  const not = (p: PlayerId) => p !== id;
  const t: RenkState = { ...s, gone: [...s.gone, id], ready: s.ready.filter(not), marked: s.marked.filter(not) };
  if (t.phase === 'over') return t;
  if (active(t).length < 2) return { ...t, phase: 'over', phaseEnd: 0 };
  if (t.phase === 'clue' && teller(t) === id) return next(t, now);
  return advance(t, now);
}

export function result(s: RenkState): GameResult | null {
  return s.phase === 'over' ? rankByScore(active(s), s.scores, s.gone) : null;
}

export const publicView = (s: RenkState): RenkState => ({ ...s, target: null, marks: null });

export interface RenkSecret {
  target: number | null;
  mark: number | null;
}
export function privateView(s: RenkState, id: PlayerId): RenkSecret | null {
  const target = id === teller(s) && s.phase !== 'over' ? s.target : null;
  const mark = s.phase === 'guess' ? (s.marks?.[id] ?? null) : null;
  return target === null && mark === null ? null : { target, mark };
}

/** The colour left with the old host: the same player describes a new one. */
export function restore(pub: RenkState): RenkState {
  if (pub.target !== null) return pub;
  if (pub.phase === 'clue' || pub.phase === 'guess') return begin(pub, 0);
  return { ...pub, target: pub.last?.target ?? 0, marks: {} };
}
