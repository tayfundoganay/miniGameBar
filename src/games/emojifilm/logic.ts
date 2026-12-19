import { createRng, secretSeed, shuffle, type Rng } from '../../core/rng';
import { rankByScore } from '../../core/ranking';
import { cleanText, editDistance, fold } from '../../core/text';
import type { GameResult, PlayerId } from '../../core/types';
import { preferFresh, remember } from '../../core/recent';
import { CATEGORIES, LEVEL_CATEGORIES } from './titles';

/**
 * Emoji Film: the storyteller gets a secret film, series, song or saying and
 * may only use emojis. Everyone else types guesses. Fast guessers and the
 * storyteller both score. The secret lives on the host (`secret`), the
 * storyteller learns it through `privateView`.
 */

export const MIN_PLAYERS = 3;
export const CHOOSE_MS = 15_000;
export const REVEAL_MS = 6_000;
export const PLAY_MS = [90_000, 80_000, 75_000];
export const MAX_EMOJIS = 14;
export const MAX_TEXT = 60;
export const MAX_LINES = 40;
/** Points for the 1st, 2nd and later correct guessers. */
export const GUESS_POINTS = [4, 3, 2];

export interface Line {
  n: number;
  by: PlayerId | null;
  text: string;
  kind: 'guess' | 'close' | 'hit' | 'info';
}

export type Phase = 'choose' | 'play' | 'reveal' | 'over';

export interface Choice {
  title: string;
  cat: number;
}

export interface EmojiSecret {
  seed: number;
  choices: Choice[];
  title: string | null;
}

export interface EmojiState {
  level: number;
  order: PlayerId[];
  gone: PlayerId[];
  turn: number;
  teller: PlayerId;
  phase: Phase;
  phaseEnd: number;
  secret: EmojiSecret | null;
  /** Public hints: category and word count of the title being told. */
  cat: number;
  words: number;
  emojis: string[];
  lines: Line[];
  lineN: number;
  guessed: PlayerId[];
  gains: Record<PlayerId, number>;
  scores: Record<PlayerId, number>;
  /** Title of the last finished turn (public once revealed). */
  answer: string | null;
  used: string[];
}

export type EmojiAction =
  | { t: 'pick'; i: number }
  | { t: 'emoji'; e: string }
  | { t: 'undo' }
  | { t: 'clear' }
  | { t: 'say'; text: string };

export const active = (s: EmojiState) => s.order.filter((p) => !s.gone.includes(p));
const guessers = (s: EmojiState) => active(s).filter((p) => p !== s.teller);

function line(s: EmojiState, by: PlayerId | null, text: string, kind: Line['kind']) {
  const n = s.lineN + 1;
  return { lineN: n, lines: [...s.lines, { n, by, text, kind }].slice(-MAX_LINES) };
}

function choicesFor(s: EmojiState, seed: number): Choice[] {
  const rng = createRng(seed);
  const cats = LEVEL_CATEGORIES[s.level] ?? LEVEL_CATEGORIES[1];
  const out: Choice[] = [];
  for (const cat of shuffle(rng, [...cats, ...cats, ...cats]).slice(0, 3)) {
    const pool = CATEGORIES[cat].list.filter((t) => !s.used.includes(t) && !out.some((o) => o.title === t));
    out.push({ title: preferFresh('emojifilm', shuffle(rng, pool), (t) => t)[0] ?? CATEGORIES[cat].list[0], cat });
  }
  return out;
}

function startTurn(s: EmojiState, turn: number, now: number): EmojiState {
  const players = active(s);
  if (turn >= s.order.length || players.length < 2) return { ...s, phase: 'over', phaseEnd: 0 };
  const teller = s.order[turn];
  if (s.gone.includes(teller)) return startTurn(s, turn + 1, now);
  const seed = ((s.secret?.seed ?? secretSeed()) * 1103515245 + turn + 12345) >>> 0;
  const base: EmojiState = { ...s, turn, teller, phase: 'choose', phaseEnd: now ? now + CHOOSE_MS : 0, emojis: [], guessed: [], gains: {}, cat: -1, words: 0 };
  return { ...base, secret: { seed, choices: choicesFor(base, seed), title: null }, ...line(s, teller, 'anlatıcı oldu', 'info') };
}

export function init(players: PlayerId[], rng: Rng, level: number, now = 0): EmojiState {
  const lvl = Math.max(0, Math.min(2, level | 0));
  const s: EmojiState = {
    level: lvl,
    order: shuffle(rng, players),
    gone: [],
    turn: 0,
    teller: players[0],
    phase: 'choose',
    phaseEnd: 0,
    secret: { seed: secretSeed(), choices: [], title: null },
    cat: -1,
    words: 0,
    emojis: [],
    lines: [],
    lineN: 0,
    guessed: [],
    gains: {},
    scores: Object.fromEntries(players.map((p) => [p, 0])),
    answer: null,
    used: [],
  };
  return startTurn(s, 0, now);
}

function remembered(title: string): string {
  remember('emojifilm', [title]);
  return title;
}

function pickTitle(s: EmojiState, i: number, now: number): EmojiState {
  const c = s.secret?.choices[i] ?? s.secret?.choices[0];
  if (!c || !s.secret) return s;
  return {
    ...s,
    secret: { ...s.secret, title: remembered(c.title) },
    cat: c.cat,
    words: c.title.split(' ').length,
    used: [...s.used, c.title],
    phase: 'play',
    phaseEnd: now ? now + (PLAY_MS[s.level] ?? PLAY_MS[1]) : 0,
  };
}

function endTurn(s: EmojiState, now: number): EmojiState {
  const scores = { ...s.scores };
  for (const [p, n] of Object.entries(s.gains)) scores[p] = (scores[p] ?? 0) + n;
  const title = s.secret?.title ?? null;
  return { ...s, scores, answer: title, phase: 'reveal', phaseEnd: now + REVEAL_MS, ...line(s, null, `Cevap: ${title ?? '?'}`, 'info') };
}

/** Is a guess right? Turkish letters, case, spaces and punctuation do not matter; one typo is fine for long titles. */
export function checkGuess(guess: string, title: string): 'hit' | 'close' | 'miss' {
  const g = fold(guess);
  const t = fold(title);
  if (!g) return 'miss';
  if (g === t) return 'hit';
  const d = editDistance(g, t);
  if (t.length >= 6 && d <= 1) return 'hit';
  if (t.length >= 4 && d <= 2) return 'close';
  return 'miss';
}

const EMOJI_ONLY = /^[^\p{L}\p{N}\s]+$/u;
const KEYCAP = /^[0-9#*]\uFE0F?\u20E3$/u;

/** Accepts one emoji-ish token: no letters or digits (keycap numbers allowed). */
export function cleanEmoji(e: unknown): string | null {
  if (typeof e !== 'string') return null;
  const t = e.trim();
  if (!t || t.length > 16) return null;
  if (KEYCAP.test(t) || t === '🔟') return t;
  return EMOJI_ONLY.test(t) ? t : null;
}

export function act(s: EmojiState, by: PlayerId, a: EmojiAction, now = 0): EmojiState | null {
  if (!a || s.phase === 'over' || !active(s).includes(by)) return null;
  const isTeller = by === s.teller;
  switch (a.t) {
    case 'pick':
      if (s.phase !== 'choose' || !isTeller || !Number.isInteger(a.i) || a.i < 0 || a.i > 2) return null;
      return pickTitle(s, a.i, now);
    case 'emoji': {
      if (s.phase !== 'play' || !isTeller || s.emojis.length >= MAX_EMOJIS) return null;
      const e = cleanEmoji(a.e);
      return e ? { ...s, emojis: [...s.emojis, e] } : null;
    }
    case 'undo':
      if (s.phase !== 'play' || !isTeller || !s.emojis.length) return null;
      return { ...s, emojis: s.emojis.slice(0, -1) };
    case 'clear':
      if (s.phase !== 'play' || !isTeller || !s.emojis.length) return null;
      return { ...s, emojis: [] };
    case 'say': {
      const text = cleanText(a.text, MAX_TEXT);
      if (!text || isTeller || s.guessed.includes(by)) return null;
      if (s.phase !== 'play' || !s.secret?.title) return { ...s, ...line(s, by, text, 'guess') };
      const check = checkGuess(text, s.secret.title);
      if (check === 'close') return { ...s, ...line(s, by, '', 'close') };
      if (check === 'miss') return { ...s, ...line(s, by, text, 'guess') };
      const pts = GUESS_POINTS[Math.min(s.guessed.length, GUESS_POINTS.length - 1)];
      const gains = { ...s.gains, [by]: pts, [s.teller]: (s.gains[s.teller] ?? 0) + 2 };
      const next: EmojiState = { ...s, guessed: [...s.guessed, by], gains, ...line(s, by, '', 'hit') };
      return guessers(next).every((p) => next.guessed.includes(p)) ? endTurn(next, now) : next;
    }
  }
  return null;
}

export function tick(s: EmojiState, now: number): EmojiState {
  if (s.phase === 'over') return s;
  if (s.phaseEnd === 0) {
    const len = s.phase === 'choose' ? CHOOSE_MS : s.phase === 'play' ? (PLAY_MS[s.level] ?? PLAY_MS[1]) : REVEAL_MS;
    return { ...s, phaseEnd: now + len };
  }
  if (now < s.phaseEnd) return s;
  if (s.phase === 'choose') return pickTitle(s, 0, now);
  if (s.phase === 'play') return endTurn(s, now);
  return startTurn(s, s.turn + 1, now);
}

export function drop(s: EmojiState, id: PlayerId, now: number): EmojiState {
  if (s.gone.includes(id) || !s.order.includes(id)) return s;
  const next: EmojiState = { ...s, gone: [...s.gone, id], ...line(s, id, 'oyundan ayrıldı', 'info') };
  if (next.phase === 'over') return next;
  if (active(next).length < 2) return { ...next, phase: 'over', phaseEnd: 0 };
  if (id === next.teller && next.phase === 'choose') return startTurn(next, next.turn + 1, now);
  if (id === next.teller && next.phase === 'play') return endTurn(next, now);
  if (next.phase === 'play' && guessers(next).every((p) => next.guessed.includes(p))) return endTurn(next, now);
  return next;
}

export function result(s: EmojiState): GameResult | null {
  if (s.phase !== 'over') return null;
  return rankByScore(active(s), s.scores, s.gone);
}

export function publicView(s: EmojiState): EmojiState {
  return s.secret ? { ...s, secret: null } : s;
}

export function privateView(s: EmojiState, id: PlayerId): { choices?: Choice[]; title?: string } | null {
  if (!s.secret || id !== s.teller) return null;
  if (s.phase === 'choose') return { choices: s.secret.choices };
  if (s.phase === 'play' && s.secret.title) return { title: s.secret.title };
  return null;
}

/** A new host does not know the title: the storyteller starts the turn again. */
export function restore(pub: EmojiState): EmojiState {
  const s: EmojiState = { ...pub, secret: { seed: secretSeed(), choices: [], title: null } };
  if (s.phase === 'over') return s;
  if (s.phase === 'reveal') return { ...s, phaseEnd: 0 };
  return startTurn({ ...s, ...line(s, null, 'Bağlantı değişti, bu tur yeniden başlıyor.', 'info') }, s.turn, 0);
}
