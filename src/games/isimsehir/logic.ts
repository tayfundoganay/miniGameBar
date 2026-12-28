import { createRng, secretSeed, shuffle } from '../../core/rng';
import { cleanText, fold, normalize } from '../../core/text';
import type { GameResult, PlayerId } from '../../core/types';
import { sameAnswer } from './match';

/**
 * İsim Şehir: a letter is drawn, everyone writes one word per category that
 * starts with it. The first player to fill every box can shout "Dur!": the
 * others get a few more seconds. Then all answers are shown and players can
 * object to answers they think are wrong; an answer most others object to
 * scores nothing. The review has no fixed clock: it ends when everyone is
 * ready, or a short countdown after more than half are ready.
 *
 * Points per category: only valid answer 20, a unique answer 10, an answer
 * someone else also wrote 5. Spelling variants (Irak / Iraq) are the same
 * answer, see match.ts.
 *
 * Answers are host-only while writing (each player gets their own back via
 * `privateView`) and become public at the review.
 */

export const MIN_PLAYERS = 3;
export const STOP_MS = 5_000;
/** Review countdown, started once more than half of the players are ready. */
export const REVIEW_MS = 15_000;
export const SCORE_MS = 8_000;
export const MAX_ANSWER = 30;
export const PTS = { alone: 20, unique: 10, shared: 5 };

export const CATEGORIES = ['İsim', 'Şehir', 'Hayvan', 'Eşya', 'Bitki', 'Ülke', 'Meslek'] as const;
/** Categories, rounds and writing time per level. */
export const LEVELS = [
  { cats: 4, rounds: 3, writeMs: 75_000, letters: 'ABCDEGHKLMNOPRSTY' },
  { cats: 5, rounds: 4, writeMs: 75_000, letters: 'ABCÇDEFGHIİKLMNOÖPRSŞTUÜVYZ' },
  { cats: 7, rounds: 4, writeMs: 90_000, letters: 'ABCÇDEFGHIİKLMNOÖPRSŞTUÜVYZ' },
] as const;

export type Phase = 'write' | 'review' | 'score' | 'over';

export type IsimAction =
  | { t: 'answers'; list: string[] }
  | { t: 'stop' }
  | { t: 'veto'; p: PlayerId; c: number }
  | { t: 'ready' };

export interface IsimState {
  level: number;
  order: PlayerId[];
  gone: PlayerId[];
  cats: string[];
  rounds: number;
  round: number;
  letter: string;
  used: string[];
  phase: Phase;
  phaseEnd: number;
  stoppedBy: PlayerId | null;
  /** How many boxes each player filled (public while writing). */
  filled: Record<PlayerId, number>;
  /** Host only while writing; public from the review on. */
  answers: Record<PlayerId, string[]>;
  /** Review: objections, key `${player}:${category}` → objectors. */
  vetoes: Record<string, PlayerId[]>;
  ready: PlayerId[];
  /** Points of the last round per player and category. */
  gains: Record<PlayerId, number[]>;
  scores: Record<PlayerId, number>;
  seed: number;
  epoch: number;
}

export const active = (s: IsimState) => s.order.filter((p) => !s.gone.includes(p));
export const vetoKey = (p: PlayerId, c: number) => `${p}:${c}`;

function drawLetter(s: IsimState): string {
  const pool = [...LEVELS[s.level].letters].filter((l) => !s.used.includes(l));
  const rng = createRng((s.seed ^ Math.imul(s.round + 1, 0x9e3779b1) ^ Math.imul(s.epoch + 1, 0x85ebca6b)) >>> 0);
  return shuffle(rng, pool.length ? pool : [...LEVELS[s.level].letters])[0];
}

function startRound(s: IsimState, round: number, now: number): IsimState {
  if (round >= s.rounds || active(s).length < 2) return { ...s, round: Math.min(round, s.rounds), phase: 'over', phaseEnd: 0 };
  const base = { ...s, round };
  const letter = drawLetter(base);
  return {
    ...base,
    letter,
    used: [...s.used, letter],
    phase: 'write',
    phaseEnd: now ? now + LEVELS[s.level].writeMs : 0,
    stoppedBy: null,
    filled: {},
    answers: {},
    vetoes: {},
    ready: [],
    gains: {},
  };
}

export function init(players: PlayerId[], _rng: unknown, level = 1, now = 0, seed = secretSeed()): IsimState {
  const lvl = Math.max(0, Math.min(2, Math.round(level) || 0));
  return startRound(
    {
      level: lvl,
      order: players.slice(),
      gone: [],
      cats: CATEGORIES.slice(0, LEVELS[lvl].cats),
      rounds: LEVELS[lvl].rounds,
      round: 0,
      letter: '',
      used: [],
      phase: 'write',
      phaseEnd: 0,
      stoppedBy: null,
      filled: {},
      answers: {},
      vetoes: {},
      ready: [],
      gains: {},
      scores: Object.fromEntries(players.map((p) => [p, 0])),
      seed,
      epoch: 0,
    },
    0,
    now,
  );
}

/** Does `word` start with `letter`? Lenient about Turkish letters typed without dots or cedillas. */
export function startsWith(word: string, letter: string): boolean {
  const w = normalize(word);
  if (w.length < 2) return false;
  const l = letter.toLocaleLowerCase('tr');
  return w[0] === l || fold(w[0]) === fold(l);
}

/** Answers that pass the automatic check (right letter, at least two letters). */
export function autoValid(s: IsimState, p: PlayerId, c: number): boolean {
  const a = s.answers[p]?.[c] ?? '';
  return startsWith(a, s.letter);
}

/** More than half of the other players objected. */
export function vetoed(s: IsimState, p: PlayerId, c: number): boolean {
  const others = active(s).filter((q) => q !== p).length;
  const n = (s.vetoes[vetoKey(p, c)] ?? []).filter((q) => active(s).includes(q)).length;
  return others > 0 && n * 2 > others;
}

export const valid = (s: IsimState, p: PlayerId, c: number) => autoValid(s, p, c) && !vetoed(s, p, c);

/** Other players whose valid answer in the category is the same word, whatever the spelling. */
export function sameAs(s: IsimState, p: PlayerId, c: number): PlayerId[] {
  if (!valid(s, p, c)) return [];
  return active(s).filter((q) => q !== p && valid(s, q, c) && sameAnswer(s.answers[p][c], s.answers[q][c], s.cats[c]));
}

/** Points per player and category for the current answers and objections. */
export function roundPoints(s: IsimState): Record<PlayerId, number[]> {
  const out: Record<PlayerId, number[]> = {};
  const players = active(s);
  for (const p of players) out[p] = s.cats.map(() => 0);
  s.cats.forEach((_, c) => {
    const ok = players.filter((p) => valid(s, p, c));
    for (const p of ok) out[p][c] = ok.length === 1 ? PTS.alone : sameAs(s, p, c).length ? PTS.shared : PTS.unique;
  });
  return out;
}

function toReview(s: IsimState): IsimState {
  const answers = Object.fromEntries(s.order.map((p) => [p, s.cats.map((_, c) => s.answers[p]?.[c] ?? '')]));
  return { ...s, answers, phase: 'review', phaseEnd: 0, vetoes: {}, ready: [] };
}

/** More than half of the players still in the game are ready. */
export function majorityReady(s: IsimState): boolean {
  const alive = active(s);
  return s.ready.filter((p) => alive.includes(p)).length * 2 > alive.length;
}

/**
 * Review clock: no countdown until a majority is ready, then REVIEW_MS. An
 * already running countdown is kept; it stops if the majority is lost.
 */
function reviewClock(s: IsimState, now: number): IsimState {
  if (!majorityReady(s)) return s.phaseEnd ? { ...s, phaseEnd: 0 } : s;
  return s.phaseEnd ? s : { ...s, phaseEnd: now + REVIEW_MS };
}

function toScore(s: IsimState, now: number): IsimState {
  const gains = roundPoints(s);
  const scores = { ...s.scores };
  for (const [p, list] of Object.entries(gains)) scores[p] += list.reduce((a, b) => a + b, 0);
  return { ...s, gains, scores, phase: 'score', phaseEnd: now + SCORE_MS, ready: [] };
}

const filledCount = (list: string[]) => list.filter((a) => a.trim().length > 0).length;

export function act(s: IsimState, id: PlayerId, a: IsimAction, now = 0): IsimState | null {
  if (!a || typeof a !== 'object' || !s.order.includes(id) || s.gone.includes(id) || s.phase === 'over') return null;
  if (a.t === 'answers') {
    if (s.phase !== 'write' || !Array.isArray(a.list)) return null;
    const list = s.cats.map((_, c) => cleanText(a.list[c], MAX_ANSWER));
    const old = s.answers[id];
    if (old && old.every((x, i) => x === list[i])) return null;
    return { ...s, answers: { ...s.answers, [id]: list }, filled: { ...s.filled, [id]: filledCount(list) } };
  }
  if (a.t === 'stop') {
    if (s.phase !== 'write' || s.stoppedBy) return null;
    const mine = s.answers[id] ?? [];
    if (filledCount(mine) < s.cats.length) return null;
    return { ...s, stoppedBy: id, phaseEnd: Math.min(s.phaseEnd || now + STOP_MS, now + STOP_MS) };
  }
  if (a.t === 'veto') {
    if (s.phase !== 'review' || a.p === id || !active(s).includes(a.p) || !Number.isInteger(a.c) || a.c < 0 || a.c >= s.cats.length) return null;
    if (!autoValid(s, a.p, a.c)) return null;
    const k = vetoKey(a.p, a.c);
    const list = s.vetoes[k] ?? [];
    const next = list.includes(id) ? list.filter((q) => q !== id) : [...list, id];
    return { ...s, vetoes: { ...s.vetoes, [k]: next } };
  }
  if (a.t === 'ready') {
    if ((s.phase !== 'review' && s.phase !== 'score') || s.ready.includes(id)) return null;
    const ready = [...s.ready, id];
    const t = { ...s, ready };
    if (!active(s).every((p) => ready.includes(p))) return s.phase === 'review' ? reviewClock(t, now) : t;
    return s.phase === 'review' ? toScore(t, now) : startRound(t, s.round + 1, now);
  }
  return null;
}

export function tick(s: IsimState, now: number): IsimState {
  if (s.phase === 'over') return s;
  if (s.phase === 'review' && !s.phaseEnd) return reviewClock(s, now);
  if (!s.phaseEnd) {
    const len = s.phase === 'write' ? LEVELS[s.level].writeMs : SCORE_MS;
    return { ...s, phaseEnd: now + len };
  }
  if (now < s.phaseEnd) return s;
  if (s.phase === 'write') return toReview(s);
  if (s.phase === 'review') return toScore(s, now);
  return startRound(s, s.round + 1, now);
}

export function drop(s: IsimState, id: PlayerId, now: number): IsimState {
  if (s.gone.includes(id) || !s.order.includes(id)) return s;
  const t: IsimState = { ...s, gone: [...s.gone, id], ready: s.ready.filter((p) => p !== id) };
  if (t.phase === 'over') return t;
  if (active(t).length < 2) return { ...t, phase: 'over', phaseEnd: 0 };
  if ((t.phase === 'review' || t.phase === 'score') && active(t).every((p) => t.ready.includes(p))) {
    return t.phase === 'review' ? toScore(t, now) : startRound(t, t.round + 1, now);
  }
  return t.phase === 'review' ? reviewClock(t, now) : t;
}

export function result(s: IsimState): GameResult | null {
  if (s.phase !== 'over') return null;
  const stayed = active(s).sort((a, b) => s.scores[b] - s.scores[a]);
  const ranking: PlayerId[][] = [];
  for (const id of stayed) {
    const last = ranking[ranking.length - 1];
    if (last && s.scores[last[0]] === s.scores[id]) last.push(id);
    else ranking.push([id]);
  }
  if (s.gone.length) ranking.push(s.gone.slice());
  const top = stayed[0];
  return {
    ranking,
    scores: Object.fromEntries(stayed.map((p) => [p, s.scores[p]])),
    summary: top === undefined ? undefined : `En yüksek puan: ${s.scores[top]}`,
  };
}

// ---------- Hidden info ----------

export function publicView(s: IsimState): IsimState {
  return { ...s, answers: s.phase === 'write' ? {} : s.answers, seed: 0 };
}

export function privateView(s: IsimState, id: PlayerId): { answers: string[] } | null {
  if (s.phase !== 'write') return null;
  return { answers: s.answers[id] ?? [] };
}

/** A new host does not know the answers being written: the round starts over with a new letter. */
export function restore(pub: IsimState, seed = secretSeed()): IsimState {
  const s: IsimState = { ...pub, seed, epoch: pub.epoch + 1 };
  if (s.phase !== 'write') return { ...s, phaseEnd: 0 };
  return startRound({ ...s, used: s.used.filter((l) => l !== s.letter) }, s.round, 0);
}
