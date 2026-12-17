import { createRng, secretSeed, shuffle, type Rng } from '../../core/rng';
import type { GameResult, PlayerId } from '../../core/types';
import { EASY, HARD, MEDIUM } from './words';

/**
 * Karala Bul: one player draws a secret word, the others type guesses.
 * The host keeps the word (and the word choices) in `secret`; only the
 * drawer receives it through `privateView`. Strokes travel in the shared
 * state so a new host or a reloaded page sees the whole drawing.
 */

/** Drawing coordinates: 0..W by 0..H (4:3), whole numbers. */
export const W = 1000;
export const H = 750;
export const COLORS = [
  '#1b1b1f', '#ffffff', '#8a8f98', '#e53935', '#fb8c00', '#fdd835',
  '#43a047', '#1e88e5', '#8e24aa', '#f06292', '#6d4c41', '#00acc1',
];
export const SIZES = [5, 12, 26];
/** Index of white in COLORS: the eraser draws with it. */
export const ERASER = 1;
/** Limits that keep one broadcast small. */
export const MAX_CHUNK = 400;
export const MAX_COORDS = 12_000;
export const MAX_STROKES = 500;
export const MAX_CHAT = 40;
export const MAX_TEXT = 60;

export const CHOOSE_MS = 15_000;
export const REVEAL_MS = 6_000;
/** Drawing time per level (Çaylak / Usta / Efsane). */
export const DRAW_MS = [90_000, 80_000, 70_000];
/** When hint letters open, as fractions of the drawing time, per level. */
export const HINT_AT = [[0.35, 0.6, 0.8], [0.5, 0.75], [0.7]];

export interface Stroke {
  id: number;
  /** Index into COLORS. */
  c: number;
  /** Index into SIZES. */
  w: number;
  /** Flat x, y list. */
  p: number[];
}

export interface ChatLine {
  n: number;
  by: PlayerId | null;
  text: string;
  /** guess: wrong guess, close: almost (text hidden), hit: guessed, info: system line, msg: chat outside guessing. */
  kind: 'guess' | 'close' | 'hit' | 'info' | 'msg';
}

export type Phase = 'choose' | 'draw' | 'reveal' | 'over';

export interface KaralaSecret {
  seed: number;
  choices: string[];
  word: string | null;
}

export interface KaralaState {
  level: number;
  order: PlayerId[];
  /** Players who left for good. */
  gone: PlayerId[];
  laps: number;
  /** 0-based drawing turn; drawer is order[turn % order.length]. */
  turn: number;
  phase: Phase;
  drawer: PlayerId;
  /** Host clock (ms) when the phase ends; 0 = "start the clock at the next tick". */
  phaseEnd: number;
  drawMs: number;
  /** Host-only. Null in the public copy. */
  secret: KaralaSecret | null;
  /** Hint while drawing: '_' for a hidden letter, spaces kept, revealed letters shown. */
  mask: string;
  /** Word of the last finished turn (public once the turn is over). */
  lastWord: string | null;
  strokes: Stroke[];
  guessed: PlayerId[];
  /** Points earned in the current turn (added to `scores` when it ends). */
  gains: Record<PlayerId, number>;
  scores: Record<PlayerId, number>;
  chat: ChatLine[];
  chatN: number;
  /** Words already drawn, never offered again. */
  used: string[];
  /** Bumped when a turn restarts (host hand-over), so drawing clients reset. */
  epoch: number;
}

export type KaralaAction =
  | { t: 'pick'; i: number }
  | { t: 'draw'; id: number; c: number; w: number; p: number[] }
  | { t: 'undo' }
  | { t: 'clear' }
  | { t: 'say'; text: string };

// ---------- Text helpers ----------

/** Lower case (Turkish rules), letters/digits/spaces only, single spaces. */
export function normalize(text: string): string {
  return text
    .toLocaleLowerCase('tr')
    .replace(/[^a-z0-9çğıöşüâîû ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Without Turkish letters and spaces, so "kopek" counts for "köpek". */
export function fold(text: string): string {
  return normalize(text)
    .replace(/ç/g, 'c')
    .replace(/ğ/g, 'g')
    .replace(/[ıîi]/g, 'i')
    .replace(/ö/g, 'o')
    .replace(/ş/g, 's')
    .replace(/[üû]/g, 'u')
    .replace(/â/g, 'a')
    .replace(/ /g, '');
}

export function editDistance(a: string, b: string): number {
  if (Math.abs(a.length - b.length) > 2) return 3;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[b.length];
}

export type GuessCheck = 'hit' | 'close' | 'miss';

export function checkGuess(guess: string, word: string): GuessCheck {
  const g = fold(guess);
  const w = fold(word);
  if (!g) return 'miss';
  if (g === w) return 'hit';
  if (g.includes(w)) return 'close';
  if (w.length >= 4 && editDistance(g, w) === 1) return 'close';
  return 'miss';
}

export function maskOf(word: string, shown: Iterable<number> = []): string {
  const open = new Set(shown);
  return [...word].map((ch, i) => (ch === ' ' || ch === '-' || open.has(i) ? ch : '_')).join('');
}

// ---------- Setup ----------

export function wordPool(level: number): readonly string[] {
  if (level <= 0) return EASY;
  if (level === 1) return [...EASY, ...MEDIUM];
  return [...MEDIUM, ...HARD];
}

export function lapsFor(players: number): number {
  return players <= 3 ? 3 : 2;
}

function rngFor(s: KaralaState, salt: number): Rng {
  return createRng((s.secret!.seed ^ Math.imul(s.turn + 1, 0x9e3779b1) ^ Math.imul(s.epoch + 1, 0x85ebca6b) ^ salt) >>> 0);
}

function chooseWords(s: KaralaState): string[] {
  const used = new Set(s.used);
  const pool = wordPool(s.level).filter((w) => !used.has(w));
  const from = pool.length >= 3 ? pool : wordPool(s.level);
  return shuffle(rngFor(s, 1), from).slice(0, 3);
}

function line(s: KaralaState, by: PlayerId | null, text: string, kind: ChatLine['kind']): Pick<KaralaState, 'chat' | 'chatN'> {
  const n = s.chatN + 1;
  return { chat: [...s.chat, { n, by, text, kind }].slice(-MAX_CHAT), chatN: n };
}

export function active(s: KaralaState): PlayerId[] {
  return s.order.filter((p) => !s.gone.includes(p));
}

export function totalTurns(s: KaralaState): number {
  return s.order.length * s.laps;
}

/** Starts drawing turn `turn` (skipping players who left), or ends the game. */
function startTurn(s: KaralaState, turn: number, now: number): KaralaState {
  let t = turn;
  while (t < totalTurns(s) && s.gone.includes(s.order[t % s.order.length])) t++;
  if (t >= totalTurns(s) || active(s).length < 2) {
    return { ...s, turn: Math.min(t, totalTurns(s)), phase: 'over', phaseEnd: 0, mask: '', strokes: [], guessed: [], gains: {} };
  }
  const next: KaralaState = {
    ...s,
    turn: t,
    phase: 'choose',
    drawer: s.order[t % s.order.length],
    phaseEnd: now ? now + CHOOSE_MS : 0,
    mask: '',
    strokes: [],
    guessed: [],
    gains: {},
  };
  return { ...next, secret: { ...s.secret!, choices: chooseWords(next), word: null } };
}

export function init(players: PlayerId[], _rng: Rng, level: number, now = 0): KaralaState {
  const lvl = Math.max(0, Math.min(2, level | 0));
  const base: KaralaState = {
    level: lvl,
    order: players.slice(),
    gone: [],
    laps: lapsFor(players.length),
    turn: 0,
    phase: 'choose',
    drawer: players[0],
    phaseEnd: 0,
    drawMs: DRAW_MS[lvl],
    secret: { seed: secretSeed(), choices: [], word: null },
    mask: '',
    lastWord: null,
    strokes: [],
    guessed: [],
    gains: {},
    scores: Object.fromEntries(players.map((p) => [p, 0])),
    chat: [],
    chatN: 0,
    used: [],
    epoch: 0,
  };
  return startTurn(base, 0, now);
}

function pickWord(s: KaralaState, i: number, now: number): KaralaState {
  const word = s.secret!.choices[i] ?? s.secret!.choices[0];
  return {
    ...s,
    phase: 'draw',
    phaseEnd: now + s.drawMs,
    secret: { ...s.secret!, word },
    mask: maskOf(word),
  };
}

/** Closes the drawing turn: reveals the word and banks the points. */
function endTurn(s: KaralaState, now: number): KaralaState {
  const word = s.secret?.word ?? null;
  const scores = { ...s.scores };
  for (const [id, pts] of Object.entries(s.gains)) scores[id] = (scores[id] ?? 0) + pts;
  const who = s.guessed.length;
  const text = word
    ? who === 0
      ? `Kimse bilemedi. Kelime: ${word}`
      : `Kelime: ${word} (${who} kişi bildi)`
    : 'Tur geçildi.';
  return {
    ...s,
    phase: 'reveal',
    phaseEnd: now + REVEAL_MS,
    lastWord: word,
    mask: word ?? '',
    scores,
    used: word ? [...s.used, word] : s.used,
    ...line(s, null, text, 'info'),
  };
}

/** Points for a correct guess: faster is better, first guessers get a bonus. */
export function guessPoints(remainingFrac: number, order: number): number {
  const f = Math.max(0, Math.min(1, remainingFrac));
  const bonus = order === 0 ? 30 : order === 1 ? 15 : 0;
  return 40 + Math.round(110 * f) + bonus;
}

function guessers(s: KaralaState): PlayerId[] {
  return active(s).filter((p) => p !== s.drawer);
}

// ---------- Moves ----------

function validInt(v: unknown, max: number): v is number {
  return typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= max;
}

function coords(s: KaralaState): number {
  return s.strokes.reduce((n, st) => n + st.p.length, 0);
}

export function act(s: KaralaState, by: PlayerId, a: KaralaAction, now = 0): KaralaState | null {
  if (!a || typeof a !== 'object' || s.phase === 'over' || s.gone.includes(by) || !s.order.includes(by)) return null;
  const drawing = s.phase === 'draw';

  switch (a.t) {
    case 'pick':
      if (s.phase !== 'choose' || by !== s.drawer || !s.secret || !validInt(a.i, 2)) return null;
      return pickWord(s, a.i, now);

    case 'draw': {
      if (!drawing || by !== s.drawer) return null;
      if (!validInt(a.id, 1e9) || !validInt(a.c, COLORS.length - 1) || !validInt(a.w, SIZES.length - 1)) return null;
      if (!Array.isArray(a.p) || a.p.length < 2 || a.p.length % 2 || a.p.length > MAX_CHUNK) return null;
      const pts: number[] = [];
      for (let i = 0; i < a.p.length; i += 2) {
        const x = a.p[i];
        const y = a.p[i + 1];
        if (typeof x !== 'number' || typeof y !== 'number' || !Number.isFinite(x) || !Number.isFinite(y)) return null;
        pts.push(Math.max(0, Math.min(W, Math.round(x))), Math.max(0, Math.min(H, Math.round(y))));
      }
      if (coords(s) + pts.length > MAX_COORDS) return null;
      const last = s.strokes[s.strokes.length - 1];
      if (last && last.id === a.id) {
        return { ...s, strokes: [...s.strokes.slice(0, -1), { ...last, p: [...last.p, ...pts] }] };
      }
      if (last && a.id < last.id) return null;
      if (s.strokes.length >= MAX_STROKES) return null;
      return { ...s, strokes: [...s.strokes, { id: a.id, c: a.c, w: a.w, p: pts }] };
    }

    case 'undo':
      if (!drawing || by !== s.drawer || s.strokes.length === 0) return null;
      return { ...s, strokes: s.strokes.slice(0, -1) };

    case 'clear':
      if (!drawing || by !== s.drawer || s.strokes.length === 0) return null;
      return { ...s, strokes: [] };

    case 'say': {
      if (typeof a.text !== 'string') return null;
      const text = a.text.replace(/\s+/g, ' ').trim().slice(0, MAX_TEXT);
      if (!text) return null;
      if (!drawing) return { ...s, ...line(s, by, text, 'msg') };
      // While drawing only players still guessing may write; everything they write is a guess.
      if (by === s.drawer || s.guessed.includes(by) || !s.secret?.word) return null;
      const check = checkGuess(text, s.secret.word);
      if (check === 'close') return { ...s, ...line(s, by, '', 'close') };
      if (check === 'miss') return { ...s, ...line(s, by, text, 'guess') };
      const pts = guessPoints((s.phaseEnd - now) / s.drawMs, s.guessed.length);
      const gains = { ...s.gains, [by]: pts, [s.drawer]: (s.gains[s.drawer] ?? 0) + Math.round(pts / 2) };
      const next: KaralaState = { ...s, guessed: [...s.guessed, by], gains, ...line(s, by, '', 'hit') };
      return guessers(next).every((p) => next.guessed.includes(p)) ? endTurn(next, now) : next;
    }
  }
  return null;
}

/** Host clock: starts pending timers, opens hint letters, ends phases. */
export function tick(s: KaralaState, now: number): KaralaState {
  if (s.phase === 'over') return s;
  if (s.phaseEnd === 0) {
    const len = s.phase === 'choose' ? CHOOSE_MS : s.phase === 'draw' ? s.drawMs : REVEAL_MS;
    return { ...s, phaseEnd: now + len };
  }
  if (s.phase === 'choose') return now >= s.phaseEnd ? pickWord(s, 0, now) : s;
  if (s.phase === 'reveal') return now >= s.phaseEnd ? startTurn(s, s.turn + 1, now) : s;

  // Drawing.
  if (now >= s.phaseEnd) return endTurn(s, now);
  const word = s.secret?.word;
  if (!word) return s;
  const letters = [...word].map((ch, i) => (ch === ' ' || ch === '-' ? -1 : i)).filter((i) => i >= 0);
  const maxHints = Math.min(HINT_AT[s.level].length, Math.floor(letters.length / 2));
  const shown = [...s.mask].map((ch, i) => (ch !== '_' && letters.includes(i) ? i : -1)).filter((i) => i >= 0);
  const elapsed = 1 - (s.phaseEnd - now) / s.drawMs;
  const due = HINT_AT[s.level].filter((f) => elapsed >= f).length;
  if (shown.length >= Math.min(due, maxHints)) return s;
  const hidden = letters.filter((i) => !shown.includes(i));
  const pickAt = shuffle(rngFor(s, 7 + shown.length), hidden)[0];
  return { ...s, mask: maskOf(word, [...shown, pickAt]) };
}

export function drop(s: KaralaState, id: PlayerId, now: number): KaralaState {
  if (s.gone.includes(id) || !s.order.includes(id)) return s;
  let next: KaralaState = { ...s, gone: [...s.gone, id], ...line(s, id, 'oyundan ayrıldı', 'info') };
  if (next.phase === 'over') return next;
  if (active(next).length < 2) return { ...next, phase: 'over' };
  if (id === next.drawer && next.phase === 'choose') return startTurn(next, next.turn + 1, now);
  if (id === next.drawer && next.phase === 'draw') return endTurn(next, now);
  if (next.phase === 'draw' && guessers(next).every((p) => next.guessed.includes(p))) return endTurn(next, now);
  return next;
}

export function result(s: KaralaState): GameResult | null {
  if (s.phase !== 'over') return null;
  const stayed = active(s).sort((a, b) => s.scores[b] - s.scores[a]);
  const ranking: PlayerId[][] = [];
  for (const id of stayed) {
    const last = ranking[ranking.length - 1];
    if (last && s.scores[last[0]] === s.scores[id]) last.push(id);
    else ranking.push([id]);
  }
  if (s.gone.length) ranking.push(s.gone.slice());
  const best = stayed[0];
  return {
    ranking,
    summary: best ? `En yüksek puan: ${s.scores[best]}` : undefined,
  };
}

// ---------- Hidden info ----------

export function publicView(s: KaralaState): KaralaState {
  return s.secret ? { ...s, secret: null } : s;
}

export function privateView(s: KaralaState, id: PlayerId): { choices?: string[]; word?: string } | null {
  if (!s.secret || id !== s.drawer) return null;
  if (s.phase === 'choose') return { choices: s.secret.choices };
  if (s.phase === 'draw' && s.secret.word) return { word: s.secret.word };
  return null;
}

/** A new host does not know the word: the current drawer starts the turn again with new words. */
export function restore(pub: KaralaState): KaralaState {
  const s: KaralaState = { ...pub, secret: { seed: secretSeed(), choices: [], word: null } };
  if (s.phase === 'over') return s;
  if (s.phase === 'reveal') return { ...s, phaseEnd: 0 };
  const epoch = s.epoch + 1;
  const restarted = startTurn({ ...s, epoch, ...line(s, null, 'Bağlantı değişti, bu çizim yeniden başlıyor.', 'info') }, s.turn, 0);
  return restarted;
}
