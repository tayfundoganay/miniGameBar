import { createRng, pick, secretSeed, shuffle, type Rng } from '../../core/rng';
import type { GameResult, PlayerId } from '../../core/types';
import { napEnd, sleep, wake } from '../parti/asleep';

/**
 * Saray Entrikası: everybody holds two secret people at court. On your turn
 * you use a person's power, whether you hold them or not. Anyone may call
 * "Yalan!": the liar, or the wrong accuser, loses a person. The last player
 * with someone left at court wins.
 */

export const MIN_PLAYERS = 3;
export const MAX_PLAYERS = 6;
export const COPIES = 3;
export const HAND = 2;
export const KILL_COST = 3;
/** With this much gold a coup is the only move. */
export const MUST_COUP = 10;
export const LEVELS = [
  { gold: 3, coup: 7, turnMs: 45_000, reactMs: 18_000 },
  { gold: 2, coup: 7, turnMs: 30_000, reactMs: 13_000 },
  { gold: 1, coup: 6, turnMs: 20_000, reactMs: 9_000 },
];
/** Turn of somebody who let the clock run out before. */
export const NAP_TURN_MS = 6_000;
export const LOSE_MS = 15_000;

export type Role = 'defterdar' | 'suikastci' | 'korsan' | 'elci' | 'valide';
export const ROLES: Role[] = ['defterdar', 'suikastci', 'korsan', 'elci', 'valide'];
export const PERSON: Record<Role, { icon: string; name: string; power: string }> = {
  defterdar: { icon: '💰', name: 'Defterdar', power: 'Vergi: hazineden 3 altın. İhsanı engeller.' },
  suikastci: { icon: '🗡️', name: 'Suikastçı', power: `Suikast: ${KILL_COST} altın öde, birinin adamını düşür.` },
  korsan: { icon: '🏴‍☠️', name: 'Korsan', power: 'Yağma: birinden 2 altın al. Yağmayı engeller.' },
  elci: { icon: '📜', name: 'Elçi', power: 'Değişim: desteden 2 kişi bak, istediğini tut. Yağmayı engeller.' },
  valide: { icon: '👸', name: 'Valide', power: 'Suikastı engeller.' },
};

export type Kind = 'harclik' | 'ihsan' | 'darbe' | 'vergi' | 'suikast' | 'yagma' | 'degisim';
export const MOVES: Record<Kind, { icon: string; name: string; claim?: Role; target?: boolean; blocks?: Role[] }> = {
  harclik: { icon: '🪙', name: 'Harçlık' },
  ihsan: { icon: '🎁', name: 'İhsan', blocks: ['defterdar'] },
  vergi: { icon: '💰', name: 'Vergi', claim: 'defterdar' },
  yagma: { icon: '🏴‍☠️', name: 'Yağma', claim: 'korsan', target: true, blocks: ['korsan', 'elci'] },
  suikast: { icon: '🗡️', name: 'Suikast', claim: 'suikastci', target: true, blocks: ['valide'] },
  degisim: { icon: '📜', name: 'Değişim', claim: 'elci' },
  darbe: { icon: '⚔️', name: 'Darbe', target: true },
};

export interface Move {
  k: Kind;
  by: PlayerId;
  target?: PlayerId;
}

/** One line of the story, newest last. */
export type Event =
  | { t: 'move'; k: Kind; by: PlayerId; target?: PlayerId }
  | { t: 'block'; by: PlayerId; role: Role }
  | { t: 'caught'; by: PlayerId; liar: PlayerId; role: Role }
  | { t: 'honest'; by: PlayerId; who: PlayerId; role: Role }
  | { t: 'lost'; p: PlayerId; role: Role; out: boolean }
  | { t: 'done'; k: Kind; by: PlayerId; target?: PlayerId; n: number }
  | { t: 'stopped'; k: Kind; by: PlayerId };

/** What happens once somebody has given up a person. */
type Then = 'next' | 'apply' | 'answer';

export interface SarayState {
  level: number;
  players: PlayerId[];
  gone: PlayerId[];
  /** Players who let the clock run out; nobody waits long for them. */
  asleep: PlayerId[];
  /** Players without anyone left, first out first. */
  out: PlayerId[];
  /** Null in the public copy. */
  hands: Record<PlayerId, Role[]> | null;
  /** Null in the public copy. */
  deck: Role[] | null;
  /** People each player still has (public). */
  count: Record<PlayerId, number>;
  lost: Record<PlayerId, Role[]>;
  gold: Record<PlayerId, number>;
  turn: PlayerId;
  phase: 'turn' | 'react' | 'block' | 'lose' | 'swap' | 'over';
  phaseEnd: number;
  move: Move | null;
  /** In `react`: may the claim still be doubted? */
  doubt: boolean;
  blocker: { by: PlayerId; role: Role } | null;
  passed: PlayerId[];
  loser: { p: PlayerId; then: Then } | null;
  log: Event[];
  /** Counts steps; answers name it so a late tap cannot hit the next question. */
  step: number;
}

export type SarayAction =
  | { t: 'move'; k: Kind; target?: PlayerId; s: number }
  | { t: 'pass' | 'liar'; s: number }
  | { t: 'block'; role: Role; s: number }
  | { t: 'lose'; i: number; s: number }
  | { t: 'keep'; i: number[]; s: number };

export const levelOf = (s: { level: number }) => LEVELS[s.level] ?? LEVELS[1];
export const active = (s: SarayState) => s.players.filter((p) => s.count[p] > 0 && !s.gone.includes(p));

/** The players who may still answer the open question. */
export function askable(s: SarayState): PlayerId[] {
  const live = active(s);
  if (s.phase === 'block' && s.blocker) return live.filter((p) => p !== s.blocker!.by);
  if (s.phase !== 'react' || !s.move) return [];
  const { by, target } = s.move;
  if (s.doubt || s.move.k === 'ihsan') return live.filter((p) => p !== by);
  return target && live.includes(target) ? [target] : [];
}

export function blocksFor(s: SarayState, p: PlayerId): Role[] {
  if (s.phase !== 'react' || !s.move || p === s.move.by) return [];
  const m = MOVES[s.move.k];
  if (!m.blocks || (m.target && s.move.target !== p)) return [];
  return m.blocks;
}

export function init(players: PlayerId[], rng: Rng, level = 1, now = 0): SarayState {
  const lvl = LEVELS[level] ? level : 1;
  const deck = shuffle(createRng(secretSeed()), ROLES.flatMap((r) => Array<Role>(COPIES).fill(r)));
  const order = shuffle(rng, players);
  const hands = Object.fromEntries(order.map((p) => [p, deck.splice(0, HAND)]));
  return {
    level: lvl,
    players: order,
    gone: [],
    asleep: [],
    out: [],
    hands,
    deck,
    count: Object.fromEntries(order.map((p) => [p, HAND])),
    lost: Object.fromEntries(order.map((p) => [p, []])),
    gold: Object.fromEntries(order.map((p) => [p, LEVELS[lvl].gold])),
    turn: order[0],
    phase: 'turn',
    phaseEnd: now ? now + LEVELS[lvl].turnMs : 0,
    move: null,
    doubt: false,
    blocker: null,
    passed: [],
    loser: null,
    log: [],
    step: 0,
  };
}

const say = (s: SarayState, e: Event): SarayState => ({ ...s, log: [...s.log.slice(-7), e] });
const pay = (s: SarayState, p: PlayerId, n: number): SarayState => ({ ...s, gold: { ...s.gold, [p]: s.gold[p] + n } });
const phase = (s: SarayState, ph: SarayState['phase'], ms: number, now: number): SarayState => {
  const t: SarayState = { ...s, phase: ph, phaseEnd: now + ms, passed: [], step: s.step + 1 };
  if (ph === 'react' || ph === 'block') return { ...t, phaseEnd: napEnd(t.phaseEnd, now, askable(t), s.asleep) };
  const on = ph === 'lose' ? s.loser!.p : s.turn;
  return s.asleep.includes(on) ? { ...t, phaseEnd: now + Math.min(ms, NAP_TURN_MS) } : t;
};

function endTurn(s: SarayState, now: number): SarayState {
  const live = active(s);
  if (live.length <= 1) return { ...s, phase: 'over', phaseEnd: 0, move: null, blocker: null, loser: null, step: s.step + 1 };
  const i = s.players.indexOf(s.turn);
  let turn = s.turn;
  for (let k = 1; k <= s.players.length; k++) {
    turn = s.players[(i + k) % s.players.length];
    if (live.includes(turn)) break;
  }
  return phase({ ...s, turn, move: null, blocker: null, loser: null, doubt: false }, 'turn', levelOf(s).turnMs, now);
}

/** Asks `p` to give up a person; with one left there is nothing to choose. */
function lose(s: SarayState, p: PlayerId, then: Then, now: number): SarayState {
  if (!active(s).includes(p)) return follow(s, then, now);
  const t: SarayState = { ...s, loser: { p, then } };
  return s.count[p] === 1 ? give(t, 0, now) : phase(t, 'lose', LOSE_MS, now);
}

function give(s: SarayState, i: number, now: number): SarayState {
  const { p, then } = s.loser!;
  const hand = s.hands![p].slice();
  const [role] = hand.splice(i, 1);
  const out = hand.length === 0;
  const t = say(
    {
      ...s,
      loser: null,
      hands: { ...s.hands, [p]: hand },
      count: { ...s.count, [p]: hand.length },
      lost: { ...s.lost, [p]: [...s.lost[p], role] },
      out: out ? [...s.out, p] : s.out,
    },
    { t: 'lost', p, role, out },
  );
  return active(t).length <= 1 ? endTurn(t, now) : follow(t, then, now);
}

function follow(s: SarayState, then: Then, now: number): SarayState {
  if (then === 'next') return endTurn(s, now);
  if (then === 'apply') return apply(s, now);
  // The claim was true, but the target may still block.
  const t = phase({ ...s, doubt: false }, 'react', levelOf(s).reactMs, now);
  return MOVES[s.move!.k].blocks && askable(t).length ? t : apply(s, now);
}

function apply(s: SarayState, now: number): SarayState {
  const { k, by, target } = s.move!;
  if (!active(s).includes(by)) return endTurn(s, now);
  const done = (t: SarayState, n: number) => endTurn(say(t, { t: 'done', k, by, target, n }), now);
  switch (k) {
    case 'harclik':
      return done(pay(s, by, 1), 1);
    case 'ihsan':
      return done(pay(s, by, 2), 2);
    case 'vergi':
      return done(pay(s, by, 3), 3);
    case 'yagma': {
      const n = Math.min(2, s.gold[target!]);
      return done(pay(pay(s, target!, -n), by, n), n);
    }
    case 'suikast':
    case 'darbe':
      return lose(s, target!, 'next', now);
    case 'degisim': {
      const deck = s.deck!.slice();
      const extra = deck.splice(0, 2);
      return phase({ ...s, deck, hands: { ...s.hands, [by]: [...s.hands![by], ...extra] } }, 'swap', levelOf(s).turnMs, now);
    }
  }
}

/** Somebody said "Yalan!" to `who`, who claimed `role`. */
function challenge(s: SarayState, by: PlayerId, who: PlayerId, role: Role, now: number): SarayState {
  const isBlock = s.phase === 'block';
  const hand = s.hands![who];
  const at = hand.indexOf(role);
  if (at < 0) {
    let t = say(s, { t: 'caught', by, liar: who, role });
    if (isBlock) return lose(t, who, 'apply', now);
    if (s.move!.k === 'suikast') t = pay(t, who, KILL_COST);
    return lose(say(t, { t: 'stopped', k: s.move!.k, by: who }), who, 'next', now);
  }
  // Shown and swapped for a fresh one, so nobody knows the new hand.
  const deck = shuffle(createRng(secretSeed()), [...s.deck!, role]);
  const fresh = hand.slice();
  fresh[at] = deck.pop()!;
  const t = say({ ...s, deck, hands: { ...s.hands, [who]: fresh } }, { t: 'honest', by, who, role });
  if (isBlock) return lose(say(t, { t: 'stopped', k: s.move!.k, by: s.move!.by }), by, 'next', now);
  return lose(t, by, 'answer', now);
}

/** Everybody let it pass. */
function accept(s: SarayState, now: number): SarayState {
  if (s.phase === 'block') return endTurn(say(s, { t: 'stopped', k: s.move!.k, by: s.move!.by }), now);
  return apply(s, now);
}

export function canMove(s: SarayState, p: PlayerId, k: Kind): boolean {
  const g = s.gold[p] ?? 0;
  const coup = levelOf(s).coup;
  if (g >= MUST_COUP) return k === 'darbe';
  return k === 'darbe' ? g >= coup : k === 'suikast' ? g >= KILL_COST : true;
}

function start(s: SarayState, k: Kind, target: PlayerId | undefined, now: number): SarayState {
  const by = s.turn;
  const m = MOVES[k];
  let t: SarayState = say({ ...s, move: { k, by, ...(m.target ? { target } : {}) }, blocker: null }, { t: 'move', k, by, ...(m.target ? { target } : {}) });
  if (k === 'darbe') t = pay(t, by, -levelOf(s).coup);
  if (k === 'suikast') t = pay(t, by, -KILL_COST);
  if (!m.claim && !m.blocks) return apply(t, now);
  return phase({ ...t, doubt: !!m.claim }, 'react', levelOf(s).reactMs, now);
}

export function act(was: SarayState, by: PlayerId, a: SarayAction, now = 0): SarayState | null {
  if (!a || !was.hands || !was.deck || a.s !== was.step || !active(was).includes(by)) return null;
  const s = { ...was, hands: was.hands, asleep: wake(was.asleep, by) };
  switch (a.t) {
    case 'move': {
      if (s.phase !== 'turn' || s.turn !== by || !Object.hasOwn(MOVES, a.k) || !canMove(s, by, a.k)) return null;
      if (MOVES[a.k].target && (!a.target || a.target === by || !active(s).includes(a.target))) return null;
      return start(s, a.k, a.target, now);
    }
    case 'pass': {
      if (!askable(s).includes(by) || s.passed.includes(by)) return null;
      const t = { ...s, passed: [...s.passed, by] };
      const missing = askable(t).filter((p) => !t.passed.includes(p));
      return missing.length ? { ...t, phaseEnd: napEnd(t.phaseEnd, now, missing, t.asleep) } : accept(t, now);
    }
    case 'liar': {
      if (!askable(s).includes(by)) return null;
      if (s.phase === 'block') return challenge(s, by, s.blocker!.by, s.blocker!.role, now);
      const claim = MOVES[s.move!.k].claim;
      return s.doubt && claim ? challenge(s, by, s.move!.by, claim, now) : null;
    }
    case 'block': {
      if (!blocksFor(s, by).includes(a.role)) return null;
      return phase(say({ ...s, blocker: { by, role: a.role } }, { t: 'block', by, role: a.role }), 'block', levelOf(s).reactMs, now);
    }
    case 'lose':
      if (s.phase !== 'lose' || s.loser?.p !== by || !Number.isInteger(a.i) || !s.hands[by][a.i]) return null;
      return give(s, a.i, now);
    case 'keep':
      return s.phase === 'swap' && s.turn === by && Array.isArray(a.i) ? keep(s, a.i, now) : null;
    default:
      return null;
  }
}

function keep(s: SarayState, idx: number[], now: number): SarayState | null {
  const p = s.turn;
  const hand = s.hands![p];
  if (idx.length !== s.count[p] || new Set(idx).size !== idx.length || idx.some((i) => !hand[i])) return null;
  const back = hand.filter((_, i) => !idx.includes(i));
  const t: SarayState = { ...s, hands: { ...s.hands, [p]: idx.map((i) => hand[i]) }, deck: shuffle(createRng(secretSeed()), [...s.deck!, ...back]) };
  return endTurn(say(t, { t: 'done', k: 'degisim', by: p, n: 0 }), now);
}

const firstCards = (n: number) => Array.from({ length: n }, (_, i) => i);

export function tick(was: SarayState, now: number): SarayState {
  if (was.phase === 'over') return was;
  if (!was.phaseEnd) return { ...was, phaseEnd: now + levelOf(was).turnMs };
  if (now < was.phaseEnd) return was;
  const missed = was.phase === 'lose' ? [was.loser!.p] : was.phase === 'turn' || was.phase === 'swap' ? [was.turn] : askable(was).filter((p) => !was.passed.includes(p));
  const s = { ...was, asleep: sleep(was.asleep, missed) };
  if (s.phase === 'turn') {
    if (s.gold[s.turn] < MUST_COUP) return start(s, 'harclik', undefined, now);
    return start(s, 'darbe', pick(createRng(secretSeed()), active(s).filter((p) => p !== s.turn)), now);
  }
  if (s.phase === 'lose') return give(s, 0, now);
  if (s.phase === 'swap') return keep(s, firstCards(s.count[s.turn]), now)!;
  return accept(s, now);
}

export function drop(s: SarayState, id: PlayerId, now: number): SarayState {
  if (s.gone.includes(id) || !s.players.includes(id)) return s;
  // An open exchange is closed first, so the extra people go back to the deck.
  if (s.phase === 'swap' && (s.turn === id || active(s).length <= 2)) return drop(keep(s, firstCards(s.count[s.turn]), now)!, id, now);
  const was = active(s).includes(id);
  const t: SarayState = { ...s, gone: [...s.gone, id], passed: s.passed.filter((p) => p !== id) };
  if (!was || t.phase === 'over') return t;
  if (active(t).length <= 1) return endTurn(t, now);
  if (t.phase === 'lose' && t.loser?.p === id) return follow({ ...t, loser: null }, t.loser.then, now);
  if (t.turn === id || t.move?.target === id) {
    const keepLoss = t.phase === 'lose' && t.loser;
    return keepLoss ? { ...t, loser: { p: keepLoss.p, then: 'next' } } : endTurn(t, now);
  }
  if (t.phase === 'block' && t.blocker?.by === id) return apply({ ...t, blocker: null }, now);
  if ((t.phase === 'react' || t.phase === 'block') && askable(t).every((p) => t.passed.includes(p))) return accept(t, now);
  return t;
}

export function result(s: SarayState): GameResult | null {
  if (s.phase !== 'over') return null;
  const ranking = [active(s), ...s.out.filter((p) => !s.gone.includes(p)).reverse().map((p) => [p]), s.gone.slice()];
  return { ranking: ranking.filter((g) => g.length), summary: '👑 Sarayda adamı kalan tek kişi kazandı.' };
}

export const publicView = (s: SarayState): SarayState => ({ ...s, hands: null, deck: null });

/** Your people; during an exchange also the two from the deck. */
export const privateView = (s: SarayState, id: PlayerId): Role[] | null => s.hands?.[id] ?? null;

/** Hands left with the old host: everybody gets as many new people as they had, and the turn starts over. */
export function restore(pub: SarayState): SarayState {
  if (pub.hands && pub.deck) return pub;
  const rest = ROLES.flatMap((r) => Array<Role>(COPIES).fill(r));
  for (const r of Object.values(pub.lost).flat()) rest.splice(rest.indexOf(r), 1);
  const deck = shuffle(createRng(secretSeed()), rest);
  const hands = Object.fromEntries(pub.players.map((p) => [p, deck.splice(0, pub.count[p])]));
  const s: SarayState = { ...pub, hands, deck };
  if (s.phase === 'over' || s.phase === 'turn' || s.phase === 'lose') return s;
  const gold = s.move?.k === 'suikast' ? { ...s.gold, [s.move.by]: s.gold[s.move.by] + KILL_COST } : s.gold;
  return { ...s, gold, phase: 'turn', phaseEnd: 0, move: null, blocker: null, passed: [], step: s.step + 1 };
}
