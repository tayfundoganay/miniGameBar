import { rankByScore } from '../../core/ranking';
import { createRng, secretSeed, shuffle, type Rng } from '../../core/rng';
import type { GameResult, PlayerId } from '../../core/types';

/**
 * Üçlü Av: cards differ in colour, count, shape and filling. Three cards are
 * a trio when each property is the same on all three or different on all
 * three. Everybody hunts on the same table; the first to tap a trio gets it.
 * The table always holds at least one trio.
 */

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 8;
export const LEVELS = [
  { traits: 3, size: 9, sec: 180, loss: 1, lockMs: 2_000, hints: true, mix: false },
  { traits: 4, size: 12, sec: 210, loss: 1, lockMs: 3_000, hints: true, mix: false },
  { traits: 4, size: 12, sec: 210, loss: 2, lockMs: 5_000, hints: false, mix: true },
];
export const READY_MS = 4_000;
export const FLASH_MS = 1_800;
/** Without a find for this long, one card of a trio lights up, later a second. */
export const HINT_MS = [25_000, 40_000];
export const WIN = 3;

/** Digits in base three: colour, count, shape, filling. */
export type Card = number;
export const traits = (c: Card): [number, number, number, number] => [c % 3, Math.floor(c / 3) % 3, Math.floor(c / 9) % 3, Math.floor(c / 27) % 3];

export function isTrio(a: Card, b: Card, c: Card): boolean {
  if (a === b || b === c || a === c) return false;
  const [x, y, z] = [traits(a), traits(b), traits(c)];
  // Same or all different: the digits add up to a multiple of three.
  return x.every((v, i) => (v + y[i] + z[i]) % 3 === 0);
}

export function findTrio(cards: Card[]): Card[] | null {
  for (let i = 0; i < cards.length; i++)
    for (let j = i + 1; j < cards.length; j++) for (let k = j + 1; k < cards.length; k++) if (isTrio(cards[i], cards[j], cards[k])) return [cards[i], cards[j], cards[k]];
  return null;
}

export interface UcluState {
  level: number;
  players: PlayerId[];
  gone: PlayerId[];
  phase: 'ready' | 'play' | 'flash' | 'over';
  phaseEnd: number;
  /** When the hunt is over. */
  endAt: number;
  board: Card[];
  /** When this table was laid, for hints. */
  since: number;
  hint: Card[];
  scores: Record<PlayerId, number>;
  found: Record<PlayerId, number>;
  /** Until when a player has to wait after a wrong trio. */
  locked: Record<PlayerId, number>;
  last: { p: PlayerId; cards: Card[]; ok: boolean; n: number } | null;
}

export type UcluAction = { t: 'claim'; cards: Card[] };

export const active = (s: UcluState) => s.players.filter((p) => !s.gone.includes(p));

/** Fills the empty places so that the table holds a trio. `used` cards do not come straight back. */
export function lay(board: (Card | null)[], level: number, rng: Rng, used: Card[] = []): Card[] {
  const all = Array.from({ length: LEVELS[level].traits === 3 ? 27 : 81 }, (_, i) => i);
  const free = all.filter((c) => !board.includes(c) && !used.includes(c));
  for (;;) {
    const deck = shuffle(rng, free);
    const next = board.map((c) => c ?? deck.pop()!);
    if (findTrio(next)) return next;
  }
}

export function init(players: PlayerId[], _rng: Rng, level = 1, now = 0): UcluState {
  const lvl = LEVELS[level] ? level : 1;
  const zero = () => Object.fromEntries(players.map((p) => [p, 0]));
  return {
    level: lvl,
    players: players.slice(),
    gone: [],
    phase: 'ready',
    phaseEnd: now ? now + READY_MS : 0,
    endAt: 0,
    board: lay(Array(LEVELS[lvl].size).fill(null), lvl, createRng(secretSeed())),
    since: 0,
    hint: [],
    scores: zero(),
    found: zero(),
    locked: zero(),
    last: null,
  };
}

export function act(s: UcluState, by: PlayerId, a: UcluAction, now = 0): UcluState | null {
  if (!a || a.t !== 'claim' || s.phase !== 'play' || now >= s.endAt || !active(s).includes(by) || now < s.locked[by]) return null;
  const c = a.cards;
  // Cards that were just taken by somebody faster cost nothing.
  if (!Array.isArray(c) || c.length !== 3 || new Set(c).size !== 3 || c.some((x) => !s.board.includes(x))) return null;
  const L = LEVELS[s.level];
  const n = (s.last?.n ?? 0) + 1;
  if (!isTrio(c[0], c[1], c[2])) {
    return { ...s, scores: { ...s.scores, [by]: Math.max(0, s.scores[by] - L.loss) }, locked: { ...s.locked, [by]: now + L.lockMs }, last: { p: by, cards: c.slice(), ok: false, n } };
  }
  return {
    ...s,
    scores: { ...s.scores, [by]: s.scores[by] + WIN },
    found: { ...s.found, [by]: s.found[by] + 1 },
    last: { p: by, cards: c.slice(), ok: true, n },
    hint: [],
    phase: 'flash',
    phaseEnd: now + FLASH_MS,
    // The show does not eat into the hunt.
    endAt: s.endAt + FLASH_MS,
  };
}

export function tick(s: UcluState, now: number): UcluState {
  if (s.phase === 'over') return s;
  if (!s.phaseEnd && s.phase === 'ready') return { ...s, phaseEnd: now + READY_MS };
  const L = LEVELS[s.level];
  if (s.phase === 'ready') return now < s.phaseEnd ? s : { ...s, phase: 'play', since: now, endAt: now + L.sec * 1000, phaseEnd: 0 };
  if (s.phase === 'flash') {
    if (now < s.phaseEnd) return s;
    const rng = createRng(secretSeed());
    const taken = s.last?.cards ?? [];
    const board = lay(s.board.map((c) => (taken.includes(c) ? null : c)), s.level, rng, taken);
    return { ...s, phase: 'play', phaseEnd: 0, since: now, hint: [], board: L.mix ? shuffle(rng, board) : board };
  }
  if (now >= s.endAt) return { ...s, phase: 'over', hint: findTrio(s.board) ?? [] };
  if (L.hints) {
    const want = HINT_MS.filter((ms) => now - s.since >= ms).length;
    if (want > s.hint.length) return { ...s, hint: findTrio(s.board)!.slice(0, want) };
  }
  return s;
}

export function drop(s: UcluState, id: PlayerId): UcluState {
  if (s.gone.includes(id) || !s.players.includes(id)) return s;
  const t = { ...s, gone: [...s.gone, id] };
  return active(t).length < 2 ? { ...t, phase: 'over', phaseEnd: 0 } : t;
}

export function result(s: UcluState): GameResult | null {
  if (s.phase !== 'over') return null;
  const total = Object.values(s.found).reduce((a, b) => a + b, 0);
  return rankByScore(active(s), s.scores, s.gone, `🔺 Masadan ${total} üçlü toplandı.`);
}
