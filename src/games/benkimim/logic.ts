import { rankByScore } from '../../core/ranking';
import { preferFresh, remember } from '../../core/recent';
import { createRng, secretSeed, shuffle, type Rng } from '../../core/rng';
import { cleanText, editDistance, fold } from '../../core/text';
import type { GameResult, PlayerId } from '../../core/types';
import { napEnd, sleep, wake } from '../parti/asleep';
import { POOLS, type Name } from './names';

/**
 * Ben Kimim?: everybody carries a name on their forehead that all others can
 * read. On your turn you ask yes/no questions about yourself, typed or aloud,
 * and the others answer with a tap. A yes lets you go on; guess who you are
 * in as few turns as possible.
 */

export const MIN_PLAYERS = 3;
export const MAX_PLAYERS = 8;
export const ASK_MS = 60_000;
/** Turn of somebody who let the last one run out. */
export const NAP_ASK_MS = 20_000;
export const ANSWER_MS = 15_000;
export const SAID_MS = 3_800;
/** Questions in one turn while the answers are yes. */
export const STREAK = 3;
/** Turns each player gets before the names are revealed. */
export const TURNS = 8;
export const FIRST = 100;
export const STEP = 10;
export const ASK_LEN = 100;

export type Answer = 'evet' | 'hayir' | 'kismen';
export const ANSWERS: Answer[] = ['evet', 'kismen', 'hayir'];

export interface Asked {
  q: string;
  r: Answer | null;
  /** True for a wrong guess. */
  guess?: boolean;
}

export interface KimimState {
  level: number;
  /** In turn order. */
  players: PlayerId[];
  gone: PlayerId[];
  /** Players who let the clock run out; nobody waits long for them. */
  asleep: PlayerId[];
  /** Null in the public copy. */
  names: Record<PlayerId, Name> | null;
  /** Names of players who are done (found, or gave up). */
  solved: Record<PlayerId, string>;
  /** Turns started so far. */
  turns: Record<PlayerId, number>;
  turn: PlayerId;
  phase: 'ask' | 'answer' | 'said' | 'over';
  phaseEnd: number;
  /** Counts steps; actions name it. */
  step: number;
  /** Questions asked in this turn. */
  streak: number;
  question: string;
  answers: Record<PlayerId, Answer>;
  /** What just happened, shown in `said`. */
  said: { kind: 'answer' | 'found' | 'wrong' | 'giveup' | 'silent'; text: string; r: Answer | null } | null;
  asked: Record<PlayerId, Asked[]>;
  scores: Record<PlayerId, number>;
}

export type KimimAction = { t: 'ask'; text: string; s: number } | { t: 'guess'; text: string; s: number } | { t: 'giveup'; s: number } | { t: 'answer'; a: Answer; s: number };

export const active = (s: KimimState) => s.players.filter((p) => !s.gone.includes(p));
export const open = (s: KimimState) => active(s).filter((p) => !(p in s.solved) && s.turns[p] <= TURNS);
export const pointsFor = (turns: number) => Math.max(20, FIRST - STEP * (turns - 1));

function draw(level: number, players: PlayerId[], not: string[] = []): Record<PlayerId, Name> {
  const pool = shuffle(createRng(secretSeed()), POOLS[level].filter((n) => !not.includes(n[0])));
  const list = preferFresh('benkimim', pool, (n) => n[0]).slice(0, players.length);
  remember('benkimim', list.map((n) => n[0]));
  return Object.fromEntries(players.map((p, i) => [p, list[i]]));
}

export function init(players: PlayerId[], rng: Rng, level = 1, now = 0): KimimState {
  const lvl = POOLS[level] ? level : 1;
  const order = shuffle(rng, players);
  const zero = Object.fromEntries(order.map((p) => [p, 0]));
  return {
    level: lvl,
    players: order,
    gone: [],
    asleep: [],
    names: draw(lvl, order),
    solved: {},
    turns: { ...zero, [order[0]]: 1 },
    turn: order[0],
    phase: 'ask',
    phaseEnd: now ? now + ASK_MS : 0,
    step: 0,
    streak: 0,
    question: '',
    answers: {},
    said: null,
    asked: Object.fromEntries(order.map((p) => [p, []])),
    scores: { ...zero },
  };
}

/** Does a typed guess name this person or thing? */
export function isRight(guess: string, name: Name): boolean {
  const g = fold(guess);
  return name.some((n) => {
    const f = fold(n.replace(/\(.*\)/, ''));
    if (g === f) return true;
    const slack = f.length >= 9 ? 2 : f.length >= 5 ? 1 : 0;
    return slack > 0 && editDistance(g, f) <= slack;
  });
}

function nextTurn(s: KimimState, now: number): KimimState {
  const i = s.players.indexOf(s.turn);
  for (let k = 1; k <= s.players.length; k++) {
    const p = s.players[(i + k) % s.players.length];
    if (s.gone.includes(p) || p in s.solved || s.turns[p] >= TURNS) continue;
    return { ...s, turn: p, turns: { ...s.turns, [p]: s.turns[p] + 1 }, phase: 'ask', phaseEnd: now + (s.asleep.includes(p) ? NAP_ASK_MS : ASK_MS), step: s.step + 1, streak: 0, question: '', answers: {}, said: null };
  }
  const rest = Object.fromEntries(s.players.filter((p) => !(p in s.solved)).map((p) => [p, s.names![p][0]]));
  return { ...s, solved: { ...s.solved, ...rest }, phase: 'over', phaseEnd: 0, step: s.step + 1, said: null };
}

const show = (s: KimimState, said: KimimState['said'], now: number): KimimState => ({ ...s, said, phase: 'said', phaseEnd: now + SAID_MS, step: s.step + 1 });
const note = (s: KimimState, a: Asked): KimimState => ({ ...s, asked: { ...s.asked, [s.turn]: [...s.asked[s.turn], a].slice(-16) } });

/** The answer most people gave; an even split counts as "kısmen". */
export function verdict(answers: Answer[]): Answer | null {
  if (!answers.length) return null;
  const n = (a: Answer) => answers.filter((x) => x === a).length;
  const [e, h, k] = [n('evet'), n('hayir'), n('kismen')];
  if (e > h && e >= k) return 'evet';
  return h > e && h >= k ? 'hayir' : 'kismen';
}

function close(s: KimimState, now: number): KimimState {
  const r = verdict(Object.values(s.answers));
  const t = r ? note(s, { q: s.question, r }) : s;
  return show(t, { kind: r ? 'answer' : 'silent', text: s.question, r }, now);
}

/** After an answer: a yes keeps the turn, up to the streak limit. */
function goOn(s: KimimState, now: number): KimimState {
  if (s.said?.kind === 'answer' && s.said.r !== 'hayir' && s.streak < STREAK && active(s).includes(s.turn))
    return { ...s, phase: 'ask', phaseEnd: now + ASK_MS, step: s.step + 1, question: '', answers: {}, said: null };
  return nextTurn(s, now);
}

const answerers = (s: KimimState) => active(s).filter((p) => p !== s.turn);

export function act(was: KimimState, by: PlayerId, a: KimimAction, now = 0): KimimState | null {
  if (!a || !was.names || a.s !== was.step || !active(was).includes(by)) return null;
  const s = { ...was, names: was.names, asleep: wake(was.asleep, by) };
  if (a.t === 'answer') {
    if (s.phase !== 'answer' || by === s.turn || !ANSWERS.includes(a.a)) return null;
    const t = { ...s, answers: { ...s.answers, [by]: a.a } };
    const missing = answerers(t).filter((p) => !t.answers[p]);
    return missing.length ? { ...t, phaseEnd: napEnd(t.phaseEnd, now, missing, t.asleep) } : close(t, now);
  }
  if (s.phase !== 'ask' || by !== s.turn) return null;
  if (a.t === 'ask') return { ...s, question: cleanText(a.text, ASK_LEN), answers: {}, streak: s.streak + 1, phase: 'answer', phaseEnd: now + ANSWER_MS, step: s.step + 1 };
  if (a.t === 'giveup') return show({ ...s, solved: { ...s.solved, [by]: s.names[by][0] } }, { kind: 'giveup', text: s.names[by][0], r: null }, now);
  if (a.t === 'guess') {
    const text = cleanText(a.text, 40);
    if (!text) return null;
    if (!isRight(text, s.names[by])) return show(note(s, { q: text, r: 'hayir', guess: true }), { kind: 'wrong', text, r: null }, now);
    const t = { ...s, solved: { ...s.solved, [by]: s.names[by][0] }, scores: { ...s.scores, [by]: pointsFor(s.turns[by]) } };
    return show(t, { kind: 'found', text: s.names[by][0], r: null }, now);
  }
  return null;
}

export function tick(was: KimimState, now: number): KimimState {
  if (was.phase === 'over') return was;
  if (!was.phaseEnd) return { ...was, phaseEnd: now + (was.phase === 'ask' ? ASK_MS : ANSWER_MS) };
  if (now < was.phaseEnd) return was;
  const missed = was.phase === 'ask' ? [was.turn] : was.phase === 'answer' ? answerers(was).filter((p) => !was.answers[p]) : [];
  const s = { ...was, asleep: sleep(was.asleep, missed) };
  return s.phase === 'ask' ? nextTurn(s, now) : s.phase === 'answer' ? close(s, now) : goOn(s, now);
}

export function drop(s: KimimState, id: PlayerId, now: number): KimimState {
  if (s.gone.includes(id) || !s.players.includes(id)) return s;
  const t: KimimState = { ...s, gone: [...s.gone, id], answers: Object.fromEntries(Object.entries(s.answers).filter(([p]) => p !== id)) };
  if (t.phase === 'over') return t;
  if (active(t).length < 2) return { ...t, phase: 'over', phaseEnd: 0, solved: { ...Object.fromEntries(t.players.map((p) => [p, t.names?.[p]?.[0] ?? t.solved[p] ?? '?'])) } };
  if (t.turn === id) return nextTurn(t, now);
  return t.phase === 'answer' && answerers(t).every((p) => t.answers[p]) ? close(t, now) : t;
}

export function result(s: KimimState): GameResult | null {
  if (s.phase !== 'over') return null;
  const live = active(s);
  const best = live.filter((p) => s.scores[p] > 0).sort((a, b) => s.turns[a] - s.turns[b])[0];
  return rankByScore(live, s.scores, s.gone, best ? `🤔 “${s.solved[best]}” olan, kendini ${s.turns[best]}. turunda buldu!` : 'Bu sefer kimse kendini bulamadı!');
}

export const publicView = (s: KimimState): KimimState => ({ ...s, names: null });

/** Everybody's name but your own. */
export function privateView(s: KimimState, id: PlayerId): Record<PlayerId, string> | null {
  if (!s.names || s.phase === 'over' || !s.players.includes(id)) return null;
  return Object.fromEntries(s.players.filter((p) => p !== id && !(p in s.solved)).map((p) => [p, s.names![p][0]]));
}

/** The names left with the old host: whoever has not found theirs gets a new one. */
export function restore(pub: KimimState): KimimState {
  if (pub.names) return pub;
  const names = draw(pub.level, pub.players, Object.values(pub.solved));
  if (pub.phase === 'over') return { ...pub, names };
  const asked = Object.fromEntries(pub.players.map((p) => [p, p in pub.solved ? pub.asked[p] : []]));
  const turns = Object.fromEntries(pub.players.map((p) => [p, p in pub.solved ? pub.turns[p] : p === pub.turn ? 1 : 0]));
  const s = { ...pub, names, asked, turns };
  return pub.phase === 'said' ? s : { ...s, phase: 'ask', phaseEnd: 0, step: s.step + 1, streak: 0, question: '', answers: {} };
}
