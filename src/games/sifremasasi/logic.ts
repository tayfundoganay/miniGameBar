import { preferFresh, remember } from '../../core/recent';
import { createRng, secretSeed, shuffle, type Rng } from '../../core/rng';
import { splitAlternate, teamOf, teamResult } from '../../core/teams';
import { cleanText, fold } from '../../core/text';
import type { GameResult, PlayerId } from '../../core/types';
import { NAP_WRITE_MS, sleep, wake } from '../parti/asleep';
import { WORDS } from './words';

/**
 * Şifre Masası: a table of words, two teams. Only the captains know which
 * words belong to whom. A captain gives one word and a number; the team turns
 * over the words it thinks are meant. Turn over all of yours first, and stay
 * away from the bomb.
 */

export const LEVELS = [
  { size: 20, first: 7, bombs: 0, clueMs: 100_000, guessMs: 80_000 },
  { size: 25, first: 9, bombs: 1, clueMs: 90_000, guessMs: 75_000 },
  { size: 25, first: 9, bombs: 3, clueMs: 70_000, guessMs: 60_000 },
];
/** Turns of both teams together; then the team with fewer words left wins. */
export const MAX_TURNS = 16;
export const CLUE_LEN = 24;
/** Extra time after every right word. */
export const BONUS_MS = 15_000;

export const NEUTRAL = 2;
export const BOMB = 3;
/** 0 / 1: that team's word. */
export type Kind = 0 | 1 | 2 | 3;
/** Pointing at "enough" instead of a word. */
export const STOP = -1;

export interface Clue {
  team: number;
  word: string;
  n: number;
  /** Words turned over after this clue. */
  hits: number[];
}

export interface MasaState {
  level: number;
  teams: PlayerId[][];
  captains: [PlayerId, PlayerId];
  gone: PlayerId[];
  /** Players who let the clock run out: their team decides without them. */
  asleep: PlayerId[];
  words: string[];
  /** Null in the public copy until the game is over. */
  key: Kind[] | null;
  open: (Kind | null)[];
  left: [number, number];
  goal: [number, number];
  turn: 0 | 1;
  turns: number;
  phase: 'clue' | 'guess' | 'over';
  phaseEnd: number;
  /** Words the team may still turn over. */
  tries: number;
  /** What each guesser points at (open to all). */
  points: Record<PlayerId, number>;
  clues: Clue[];
  winner: 0 | 1 | null;
  why: 'hepsi' | 'bomba' | 'sure' | 'ayrildi' | null;
  /** Counts steps; actions name it. */
  step: number;
}

export type MasaAction = { t: 'clue'; word: string; n: number; s: number } | { t: 'point'; i: number; s: number };

export const stay = (s: MasaState, t: number) => s.teams[t].filter((p) => !s.gone.includes(p));
export const guessers = (s: MasaState, t: number = s.turn) => stay(s, t).filter((p) => p !== s.captains[t]);
/** How many guessers must point at the same word: more than half of those awake. */
export const needed = (s: MasaState) => Math.floor(Math.max(1, guessers(s).filter((p) => !s.asleep.includes(p)).length) / 2) + 1;

function makeKey(level: number, first: 0 | 1): Kind[] {
  const { size, first: n, bombs } = LEVELS[level];
  const key: Kind[] = [...Array<Kind>(n).fill(first), ...Array<Kind>(n - 1).fill((1 - first) as Kind), ...Array<Kind>(bombs).fill(BOMB)];
  while (key.length < size) key.push(NEUTRAL);
  return shuffle(createRng(secretSeed()), key);
}

export function initTeams(teams: PlayerId[][], rng: Rng, level = 1, now = 0): MasaState {
  const lvl = LEVELS[level] ? level : 1;
  const { size, first: n } = LEVELS[lvl];
  const turn = (rng() < 0.5 ? 0 : 1) as 0 | 1;
  const words = preferFresh('sifremasasi', shuffle(createRng(secretSeed()), WORDS), (w) => w).slice(0, size);
  remember('sifremasasi', words);
  const goal: [number, number] = turn === 0 ? [n, n - 1] : [n - 1, n];
  return {
    level: lvl,
    teams: teams.map((t) => t.slice()),
    captains: teams.map((t) => t[Math.floor(rng() * t.length)]) as [PlayerId, PlayerId],
    gone: [],
    asleep: [],
    words: shuffle(rng, words),
    key: makeKey(lvl, turn),
    open: Array(size).fill(null),
    left: goal.slice() as [number, number],
    goal,
    turn,
    turns: 1,
    phase: 'clue',
    phaseEnd: now ? now + LEVELS[lvl].clueMs : 0,
    tries: 0,
    points: {},
    clues: [],
    winner: null,
    why: null,
    step: 0,
  };
}

export const init = (players: PlayerId[], rng: Rng, level = 1, now = 0) => initTeams(splitAlternate(players), rng, level, now);

/** Why a clue is not allowed, or null. `words` are the ones still face down. */
export function clueProblem(word: string, words: string[]): string | null {
  const w = cleanText(word, CLUE_LEN);
  if (!w) return 'Bir ipucu yaz.';
  if (w.includes(' ')) return 'İpucu tek kelime olmalı.';
  if (!/\p{L}/u.test(w)) return 'İpucu bir kelime olmalı.';
  const f = fold(w);
  const clash = words.find((x) => {
    const g = fold(x);
    // Short words sit inside many others by chance ("ay" in "saray"), so only whole matches count for them.
    return f === g || (g.length >= 4 && f.startsWith(g)) || (f.length >= 4 && g.startsWith(f));
  });
  return clash ? `Masadaki “${clash}” kelimesine çok benziyor.` : null;
}

export const faceDown = (s: MasaState) => s.words.filter((_, i) => s.open[i] === null);

function end(s: MasaState, winner: 0 | 1 | null, why: MasaState['why']): MasaState {
  return { ...s, phase: 'over', phaseEnd: 0, winner, why, points: {}, step: s.step + 1 };
}

const clueMs = (s: MasaState, t: number) => (s.asleep.includes(s.captains[t]) ? NAP_WRITE_MS : LEVELS[s.level].clueMs);

function pass(s: MasaState, now: number): MasaState {
  if (s.turns >= MAX_TURNS) return end(s, s.left[0] === s.left[1] ? null : s.left[0] < s.left[1] ? 0 : 1, 'sure');
  return { ...s, turn: (1 - s.turn) as 0 | 1, turns: s.turns + 1, phase: 'clue', phaseEnd: now + clueMs(s, 1 - s.turn), tries: 0, points: {}, step: s.step + 1 };
}

function turnOver(s: MasaState, i: number, now: number): MasaState {
  const kind = s.key![i];
  const open = s.open.map((k, j) => (j === i ? kind : k));
  const clues = s.clues.map((c, j) => (j === s.clues.length - 1 ? { ...c, hits: [...c.hits, i] } : c));
  const left = s.left.slice() as [number, number];
  if (kind === 0 || kind === 1) left[kind]--;
  const t: MasaState = { ...s, open, clues, left, points: {}, step: s.step + 1 };
  if (kind === BOMB) return end(t, (1 - s.turn) as 0 | 1, 'bomba');
  if (left[0] === 0 || left[1] === 0) return end(t, left[0] === 0 ? 0 : 1, 'hepsi');
  if (kind !== s.turn || s.tries <= 1) return pass(t, now);
  return { ...t, tries: s.tries - 1, phaseEnd: s.phaseEnd + BONUS_MS };
}

/** Acts on what the guessers point at once enough of them agree. */
function settle(s: MasaState, now: number): MasaState {
  if (s.phase !== 'guess' || !s.key) return s;
  const who = guessers(s);
  const tally = new Map<number, number>();
  for (const p of who) if (p in s.points) tally.set(s.points[p], (tally.get(s.points[p]) ?? 0) + 1);
  const hit = [...tally].find(([, n]) => n >= needed(s));
  if (!hit) return s;
  return hit[0] === STOP ? pass(s, now) : turnOver(s, hit[0], now);
}

export function act(was: MasaState, by: PlayerId, a: MasaAction, now = 0): MasaState | null {
  if (!a || !was.key || a.s !== was.step || was.gone.includes(by) || teamOf(was.teams, by) !== was.turn) return null;
  const s = { ...was, asleep: wake(was.asleep, by) };
  if (a.t === 'clue') {
    if (s.phase !== 'clue' || by !== s.captains[s.turn] || typeof a.word !== 'string' || !Number.isInteger(a.n) || a.n < 1 || a.n > 9 || clueProblem(a.word, faceDown(s))) return null;
    const clue: Clue = { team: s.turn, word: cleanText(a.word, CLUE_LEN), n: a.n, hits: [] };
    // One extra, to catch up on an earlier clue.
    return { ...s, clues: [...s.clues, clue], tries: a.n + 1, phase: 'guess', phaseEnd: now + LEVELS[s.level].guessMs, points: {}, step: s.step + 1 };
  }
  if (a.t === 'point') {
    if (s.phase !== 'guess' || by === s.captains[s.turn] || !Number.isInteger(a.i)) return null;
    if (a.i === STOP ? !s.clues[s.clues.length - 1].hits.length : s.open[a.i] !== null) return null;
    const points = { ...s.points };
    if (points[by] === a.i) delete points[by];
    else points[by] = a.i;
    return settle({ ...s, points }, now);
  }
  return null;
}

/** The captain said nothing. The second time in a row a teammate who is awake takes the key. */
function noClue(s: MasaState, now: number): MasaState {
  const captain = s.captains[s.turn];
  const heir = s.asleep.includes(captain) ? guessers(s).find((p) => !s.asleep.includes(p)) : undefined;
  if (!heir) return pass({ ...s, asleep: sleep(s.asleep, [captain]) }, now);
  const captains = s.captains.slice() as [PlayerId, PlayerId];
  captains[s.turn] = heir;
  return pass({ ...s, captains }, now);
}

/** Time is up while guessing: whoever points at nothing no longer counts, which may settle it. */
function noWord(s: MasaState, now: number): MasaState {
  const idle = guessers(s).filter((p) => !(p in s.points));
  // After a right word the whole team may be done on purpose.
  const calm = idle.length === guessers(s).length && s.clues[s.clues.length - 1].hits.length > 0;
  const t = calm ? s : { ...s, asleep: sleep(s.asleep, idle) };
  const done = settle(t, now);
  return done === t ? pass(t, now) : done;
}

export function tick(s: MasaState, now: number): MasaState {
  if (s.phase === 'over') return s;
  if (!s.phaseEnd) return { ...s, phaseEnd: now + LEVELS[s.level].clueMs };
  if (now < s.phaseEnd) return s;
  return s.phase === 'clue' ? noClue(s, now) : noWord(s, now);
}

export function drop(s: MasaState, id: PlayerId, now: number): MasaState {
  const t = teamOf(s.teams, id);
  if (t < 0 || s.gone.includes(id)) return s;
  const points = { ...s.points };
  delete points[id];
  let n: MasaState = { ...s, gone: [...s.gone, id], points };
  if (n.phase === 'over') return n;
  if (stay(n, t).length < 2) return end(n, (1 - t) as 0 | 1, 'ayrildi');
  if (n.captains[t] === id) {
    // Somebody else has to look at the key.
    const captains = n.captains.slice() as [PlayerId, PlayerId];
    captains[t] = stay(n, t)[0];
    const { [captains[t]]: _, ...rest } = n.points;
    n = { ...n, captains, points: rest };
  }
  return settle(n, now);
}

export function result(s: MasaState): GameResult | null {
  if (s.phase !== 'over') return null;
  const score = [0, 1].map((t) => s.goal[t] - s.left[t]) as [number, number];
  // A bomb or walk-over beats any word count; without it the shares are uneven by one word.
  if (s.winner !== null) score[s.winner] = Math.max(score[s.winner], score[1 - s.winner] + 1);
  else score[0] = score[1] = Math.max(...score);
  const r = teamResult(s.teams, score, s.gone, 'kelime');
  const why = s.why === 'bomba' ? ' 💣 Rakip bombaya bastı!' : s.why === 'ayrildi' ? ' Rakip takım dağıldı.' : '';
  return { ...r, summary: `${r.summary}${why}` };
}

export const publicView = (s: MasaState): MasaState => (s.phase === 'over' ? s : { ...s, key: null });
export const privateView = (s: MasaState, id: PlayerId): Kind[] | null => (s.captains.includes(id) && s.phase !== 'over' ? s.key : null);

/** The key left with the old host: the words still face down are dealt again, as many for each side as before. */
export function restore(pub: MasaState): MasaState {
  if (pub.key) return pub;
  const { size, bombs } = LEVELS[pub.level];
  const free = pub.open.filter((k) => k === null).length;
  const rest: Kind[] = [...Array<Kind>(pub.left[0]).fill(0), ...Array<Kind>(pub.left[1]).fill(1), ...Array<Kind>(bombs).fill(BOMB)];
  while (rest.length < free) rest.push(NEUTRAL);
  const mix = shuffle(createRng(secretSeed()), rest);
  const key = Array.from({ length: size }, (_, i) => pub.open[i] ?? mix.pop()!) as Kind[];
  // A clue for the old key means nothing now.
  return { ...pub, key, phase: 'clue', phaseEnd: 0, points: {}, tries: 0, step: pub.step + 1, clues: pub.phase === 'guess' ? pub.clues.slice(0, -1) : pub.clues };
}
