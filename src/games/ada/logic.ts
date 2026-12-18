import { createRng, secretSeed, type Rng } from '../../core/rng';
import { rankByScore } from '../../core/ranking';
import type { GameResult, PlayerId } from '../../core/types';

/**
 * Issız Ada: one campaign in three linked stages, 2-6 players.
 *
 * 1) Enkaz: the ship is sinking. Each round a few crates float by and
 *    everyone secretly grabs one. A crate grabbed by two people sinks.
 * 2) Ada: every day everyone secretly picks a job. Wood feeds the shared
 *    signal fire, the forest gives supplies, the cave gives treasure (split
 *    between visitors), rest heals. Everyone eats one supply a day. The knife
 *    keeps you safe in the forest, the rope in the cave, medicine stops one
 *    injury.
 * 3) Kurtarma: the fire decides how many seats the rescue boat has. Everyone
 *    secretly offers supplies for a seat; ties go to whoever carried more
 *    wood. Rescued players get a bonus, the rest lose half their treasure.
 *
 * Score = treasure + supplies left + rescue bonus. Choices, bids and the
 * day's luck stay on the host until they are revealed.
 */

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 6;
export const WRECK_ROUNDS = 3;
export const DAYS = [3, 4, 5] as const;
export const CHOOSE_MS = 30_000;
export const REVEAL_MS = 9_000;
export const INTRO_MS = 25_000;
export const MAX_HEALTH = 3;
export const RESCUE_BONUS = 6;
export const FOREST_GAIN = 2;
export const WOOD_PER_SEAT = [2, 2, 3] as const;

export type Stage = 'enkaz' | 'ada' | 'kurtarma' | 'over';
export type Phase = 'intro' | 'choose' | 'reveal';
export type ItemKind = 'erzak' | 'ip' | 'bicak' | 'ilac' | 'sandik';
export type Job = 'odun' | 'orman' | 'magara' | 'dinlen';
export const JOBS: Job[] = ['odun', 'orman', 'magara', 'dinlen'];

export interface Crate {
  kind: ItemKind;
  amount: number;
}

export interface Castaway {
  erzak: number;
  health: number;
  rope: boolean;
  knife: boolean;
  medicine: number;
  treasure: number;
  wood: number;
}

export type Reveal =
  | { stage: 'enkaz'; picks: Record<PlayerId, number | null>; got: Record<PlayerId, number | null> }
  | { stage: 'ada'; jobs: Record<PlayerId, Job>; cave: number; events: Record<PlayerId, string[]> }
  | { stage: 'kurtarma'; bids: Record<PlayerId, number>; seats: number; rescued: PlayerId[] };

export type AdaAction = { t: 'pick'; crate: number } | { t: 'job'; job: Job } | { t: 'bid'; amount: number } | { t: 'next' };

export interface AdaState {
  level: number;
  order: PlayerId[];
  gone: PlayerId[];
  stage: Stage;
  phase: Phase;
  /** Wreck round or island day, from 0. */
  round: number;
  days: number;
  crates: Crate[];
  /** Host only: secret picks, jobs or bids of this phase. */
  choices: Record<PlayerId, number | Job>;
  /** Who has already decided (public). */
  done: PlayerId[];
  deadline: number;
  phaseEnd: number;
  ready: PlayerId[];
  fire: number;
  people: Record<PlayerId, Castaway>;
  reveal: Reveal | null;
  rescued: PlayerId[];
  final: Record<PlayerId, number> | null;
  seed: number;
  epoch: number;
}

export const active = (s: AdaState) => s.order.filter((p) => !s.gone.includes(p));

export const ITEMS: Record<ItemKind, { icon: string; name: string; text: string }> = {
  erzak: { icon: '🥫', name: 'Erzak', text: 'Her gün 1 erzak yenir; kalan her erzak sonda 1 puan.' },
  ip: { icon: '🪢', name: 'İp', text: 'Mağarada seni kazadan korur.' },
  bicak: { icon: '🔪', name: 'Bıçak', text: 'Ormanda seni kazadan korur.' },
  ilac: { icon: '💊', name: 'İlaç', text: 'Bir yaralanmayı önler.' },
  sandik: { icon: '💰', name: 'Sandık', text: 'İçinden hazine çıkar.' },
};

export const JOB_INFO: Record<Job, { icon: string; name: string; text: string }> = {
  odun: { icon: '🪵', name: 'Odun topla', text: 'İşaret ateşine +1 odun. Kurtarma gemisinde sıra önceliği kazandırır.' },
  orman: { icon: '🌴', name: 'Ormana git', text: `+${FOREST_GAIN} erzak. Bıçağın yoksa yaralanabilirsin.` },
  magara: { icon: '🕳️', name: 'Mağaraya in', text: 'Hazine bulursun (gidenler bölüşür). İpin yoksa yaralanabilirsin.' },
  dinlen: { icon: '⛺', name: 'Dinlen', text: '+1 can.' },
};

/** Seats on the rescue boat for this much fire. */
export const seatsFor = (fire: number, level: number, players: number) => Math.max(1, Math.min(players, Math.floor(fire / WOOD_PER_SEAT[level])));

/** Chance to get hurt without the right tool. */
export const RISK: Record<'orman' | 'magara', readonly number[]> = { orman: [0.25, 0.34, 0.5], magara: [0.4, 0.5, 0.67] };

function rngFor(s: AdaState, salt: number): Rng {
  return createRng((s.seed ^ Math.imul(salt + 1, 0x9e3779b1) ^ Math.imul(s.epoch + 1, 0x85ebca6b)) >>> 0);
}

/** Crates of a wreck round: one more than the players, richer at first. */
export function makeCrates(rng: Rng, players: number, round: number): Crate[] {
  const pool: Crate[] = [
    { kind: 'erzak', amount: 3 },
    { kind: 'erzak', amount: 2 },
    { kind: 'erzak', amount: 2 },
    { kind: 'ip', amount: 1 },
    { kind: 'bicak', amount: 1 },
    { kind: 'ilac', amount: 1 },
    { kind: 'sandik', amount: 3 + (round === 0 ? 1 : 0) },
    { kind: 'erzak', amount: 1 },
  ];
  const crates: Crate[] = [];
  const n = Math.max(2, players + (round < WRECK_ROUNDS - 1 ? 1 : 0));
  for (let i = 0; i < n; i++) crates.push(pool[Math.floor(rng() * pool.length)]);
  return crates;
}

const fresh = (): Castaway => ({ erzak: 1, health: MAX_HEALTH, rope: false, knife: false, medicine: 0, treasure: 0, wood: 0 });

function startChoose(s: AdaState, now: number): AdaState {
  return { ...s, phase: 'choose', choices: {}, done: [], ready: [], deadline: now ? now + CHOOSE_MS : 0, phaseEnd: 0 };
}

function startStage(s: AdaState, stage: Stage, now: number): AdaState {
  const t: AdaState = { ...s, stage, round: 0, phase: 'intro', choices: {}, done: [], ready: [], reveal: null, deadline: 0, phaseEnd: now ? now + INTRO_MS : 0 };
  if (stage === 'enkaz') return { ...t, crates: makeCrates(rngFor(t, 100), active(t).length, 0) };
  return { ...t, crates: [] };
}

export function init(players: PlayerId[], _rng: Rng, level = 1, now = 0, seed = secretSeed()): AdaState {
  const lvl = Math.max(0, Math.min(2, Math.round(level) || 0));
  const order = players.slice(0, MAX_PLAYERS);
  const s: AdaState = {
    level: lvl,
    order,
    gone: [],
    stage: 'enkaz',
    phase: 'intro',
    round: 0,
    days: DAYS[lvl],
    crates: [],
    choices: {},
    done: [],
    deadline: 0,
    phaseEnd: 0,
    ready: [],
    fire: 0,
    people: Object.fromEntries(order.map((p) => [p, fresh()])),
    reveal: null,
    rescued: [],
    final: null,
    seed,
    epoch: 0,
  };
  return startStage(s, 'enkaz', now);
}

/** Hurt someone: medicine is used up instead when they have it. */
function hurt(c: Castaway, why: string, events: string[]) {
  if (c.medicine > 0) {
    c.medicine--;
    events.push(`${why}, ilaç kullandı`);
  } else {
    c.health = Math.max(0, c.health - 1);
    events.push(`${why}: −1 can`);
  }
}

function resolveWreck(s: AdaState, now: number): AdaState {
  const live = active(s);
  const picks: Record<PlayerId, number | null> = {};
  const got: Record<PlayerId, number | null> = {};
  for (const p of live) picks[p] = typeof s.choices[p] === 'number' ? (s.choices[p] as number) : null;
  const people = { ...s.people };
  for (const p of live) {
    const c = picks[p];
    const alone = c !== null && live.filter((q) => picks[q] === c).length === 1;
    got[p] = alone ? c : null;
    if (!alone || c === null) continue;
    const crate = s.crates[c];
    const me = { ...people[p] };
    if (crate.kind === 'erzak') me.erzak += crate.amount;
    else if (crate.kind === 'ip') me.rope = true;
    else if (crate.kind === 'bicak') me.knife = true;
    else if (crate.kind === 'ilac') me.medicine++;
    else me.treasure += crate.amount;
    people[p] = me;
  }
  return { ...s, people, phase: 'reveal', reveal: { stage: 'enkaz', picks, got }, ready: [], deadline: 0, phaseEnd: now ? now + REVEAL_MS : 0 };
}

function resolveDay(s: AdaState, now: number): AdaState {
  const live = active(s);
  const rng = rngFor(s, 200 + s.round);
  const jobs: Record<PlayerId, Job> = {};
  for (const p of live) {
    const j = s.choices[p];
    // Exhausted people (no health) can only rest.
    jobs[p] = s.people[p].health <= 0 ? 'dinlen' : JOBS.includes(j as Job) ? (j as Job) : 'dinlen';
  }
  const caveGoers = live.filter((p) => jobs[p] === 'magara');
  const cave = 3 + Math.floor(rng() * (2 + caveGoers.length * 2));
  const share = caveGoers.length ? Math.floor(cave / caveGoers.length) : 0;
  const people: Record<PlayerId, Castaway> = { ...s.people };
  const events: Record<PlayerId, string[]> = {};
  let fire = s.fire;
  for (const p of live) {
    const c = { ...people[p] };
    const ev: string[] = [];
    const roll = rng();
    if (jobs[p] === 'odun') {
      fire++;
      c.wood++;
      ev.push('ateşe +1 odun');
    } else if (jobs[p] === 'orman') {
      c.erzak += FOREST_GAIN;
      ev.push(`+${FOREST_GAIN} erzak`);
      if (!c.knife && roll < RISK.orman[s.level]) hurt(c, 'yaban domuzu', ev);
    } else if (jobs[p] === 'magara') {
      c.treasure += share;
      ev.push(`+${share} hazine`);
      if (!c.rope && roll < RISK.magara[s.level]) hurt(c, 'kaya düştü', ev);
    } else if (c.health < MAX_HEALTH) {
      c.health++;
      ev.push('+1 can');
    } else ev.push('dinlendi');
    if (c.erzak > 0) c.erzak--;
    else {
      c.health = Math.max(0, c.health - 1);
      ev.push('aç kaldı: −1 can');
    }
    people[p] = c;
    events[p] = ev;
  }
  return { ...s, people, fire, phase: 'reveal', reveal: { stage: 'ada', jobs, cave, events }, ready: [], deadline: 0, phaseEnd: now ? now + REVEAL_MS : 0 };
}

/** Who gets on the boat: highest offer first, then more wood, more health, seat order. */
export function boarding(s: AdaState, bids: Record<PlayerId, number>, seats: number): PlayerId[] {
  const live = active(s);
  return live
    .slice()
    .sort((a, b) => bids[b] - bids[a] || s.people[b].wood - s.people[a].wood || s.people[b].health - s.people[a].health || s.order.indexOf(a) - s.order.indexOf(b))
    .slice(0, seats);
}

export function scoreOf(c: Castaway, rescued: boolean): number {
  return rescued ? c.treasure + c.erzak + RESCUE_BONUS : Math.floor(c.treasure / 2) + c.erzak;
}

function resolveRescue(s: AdaState, now: number): AdaState {
  const live = active(s);
  const bids: Record<PlayerId, number> = {};
  for (const p of live) {
    const b = s.choices[p];
    bids[p] = typeof b === 'number' ? Math.max(0, Math.min(s.people[p].erzak, Math.floor(b))) : 0;
  }
  const seats = seatsFor(s.fire, s.level, live.length);
  const rescued = boarding(s, bids, seats);
  const people = { ...s.people };
  for (const p of rescued) people[p] = { ...people[p], erzak: people[p].erzak - bids[p] };
  return { ...s, people, rescued, phase: 'reveal', reveal: { stage: 'kurtarma', bids, seats, rescued }, ready: [], deadline: 0, phaseEnd: now ? now + REVEAL_MS : 0 };
}

function resolve(s: AdaState, now: number): AdaState {
  if (s.stage === 'enkaz') return resolveWreck(s, now);
  if (s.stage === 'ada') return resolveDay(s, now);
  return resolveRescue(s, now);
}

function finish(s: AdaState): AdaState {
  const final = Object.fromEntries(s.order.map((p) => [p, scoreOf(s.people[p], s.rescued.includes(p))]));
  return { ...s, stage: 'over', phase: 'reveal', final, deadline: 0, phaseEnd: 0, ready: [] };
}

/** Move on from an intro or a reveal. */
function advance(s: AdaState, now: number): AdaState {
  if (s.phase === 'intro') return startChoose(s, now);
  if (s.stage === 'enkaz') {
    if (s.round + 1 < WRECK_ROUNDS) {
      const t = { ...s, round: s.round + 1 };
      return startChoose({ ...t, crates: makeCrates(rngFor(t, 100 + t.round), active(t).length, t.round), reveal: null }, now);
    }
    return startStage(s, 'ada', now);
  }
  if (s.stage === 'ada') {
    if (s.round + 1 < s.days) return startChoose({ ...s, round: s.round + 1, reveal: null }, now);
    return startStage(s, 'kurtarma', now);
  }
  if (s.stage === 'kurtarma') return finish(s);
  return s;
}

function valid(s: AdaState, by: PlayerId, a: AdaAction): number | Job | null {
  if (s.stage === 'enkaz' && a.t === 'pick') return Number.isInteger(a.crate) && a.crate >= 0 && a.crate < s.crates.length ? a.crate : null;
  if (s.stage === 'ada' && a.t === 'job') return JOBS.includes(a.job) && (a.job === 'dinlen' || s.people[by].health > 0) ? a.job : null;
  if (s.stage === 'kurtarma' && a.t === 'bid') return Number.isInteger(a.amount) && a.amount >= 0 && a.amount <= s.people[by].erzak ? a.amount : null;
  return null;
}

export function act(s: AdaState, by: PlayerId, a: AdaAction, now = 0): AdaState | null {
  if (!a || !active(s).includes(by) || s.stage === 'over') return null;
  if (a.t === 'next') {
    if (s.phase === 'choose' || s.ready.includes(by)) return null;
    const ready = [...s.ready, by];
    return active(s).every((p) => ready.includes(p)) ? advance({ ...s, ready: [] }, now) : { ...s, ready };
  }
  if (s.phase !== 'choose') return null;
  const choice = valid(s, by, a);
  if (choice === null) return null;
  const t: AdaState = { ...s, choices: { ...s.choices, [by]: choice }, done: s.done.includes(by) ? s.done : [...s.done, by] };
  return active(t).every((p) => t.done.includes(p)) ? resolve(t, now) : t;
}

export function tick(s: AdaState, now: number): AdaState {
  if (s.stage === 'over') return s;
  if (s.phase === 'choose') {
    if (!s.deadline) return { ...s, deadline: now + CHOOSE_MS };
    return now >= s.deadline ? resolve(s, now) : s;
  }
  if (!s.phaseEnd) return { ...s, phaseEnd: now + (s.phase === 'intro' ? INTRO_MS : REVEAL_MS) };
  return now >= s.phaseEnd ? advance(s, now) : s;
}

export function drop(s: AdaState, id: PlayerId, now: number): AdaState {
  if (s.gone.includes(id) || !s.order.includes(id)) return s;
  const t: AdaState = { ...s, gone: [...s.gone, id], done: s.done.filter((p) => p !== id), ready: s.ready.filter((p) => p !== id) };
  if (t.stage === 'over') return t;
  if (active(t).length < MIN_PLAYERS) return finish(t);
  if (t.phase === 'choose' && active(t).every((p) => t.done.includes(p))) return resolve(t, now);
  if (t.phase !== 'choose' && active(t).every((p) => t.ready.includes(p))) return advance({ ...t, ready: [] }, now);
  return t;
}

export function result(s: AdaState): GameResult | null {
  if (s.stage !== 'over' || !s.final) return null;
  return rankByScore(active(s), s.final, s.gone);
}

export function publicView(s: AdaState): AdaState {
  return { ...s, choices: {}, seed: 0 };
}

export function privateView(s: AdaState, id: PlayerId): { mine: number | Job } | null {
  if (s.phase !== 'choose' || s.choices[id] === undefined) return null;
  return { mine: s.choices[id] };
}

/** A new host does not know this phase's choices: everyone chooses again. */
export function restore(pub: AdaState, seed = secretSeed()): AdaState {
  const s: AdaState = { ...pub, seed, epoch: pub.epoch + 1 };
  return s.phase === 'choose' ? { ...s, choices: {}, done: [] } : s;
}
