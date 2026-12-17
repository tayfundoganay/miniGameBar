import { createRng, randInt, secretSeed, shuffle, type Rng } from '../../core/rng';
import type { GameResult, PlayerId } from '../../core/types';
import { feedback, isValidGuess, type Feedback } from '../sifre/logic';

/**
 * Gece Soygunu: one heist in three linked stages.
 *
 *  1. Şifre (lock): everyone cracks their own lock code against the clock.
 *     The faster you crack it, the more silent tools you bring inside.
 *  2. Kasa dairesi (vault room): each round a vault with a known value is up.
 *     Everyone secretly decides to open it or slip out with their bag. Every
 *     opener raises the alarm (a tool keeps one opening silent); when the alarm
 *     goes off, whoever is still inside drops half of their bag. Every opened
 *     vault also feeds the shared getaway pot.
 *  3. Kaçış (getaway): everyone secretly stays loyal or runs off with the pot.
 *     A few runners take the pot; too many runners get the police on them.
 *
 * Score = bag + share of the pot.
 */

export const MIN_PLAYERS = 3;
export const CODE_LEN = [3, 4, 4];
export const MAX_GUESSES = 8;
export const LOCK_MS = [90_000, 120_000, 100_000];
export const TOOLS_FOR = [3, 2, 1];
export const VAULT_ROUNDS = 8;
/** Alarm limit = base + players. */
export const ALARM_BASE = [10, 8, 6];
export const VAULT_MS = 15_000;
export const REVEAL_MS = 6_000;
export const ESCAPE_MS = 30_000;
export const INTRO_MS = 9_000;
export const POT_PER_OPEN = 1;
export const POLICE_LOSS = 1 / 3;

export type Stage = 'sifre' | 'kasa' | 'kacis' | 'over';
export type Phase = 'intro' | 'lock' | 'vault' | 'reveal' | 'escape' | 'over';

export interface Thief {
  /** Silent tools left. */
  tools: number;
  bag: number;
  /** Order in which the lock was cracked (1 = first), 0 = not cracked. */
  cracked: number;
  guesses: number;
  /** In the vault room: 'in', 'out' (left safely) or 'caught'. */
  status: 'in' | 'out' | 'caught';
  /** Final pot share and police loss (shown at the end). */
  potShare: number;
  lost: number;
  choice: 'sadik' | 'kacak' | null;
}

export interface VaultResult {
  round: number;
  value: number;
  opened: PlayerId[];
  silent: PlayerId[];
  left: PlayerId[];
  noise: number;
  alarm: number;
  triggered: boolean;
  caught: { id: PlayerId; lost: number }[];
}

export interface SoygunState {
  level: number;
  order: PlayerId[];
  gone: PlayerId[];
  stage: Stage;
  phase: Phase;
  phaseEnd: number;
  ready: PlayerId[];
  thieves: Record<PlayerId, Thief>;
  codeLen: number;
  /** Host only: lock codes. Empty in the public copy. */
  codes: Record<PlayerId, string>;
  /** Host only: guesses with feedback per player. Empty in the public copy. */
  attempts: Record<PlayerId, { guess: string; fb: Feedback }[]>;
  crackedCount: number;
  // vault room
  vaultRound: number;
  /** Value of the vault on the table. */
  vault: number;
  alarm: number;
  alarmLimit: number;
  pot: number;
  /** Sealed choices: true = open. Null in the public copy. */
  moves: Record<PlayerId, boolean> | null;
  moved: PlayerId[];
  last: VaultResult | null;
  // getaway
  escapeChoices: Record<PlayerId, 'sadik' | 'kacak'> | null;
  escaped: PlayerId[];
  outcome: 'paylasim' | 'kacaklar' | 'polis' | null;
  log: { n: number; text: string }[];
  logN: number;
  seed: number;
}

export type SoygunAction =
  | { t: 'ready' }
  | { t: 'guess'; code: string }
  | { t: 'vault'; open: boolean }
  | { t: 'escape'; choice: 'sadik' | 'kacak' };

export const active = (s: SoygunState) => s.order.filter((p) => !s.gone.includes(p));
export const inside = (s: SoygunState) => active(s).filter((p) => s.thieves[p].status === 'in');
export const totalOf = (t: Thief) => t.bag + t.potShare;

function rngFor(s: SoygunState, salt: number): Rng {
  return createRng((s.seed ^ Math.imul(salt + 1, 0x9e3779b1) ^ Math.imul(s.vaultRound + 1, 0x85ebca6b)) >>> 0);
}

function addLog(s: SoygunState, text: string): Pick<SoygunState, 'log' | 'logN'> {
  const n = s.logN + 1;
  return { log: [...s.log, { n, text }].slice(-30), logN: n };
}

function dealCodes(players: PlayerId[], len: number, seed: number): Record<PlayerId, string> {
  const rng = createRng(seed ^ 0xc0de);
  return Object.fromEntries(players.map((p) => [p, shuffle(rng, ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9']).slice(0, len).join('')]));
}

export function init(players: PlayerId[], _rng: Rng, level: number, now = 0): SoygunState {
  const lvl = Math.max(0, Math.min(2, level | 0));
  const seed = secretSeed();
  const thieves: Record<PlayerId, Thief> = {};
  for (const p of players) thieves[p] = { tools: 0, bag: 0, cracked: 0, guesses: 0, status: 'in', potShare: 0, lost: 0, choice: null };
  const s: SoygunState = {
    level: lvl,
    order: players.slice(),
    gone: [],
    stage: 'sifre',
    phase: 'intro',
    phaseEnd: now ? now + INTRO_MS : 0,
    ready: [],
    thieves,
    codeLen: CODE_LEN[lvl],
    codes: dealCodes(players, CODE_LEN[lvl], seed),
    attempts: Object.fromEntries(players.map((p) => [p, []])),
    crackedCount: 0,
    vaultRound: 0,
    vault: 0,
    alarm: 0,
    alarmLimit: ALARM_BASE[lvl] + players.length,
    pot: 0,
    moves: {},
    moved: [],
    last: null,
    escapeChoices: {},
    escaped: [],
    outcome: null,
    log: [],
    logN: 0,
    seed,
  };
  return { ...s, ...addLog(s, '🌙 Gece çöktü. Ekip bankanın arka kapısında.') };
}

// ---------- stage 1: lock ----------

function tryGuess(s: SoygunState, id: PlayerId, code: string, now: number): SoygunState | null {
  const t = s.thieves[id];
  if (t.cracked || t.guesses >= MAX_GUESSES || !isValidGuess(code, s.codeLen)) return null;
  const secret = s.codes[id];
  if (!secret) return null;
  const list = s.attempts[id] ?? [];
  if (list.some((a) => a.guess === code)) return null;
  const fb = feedback(secret, code);
  const won = fb.exact === s.codeLen;
  const crackedCount = s.crackedCount + (won ? 1 : 0);
  const thief: Thief = { ...t, guesses: t.guesses + 1, cracked: won ? crackedCount : 0, tools: won ? (TOOLS_FOR[crackedCount - 1] ?? 1) : 0 };
  let next: SoygunState = {
    ...s,
    crackedCount,
    thieves: { ...s.thieves, [id]: thief },
    attempts: { ...s.attempts, [id]: [...list, { guess: code, fb }] },
  };
  if (won) next = { ...next, ...addLog(next, `@${id} kilidi ${crackedCount}. sırada açtı: ${thief.tools} alet`) };
  else if (thief.guesses >= MAX_GUESSES) next = { ...next, ...addLog(next, `@${id} kilidi açamadı, aletsiz giriyor`) };
  return lockDone(next) ? openStage(next, 'kasa', now) : next;
}

const lockDone = (s: SoygunState) => active(s).every((p) => s.thieves[p].cracked > 0 || s.thieves[p].guesses >= MAX_GUESSES);

// ---------- stage 2: vault room ----------

function openVault(s: SoygunState, now: number): SoygunState {
  const vaultRound = s.vaultRound + 1;
  if (vaultRound > VAULT_ROUNDS || inside(s).length === 0) return openStage(s, 'kacis', now);
  const next = { ...s, vaultRound };
  const rng = rngFor(next, 3);
  const value = randInt(rng, 2, 5) + Math.floor(vaultRound / 2);
  return { ...next, vault: value, phase: 'vault', phaseEnd: now + VAULT_MS, moves: {}, moved: [], ready: [] };
}

/** Resolves a vault round. Exported for tests. */
export function resolveVault(s: SoygunState, now: number): SoygunState {
  const thieves = { ...s.thieves };
  const opened: PlayerId[] = [];
  const silent: PlayerId[] = [];
  const left: PlayerId[] = [];
  for (const p of inside(s)) {
    // Undecided thieves keep their heads down and open nothing (they stay inside).
    const open = s.moves?.[p];
    if (open === false) {
      left.push(p);
      thieves[p] = { ...thieves[p], status: 'out' };
    } else if (open === true) {
      opened.push(p);
      const t = thieves[p];
      if (t.tools > 0) {
        silent.push(p);
        thieves[p] = { ...t, tools: t.tools - 1, bag: t.bag + s.vault };
      } else thieves[p] = { ...t, bag: t.bag + s.vault };
    }
  }
  const rng = rngFor(s, 5);
  const noise = opened.length - silent.length + randInt(rng, 0, 2);
  const alarm = s.alarm + noise;
  const triggered = alarm >= s.alarmLimit;
  const caught: { id: PlayerId; lost: number }[] = [];
  if (triggered) {
    for (const p of active(s).filter((x) => thieves[x].status === 'in')) {
      const lost = Math.ceil(thieves[p].bag / 2);
      thieves[p] = { ...thieves[p], bag: thieves[p].bag - lost, status: 'caught', lost: thieves[p].lost + lost };
      caught.push({ id: p, lost });
    }
  }
  const pot = s.pot + opened.length * POT_PER_OPEN;
  const last: VaultResult = { round: s.vaultRound, value: s.vault, opened, silent, left, noise, alarm, triggered, caught };
  let next: SoygunState = { ...s, thieves, alarm, pot, last, moves: {}, moved: [], phase: 'reveal', phaseEnd: now + REVEAL_MS, ready: [] };
  next = {
    ...next,
    ...addLog(next, triggered ? `🚨 ALARM! ${caught.length} hırsız içeride yakalandı, çantasının yarısını bıraktı.` : `${s.vaultRound}. kasa: ${opened.length} kişi açtı, alarm ${alarm}/${s.alarmLimit}`),
  };
  return next;
}

// ---------- stage 3: getaway ----------

/** Settles the pot. Exported for tests. */
export function settle(s: SoygunState): SoygunState {
  const ids = active(s);
  const choice = (p: PlayerId) => s.escapeChoices?.[p] ?? 'sadik';
  const runners = ids.filter((p) => choice(p) === 'kacak');
  const loyal = ids.filter((p) => choice(p) === 'sadik');
  const thieves = { ...s.thieves };
  let outcome: SoygunState['outcome'];
  const share = (list: PlayerId[]) => {
    const each = list.length ? Math.floor(s.pot / list.length) : 0;
    for (const p of list) thieves[p] = { ...thieves[p], potShare: each };
  };
  for (const p of ids) thieves[p] = { ...thieves[p], choice: choice(p), potShare: 0 };
  if (runners.length === 0) {
    outcome = 'paylasim';
    share(loyal);
  } else if (runners.length * 2 <= ids.length) {
    outcome = 'kacaklar';
    share(runners);
  } else {
    outcome = 'polis';
    share(loyal);
    for (const p of runners) {
      const lost = Math.floor(thieves[p].bag * POLICE_LOSS);
      thieves[p] = { ...thieves[p], bag: thieves[p].bag - lost, lost: thieves[p].lost + lost };
    }
  }
  const text = {
    paylasim: '🤝 Herkes sadık kaldı: ortak kasa eşit bölündü.',
    kacaklar: '🏃 Kaçaklar ortak kasayla ortadan kayboldu!',
    polis: '🚓 Çok kişi kaçmaya çalıştı, polis kaçakları yakaladı! Kasa sadıklara kaldı.',
  }[outcome];
  const next: SoygunState = { ...s, thieves, outcome, stage: 'over', phase: 'over', phaseEnd: 0, ready: [] };
  return { ...next, ...addLog(next, text) };
}

// ---------- flow ----------

function openStage(s: SoygunState, stage: Stage, now: number): SoygunState {
  if (active(s).length < 2) return settle({ ...s, escapeChoices: {} });
  let next: SoygunState = { ...s, stage, phase: 'intro', phaseEnd: now + INTRO_MS, ready: [] };
  if (stage === 'kasa') next = { ...next, ...addLog(next, '🔓 Kilitler açıldı, ekip kasa dairesinde.') };
  if (stage === 'kacis') next = { ...next, escapeChoices: {}, escaped: [], ...addLog(next, `🚐 Kaçış aracı bekliyor. Ortak kasada ${s.pot} altın var.`) };
  return next;
}

function advance(s: SoygunState, now: number): SoygunState {
  if (s.phase === 'intro') {
    if (s.stage === 'sifre') return { ...s, phase: 'lock', phaseEnd: now + LOCK_MS[s.level], ready: [] };
    if (s.stage === 'kasa') return openVault(s, now);
    if (s.stage === 'kacis') return { ...s, phase: 'escape', phaseEnd: now + ESCAPE_MS, ready: [] };
  }
  if (s.phase === 'reveal') return s.last?.triggered ? openStage(s, 'kacis', now) : openVault(s, now);
  return s;
}

export function act(s: SoygunState, by: PlayerId, a: SoygunAction, now = 0): SoygunState | null {
  if (!a || typeof a !== 'object' || s.phase === 'over' || !active(s).includes(by)) return null;
  switch (a.t) {
    case 'ready': {
      if ((s.phase !== 'intro' && s.phase !== 'reveal') || s.ready.includes(by)) return null;
      const ready = [...s.ready, by];
      const next = { ...s, ready };
      return active(s).every((p) => ready.includes(p)) ? advance(next, now) : next;
    }
    case 'guess':
      if (s.phase !== 'lock' || typeof a.code !== 'string') return null;
      return tryGuess(s, by, a.code, now);
    case 'vault': {
      if (s.phase !== 'vault' || s.moves === null || s.thieves[by].status !== 'in' || typeof a.open !== 'boolean') return null;
      if (s.moves[by] === a.open) return null;
      const moves = { ...s.moves, [by]: a.open };
      const moved = s.moved.includes(by) ? s.moved : [...s.moved, by];
      const next = { ...s, moves, moved };
      return inside(s).every((p) => moved.includes(p)) ? resolveVault(next, now) : next;
    }
    case 'escape': {
      if (s.phase !== 'escape' || s.escapeChoices === null || (a.choice !== 'sadik' && a.choice !== 'kacak')) return null;
      if (s.escapeChoices[by] === a.choice) return null;
      const escapeChoices = { ...s.escapeChoices, [by]: a.choice };
      const escaped = s.escaped.includes(by) ? s.escaped : [...s.escaped, by];
      const next = { ...s, escapeChoices, escaped };
      return active(s).every((p) => escaped.includes(p)) ? settle(next) : next;
    }
  }
  return null;
}

export function tick(s: SoygunState, now: number): SoygunState {
  if (s.phase === 'over') return s;
  if (s.phaseEnd === 0) {
    const ms = { intro: INTRO_MS, lock: LOCK_MS[s.level], vault: VAULT_MS, reveal: REVEAL_MS, escape: ESCAPE_MS }[s.phase];
    return { ...s, phaseEnd: now + ms };
  }
  if (now < s.phaseEnd) return s;
  switch (s.phase) {
    case 'intro':
    case 'reveal':
      return advance(s, now);
    case 'lock': {
      const next = { ...s, ...addLog(s, '⏰ Süre doldu: kilidi açamayanlar aletsiz giriyor.') };
      return openStage(next, 'kasa', now);
    }
    case 'vault':
      return resolveVault(s, now);
    case 'escape':
      return settle(s);
  }
  return s;
}

export function drop(s: SoygunState, id: PlayerId, now: number): SoygunState {
  if (s.gone.includes(id) || !s.order.includes(id)) return s;
  let next: SoygunState = { ...s, gone: [...s.gone, id], ready: s.ready.filter((p) => p !== id) };
  next = { ...next, ...addLog(next, `@${id} ekipten ayrıldı`) };
  if (next.phase === 'over') return next;
  if (active(next).length < 2) return settle({ ...next, escapeChoices: next.escapeChoices ?? {} });
  const all = (list: PlayerId[], who: PlayerId[]) => who.every((p) => list.includes(p));
  if ((next.phase === 'intro' || next.phase === 'reveal') && all(next.ready, active(next))) return advance(next, now);
  if (next.phase === 'lock' && lockDone(next)) return openStage(next, 'kasa', now);
  if (next.phase === 'vault' && all(next.moved, inside(next))) return resolveVault(next, now);
  if (next.phase === 'escape' && all(next.escaped, active(next))) return settle(next);
  return next;
}

export function result(s: SoygunState): GameResult | null {
  if (s.phase !== 'over') return null;
  const key = (p: PlayerId) => totalOf(s.thieves[p]) * 1000 + s.thieves[p].bag;
  const stayed = active(s).sort((a, b) => key(b) - key(a));
  const ranking: PlayerId[][] = [];
  for (const id of stayed) {
    const last = ranking[ranking.length - 1];
    if (last && key(last[0]) === key(id)) last.push(id);
    else ranking.push([id]);
  }
  if (s.gone.length) ranking.push(s.gone.slice());
  const best = stayed[0];
  return { ranking, scores: Object.fromEntries(stayed.map((p) => [p, totalOf(s.thieves[p])])), summary: best ? `Vurgunun büyüğü ${totalOf(s.thieves[best])} altın` : undefined };
}

// ---------- hidden info ----------

export function publicView(s: SoygunState): SoygunState {
  return { ...s, seed: 0, codes: {}, attempts: {}, moves: null, escapeChoices: s.phase === 'over' ? s.escapeChoices : null };
}

/** Each thief sees only their own lock attempts (and the code once the lock stage is over). */
export function privateView(s: SoygunState, id: PlayerId): unknown {
  if (!s.order.includes(id)) return null;
  return { attempts: s.attempts[id] ?? [], code: s.stage !== 'sifre' ? (s.codes[id] ?? null) : null };
}

/** A new host only has the public copy: new codes (attempts are lost), choices asked again. */
export function restore(pub: SoygunState): SoygunState {
  const seed = secretSeed();
  let s: SoygunState = { ...pub, seed, moves: {}, moved: [], escapeChoices: pub.escapeChoices ?? {}, escaped: pub.phase === 'over' ? pub.escaped : [] };
  if (s.stage === 'sifre') {
    // The old codes are gone: give everyone still working on a lock a fresh one.
    const thieves = { ...s.thieves };
    for (const p of s.order) if (!thieves[p].cracked) thieves[p] = { ...thieves[p], guesses: 0 };
    s = { ...s, thieves, codes: dealCodes(s.order, s.codeLen, seed), attempts: Object.fromEntries(s.order.map((p) => [p, []])) };
  }
  return s;
}
