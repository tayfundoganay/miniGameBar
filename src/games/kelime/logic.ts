import { createRng, pick, secretSeed, shuffle, type Rng } from '../../core/rng';
import type { GameResult, PlayerId } from '../../core/types';
import { EXTRA } from './extra';
import { COMMON } from './words';

/**
 * Kelime Bulmaca: everybody looks at the same small crossword and the same
 * ring of letters. Words made from the ring fill the crossword; whoever finds
 * one first owns it and gets its points. Real words that are not in the
 * crossword earn a little extra. Three crosswords make a game.
 *
 * The words of the crossword stay with the host until they are found.
 */

export const READY_MS = 3_000;
/** The first wait is longer: a first-time player has the rules open. */
export const FIRST_READY_MS = 8_000;
export const REVEAL_MS = 8_000;
export const MIN_WORD = 3;
export const MAX_WORD = 7;
/** Extra points for a word that uses the whole ring. */
export const ALL_LETTERS = 3;
/** Largest crossword, so that it stays readable on a phone. */
export const MAX_W = 8;
export const MAX_H = 8;

interface LevelSpec {
  /** Letters in the ring, per round. */
  rings: readonly number[];
  /** Shortest word in the crossword. */
  shortest: number;
  /** Time per crossword (seconds), per round. */
  time: readonly number[];
  /** A letter opens after this long without a find. */
  hintMs: number;
}
export const LEVELS: readonly LevelSpec[] = [
  { rings: [5, 5, 6], shortest: 3, time: [80, 80, 100], hintMs: 10_000 },
  { rings: [5, 6, 7], shortest: 3, time: [75, 90, 110], hintMs: 15_000 },
  { rings: [6, 7, 7], shortest: 4, time: [90, 110, 110], hintMs: 25_000 },
];
/** Words a crossword should have, by ring size. */
const WANTED: Record<number, number> = { 5: 6, 6: 8, 7: 10 };

/* ---------- Words ---------- */

/** Words the crosswords use. */
export const commonWords: readonly string[] = COMMON.trim().split(/\s+/);

/** Reads back the front-coded list in extra.ts. */
export function unpack(text: string): string[] {
  const out: string[] = [];
  let prev = '';
  for (const m of text.matchAll(/(\d)(\D+)/g)) {
    prev = prev.slice(0, Number(m[1])) + m[2];
    out.push(prev);
  }
  return out;
}

let known: Set<string> | null = null;
function dictionary(): Set<string> {
  return (known ??= new Set([...commonWords, ...unpack(EXTRA)]));
}

/** Is it a word? Dictionary forms, plus the -ma/-me noun of every verb (gelmek: gelme). */
export function isWord(w: string): boolean {
  const d = dictionary();
  return d.has(w) || (/..m[ae]$/.test(w) && d.has(`${w}k`));
}

/** Can the word be written with these letters, each used once? */
export function fitsLetters(word: string, letters: string): boolean {
  const left = [...letters];
  for (const ch of word) {
    const i = left.indexOf(ch);
    if (i < 0) return false;
    left.splice(i, 1);
  }
  return true;
}

/* ---------- Crossword ---------- */

export interface Slot {
  x: number;
  y: number;
  /** 0: left to right, 1: top to bottom. */
  dir: 0 | 1;
  len: number;
}

export interface Crossword {
  w: number;
  h: number;
  letters: string;
  slots: Slot[];
  words: string[];
}

/** Places words one by one, each crossing the ones before it. */
function layOut(rng: Rng, words: string[], wanted: number): Omit<Crossword, 'letters'> {
  const grid = new Map<string, string>();
  /** Cells taken by a word of each direction. */
  const taken = [new Set<string>(), new Set<string>()];
  const at = (x: number, y: number) => grid.get(`${x},${y}`);
  const placed: (Slot & { word: string })[] = [];
  let [x0, y0, x1, y1] = [0, 0, -1, -1];

  const crossings = (word: string, x: number, y: number, dir: 0 | 1): number => {
    const [dx, dy] = dir ? [0, 1] : [1, 0];
    const n = word.length;
    if (at(x - dx, y - dy) || at(x + dx * n, y + dy * n)) return 0;
    let hits = 0;
    for (let i = 0; i < n; i++) {
      const [cx, cy] = [x + dx * i, y + dy * i];
      const there = at(cx, cy);
      if (there) {
        // Not along another word: that would hide one inside the other.
        if (there !== word[i] || taken[dir].has(`${cx},${cy}`)) return 0;
        hits++;
      } else if (at(cx + dy, cy + dx) || at(cx - dy, cy - dx)) return 0;
    }
    return hits;
  };
  const put = (word: string, x: number, y: number, dir: 0 | 1) => {
    const [dx, dy] = dir ? [0, 1] : [1, 0];
    for (let i = 0; i < word.length; i++) {
      const key = `${x + dx * i},${y + dy * i}`;
      grid.set(key, word[i]);
      taken[dir].add(key);
    }
    placed.push({ word, x, y, dir, len: word.length });
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x + dx * (word.length - 1));
    y1 = Math.max(y1, y + dy * (word.length - 1));
  };

  put(words[0], 0, 0, 0);
  for (const word of words.slice(1)) {
    if (placed.length >= wanted) break;
    let best: { x: number; y: number; dir: 0 | 1; score: number } | null = null;
    for (const [key, ch] of grid) {
      const [gx, gy] = key.split(',').map(Number);
      for (let i = 0; i < word.length; i++) {
        if (word[i] !== ch) continue;
        for (const dir of [0, 1] as const) {
          const x = dir ? gx : gx - i;
          const y = dir ? gy - i : gy;
          const w = Math.max(x1, dir ? x : x + word.length - 1) - Math.min(x0, x) + 1;
          const h = Math.max(y1, dir ? y + word.length - 1 : y) - Math.min(y0, y) + 1;
          if (w > MAX_W || h > MAX_H) continue;
          const hits = crossings(word, x, y, dir);
          if (!hits) continue;
          const score = hits * 8 - w * h * 0.3 + rng() * 4;
          if (!best || score > best.score) best = { x, y, dir, score };
        }
      }
    }
    if (best) put(word, best.x, best.y, best.dir);
  }
  return {
    w: x1 - x0 + 1,
    h: y1 - y0 + 1,
    slots: placed.map(({ x, y, dir, len }) => ({ x: x - x0, y: y - y0, dir, len })),
    words: placed.map((p) => p.word),
  };
}

/** A crossword for a ring of `size` letters. `avoid`: whole-ring words used earlier in the game. */
export function makeCrossword(rng: Rng, size: number, shortest: number, avoid: readonly string[] = []): Crossword {
  const bases = commonWords.filter((w) => w.length === size && !avoid.includes(w));
  const wanted = WANTED[size];
  let best: Crossword | null = null;
  for (let tries = 0; tries < 80; tries++) {
    const base = pick(rng, bases);
    const rest = commonWords.filter((w) => w !== base && w.length >= shortest && w.length <= size && fitsLetters(w, base));
    if (rest.length + 1 < Math.min(wanted, 5)) continue;
    // Longer words first, but not always the same ones.
    const order = shuffle(rng, rest)
      .map((w) => ({ w, k: w.length + rng() * 2 }))
      .sort((a, b) => b.k - a.k)
      .map((e) => e.w);
    const board = layOut(rng, [base, ...order], wanted);
    if (!best || board.words.length > best.words.length) {
      let letters = base;
      while (letters === base) letters = shuffle(rng, [...base]).join('');
      best = { ...board, letters };
    }
    if (best.words.length >= wanted) break;
  }
  return best!;
}

/* ---------- Game ---------- */

/** What happened to a player's last word. */
export interface Reply {
  n: number;
  word: string;
  kind: 'grid' | 'bonus' | 'taken' | 'no';
  points: number;
}

export interface KelimeState {
  level: number;
  order: PlayerId[];
  gone: PlayerId[];
  scores: Record<PlayerId, number>;
  round: number;
  rounds: number;
  phase: 'ready' | 'play' | 'reveal' | 'over';
  phaseEnd: number;
  letters: string;
  w: number;
  h: number;
  slots: Slot[];
  /** Who found each word, null while it is open. */
  owner: (PlayerId | null)[];
  /** Letters everybody can see, by cell (y * w + x). */
  cells: Record<number, string>;
  /** Cells opened as a hint. */
  hints: number[];
  hintAt: number;
  /** Words found outside the crossword. */
  bonus: { word: string; by: PlayerId }[];
  skip: PlayerId[];
  reply: Record<PlayerId, Reply>;
  /** The last find, shown to everyone. */
  last: { by: PlayerId; word: string; points: number; bonus: boolean } | null;
  /** Host only. */
  secret: { seed: number; words: string[]; used: string[] } | null;
}

export type KelimeAction = { t: 'word'; w: string } | { t: 'skip' };

export const active = (s: KelimeState) => s.order.filter((p) => !s.gone.includes(p));

export function cellsOf(slot: Slot, w: number): number[] {
  return Array.from({ length: slot.len }, (_, i) => (slot.y + (slot.dir ? i : 0)) * w + slot.x + (slot.dir ? 0 : i));
}

/** The word in a slot as far as it is open, null when a letter is missing. */
export function openWord(s: KelimeState, slot: number): string | null {
  const letters = cellsOf(s.slots[slot], s.w).map((c) => s.cells[c]);
  return letters.every(Boolean) ? letters.join('') : null;
}

export function pointsFor(word: string, inGrid: boolean, letters: string): number {
  if (!inGrid) return Math.max(1, word.length - 3);
  return word.length + (word.length === letters.length ? ALL_LETTERS : 0);
}

function deal(s: KelimeState, round: number, now: number): KelimeState {
  const secret = s.secret!;
  const spec = LEVELS[s.level];
  const c = makeCrossword(createRng(secret.seed), spec.rings[round], spec.shortest, secret.used);
  return {
    ...s,
    round,
    phase: 'ready',
    phaseEnd: now + (round ? READY_MS : FIRST_READY_MS),
    letters: c.letters,
    w: c.w,
    h: c.h,
    slots: c.slots,
    owner: c.words.map(() => null),
    cells: {},
    hints: [],
    hintAt: 0,
    bonus: [],
    skip: [],
    last: null,
    secret: { seed: Math.floor(createRng(secret.seed ^ 0x5bd1e995)() * 0xffffffff) >>> 0, words: c.words, used: [...secret.used, c.words[0]] },
  };
}

export function init(players: PlayerId[], _rng: Rng, level = 1, now = 0, seed = secretSeed()): KelimeState {
  const lvl = Math.max(0, Math.min(LEVELS.length - 1, Math.round(level) || 0));
  const s: KelimeState = {
    level: lvl,
    order: players.slice(),
    gone: [],
    scores: Object.fromEntries(players.map((p) => [p, 0])),
    round: 0,
    rounds: LEVELS[lvl].rings.length,
    phase: 'ready',
    phaseEnd: 0,
    letters: '',
    w: 0,
    h: 0,
    slots: [],
    owner: [],
    cells: {},
    hints: [],
    hintAt: 0,
    bonus: [],
    skip: [],
    reply: {},
    last: null,
    secret: { seed, words: [], used: [] },
  };
  return deal(s, 0, now);
}

/** Opens the whole crossword so everybody sees what was missed. */
function reveal(s: KelimeState, now: number): KelimeState {
  const cells = { ...s.cells };
  s.secret!.words.forEach((word, i) => cellsOf(s.slots[i], s.w).forEach((c, k) => (cells[c] = word[k])));
  return { ...s, cells, phase: 'reveal', phaseEnd: now + REVEAL_MS };
}

const skipped = (s: KelimeState) => active(s).every((p) => s.skip.includes(p));

export function act(s: KelimeState, by: PlayerId, a: KelimeAction, now = 0): KelimeState | null {
  if (s.phase !== 'play' || now >= s.phaseEnd || !a || !s.order.includes(by) || s.gone.includes(by)) return null;
  if (a.t === 'skip') {
    if (s.skip.includes(by)) return null;
    const t = { ...s, skip: [...s.skip, by] };
    return skipped(t) ? reveal(t, now) : t;
  }
  if (a.t !== 'word' || typeof a.w !== 'string' || a.w.length < MIN_WORD || a.w.length > MAX_WORD || !fitsLetters(a.w, s.letters)) return null;
  const word = a.w;
  const answer = (kind: Reply['kind'], points = 0): Record<PlayerId, Reply> => ({
    ...s.reply,
    [by]: { n: (s.reply[by]?.n ?? 0) + 1, word, kind, points },
  });
  const slot = s.secret!.words.indexOf(word);
  if ((slot >= 0 && s.owner[slot]) || s.bonus.some((b) => b.word === word)) return { ...s, reply: answer('taken') };
  if (slot < 0 && !isWord(word)) return { ...s, reply: answer('no') };

  const points = pointsFor(word, slot >= 0, s.letters);
  const t: KelimeState = {
    ...s,
    scores: { ...s.scores, [by]: s.scores[by] + points },
    reply: answer(slot >= 0 ? 'grid' : 'bonus', points),
    last: { by, word, points, bonus: slot < 0 },
  };
  if (slot < 0) return { ...t, bonus: [...s.bonus, { word, by }] };
  t.owner = s.owner.map((o, i) => (i === slot ? by : o));
  t.cells = { ...s.cells };
  cellsOf(s.slots[slot], s.w).forEach((c, i) => (t.cells[c] = word[i]));
  t.hintAt = now + LEVELS[s.level].hintMs;
  return t.owner.every(Boolean) ? reveal(t, now) : t;
}

/** Opens one letter of a word nobody has found, never its last hidden one. */
function hint(s: KelimeState, now: number): KelimeState {
  const { seed, words } = s.secret!;
  const open = s.slots.map((slot, i) => ({ cells: cellsOf(slot, s.w), word: words[i], owner: s.owner[i] })).filter((o) => !o.owner);
  const last = new Set<number>();
  const letters = new Map<number, string>();
  for (const o of open) {
    const hidden = o.cells.filter((c) => !s.cells[c]);
    if (hidden.length === 1) last.add(hidden[0]);
    o.cells.forEach((c, k) => !s.cells[c] && letters.set(c, o.word[k]));
  }
  const choices = [...letters.keys()].filter((c) => !last.has(c)).sort((a, b) => a - b);
  const hintAt = now + LEVELS[s.level].hintMs;
  if (!choices.length) return { ...s, hintAt };
  const cell = pick(createRng(seed ^ Math.imul(s.hints.length + 1, 0x9e3779b1)), choices);
  return { ...s, hintAt, hints: [...s.hints, cell], cells: { ...s.cells, [cell]: letters.get(cell)! } };
}

export function tick(s: KelimeState, now: number): KelimeState {
  if (s.phase === 'over') return s;
  // A new host does not know the words: this round gets a new crossword.
  if ((s.phase === 'ready' || s.phase === 'play') && !s.secret!.words.length) return deal(s, s.round, now);
  if (now >= s.phaseEnd) {
    if (s.phase === 'ready') return { ...s, phase: 'play', phaseEnd: now + LEVELS[s.level].time[s.round] * 1000, hintAt: now + LEVELS[s.level].hintMs };
    if (s.phase === 'play') return reveal(s, now);
    return s.round + 1 < s.rounds ? deal(s, s.round + 1, now) : { ...s, phase: 'over' };
  }
  return s.phase === 'play' && now >= s.hintAt ? hint(s, now) : s;
}

export function drop(s: KelimeState, id: PlayerId, now = 0): KelimeState {
  if (s.gone.includes(id) || !s.order.includes(id)) return s;
  const t: KelimeState = { ...s, gone: [...s.gone, id] };
  if (active(t).length < 2) return { ...t, phase: 'over' };
  return t.phase === 'play' && t.secret!.words.length && skipped(t) ? reveal(t, now) : t;
}

export function publicView(s: KelimeState): KelimeState {
  return { ...s, secret: null };
}

export function restore(pub: KelimeState): KelimeState {
  // The whole-ring words of the finished rounds are not known any more; a repeat is very unlikely.
  return { ...pub, secret: { seed: secretSeed(), words: [], used: [] } };
}

export function result(s: KelimeState): GameResult | null {
  if (s.phase !== 'over') return null;
  const stayed = active(s).sort((a, b) => s.scores[b] - s.scores[a]);
  const ranking: PlayerId[][] = [];
  for (const id of stayed) {
    const tied = ranking[ranking.length - 1];
    if (tied && s.scores[tied[0]] === s.scores[id]) tied.push(id);
    else ranking.push([id]);
  }
  if (s.gone.length) ranking.push(s.gone.slice());
  const best = ranking[0]?.[0];
  return {
    ranking,
    scores: Object.fromEntries(stayed.map((p) => [p, s.scores[p]])),
    summary: best === undefined ? undefined : ranking[0].length > 1 ? `${s.scores[best]} puanla berabere.` : `Kazanan ${s.scores[best]} puan topladı.`,
  };
}
