import { createRng, pick, randInt, shuffle, type Rng } from '../../core/rng';
import { splitAlternate, teamOf, teamResult } from '../../core/teams';
import type { GameResult, PlayerId } from '../../core/types';
import { cannonAt, crateSpot, makeMap, placePortals } from './maps';
import { MODES, MODE_IDS, type ModeId } from './modes';
import {
  SEA,
  W,
  carve,
  clamp,
  fly,
  gravity,
  launch,
  round1,
  supportY,
  topAt,
  type AmmoId,
  type Cannon,
  type Flight,
  type World,
} from './physics';

/**
 * Top Savaşı Deluxe: the artillery duel of Top Savaşı on random block maps.
 * Everyone votes for one of three random maps; each map mode has its own rule
 * (sinking islands, castle walls, an erupting volcano, sliding ice, a cave
 * roof, portals, a black hole). Crates on the field hold special shells.
 *
 * The host simulates every shot and stores its path, so all screens play the
 * same flight. Teams take strict turns, whatever their sizes.
 */

export const HP = 100;
export const VOTE_MS = 20_000;
export const AIM_MS = 35_000;
/** Screen time of one flight step. */
export const STEP_MS = 10;
/** Time to look at the damage after the last shell landed. */
export const SETTLE_MS = 1_700;
/** The first turn waits for the map to be shown. */
export const INTRO_MS = 3_000;
/** Shots per player per level, and when it is one against one. */
export const SHOTS = [3, 4, 5] as const;
export const DUEL_SHOTS = [6, 7, 8] as const;
export const WIND_MAX = [0, 6, 10] as const;
export const HEAL = 30;
/** The volcano erupts after every n-th shot. */
export const ERUPT_EVERY = 3;
export const LAVA_ROCKS = 4;
/** Falling further than this hurts. */
const SAFE_FALL = 8;
/** Stones from the cave roof. */
const ROOF_DMG = 16;
const ROOF_WIDTH = 9;

export interface Ammo {
  name: string;
  icon: string;
  text: string;
  /** Biggest damage, how far it reaches, and the size of the crater. */
  dmg: number;
  blast: number;
  crater: number;
}

export const AMMO: Record<AmmoId, Ammo> = {
  normal: { name: 'Gülle', icon: '⚫', text: 'Sınırsız, her zaman hazır', dmg: 45, blast: 12, crater: 6 },
  dev: { name: 'Dev Bomba', icon: '💣', text: 'Büyük patlama, büyük çukur', dmg: 60, blast: 18, crater: 10 },
  uclu: { name: 'Üçlü', icon: '🔱', text: 'Üç küçük mermi birden', dmg: 26, blast: 10, crater: 4.5 },
  delici: { name: 'Delici', icon: '🔩', text: 'Duvarı ve toprağı delip içeride patlar', dmg: 50, blast: 12, crater: 6 },
  seken: { name: 'Seken', icon: '🏀', text: 'İki kez seker, sonra patlar', dmg: 50, blast: 13, crater: 6 },
};
const LAVA: Pick<Ammo, 'dmg' | 'blast' | 'crater'> = { dmg: 28, blast: 11, crater: 4 };

export type Special = Exclude<AmmoId, 'normal'>;
export const SPECIALS: Special[] = ['dev', 'uclu', 'delici', 'seken'];
export type CrateKind = Special | 'tamir';
export const crateIcon = (k: CrateKind) => (k === 'tamir' ? '🔧' : AMMO[k].icon);
export const crateName = (k: CrateKind) => (k === 'tamir' ? `Tamir +${HEAL}` : AMMO[k].name);

export interface Crate {
  id: number;
  x: number;
  y: number;
  k: CrateKind;
}

export interface Shot {
  id: number;
  /** Null for the volcano. */
  by: PlayerId | null;
  ammo: AmmoId | 'lava';
  angle: number;
  power: number;
  flights: Flight[];
  /** Health lost, falls included. */
  damage: Record<PlayerId, number>;
  /** Cannons that sank or fell into space. */
  lost: PlayerId[];
  got: CrateKind[];
}

export type Phase = 'vote' | 'aim' | 'fly' | 'over';

export interface DeluxeState {
  level: number;
  teams: PlayerId[][];
  gone: PlayerId[];
  phase: Phase;
  phaseEnd: number;
  seed: number;
  /** Three random maps to vote on. */
  options: { mode: ModeId; seed: number }[];
  votes: Record<PlayerId, number>;
  /** Index of the chosen map, -1 while voting. */
  chosen: number;
  mode: ModeId;
  cols: string[];
  hole: [number, number] | null;
  portals: [number, number][] | null;
  /** Where lava falls after this shot. */
  marks: number[];
  cannons: Record<PlayerId, Cannon>;
  bag: Record<PlayerId, Record<Special, number>>;
  crates: Crate[];
  crateId: number;
  turn: PlayerId | null;
  /** Last player of each team who had a turn. */
  prev: (PlayerId | null)[];
  turns: number;
  maxTurns: number;
  wind: number;
  last: Shot | null;
  shotId: number;
}

export type DeluxeAction = { t: 'vote'; i: number } | { t: 'fire'; angle: number; power: number; ammo: AmmoId };

const rngFor = (s: Pick<DeluxeState, 'seed'>, salt: number) => createRng((s.seed ^ Math.imul(salt + 7, 0x9e3779b1)) >>> 0);
export const world = (s: DeluxeState): World => ({ mode: s.mode, cols: s.cols, cannons: s.cannons, gone: s.gone, wind: s.wind, portals: s.portals, hole: s.hole });
/** Cannons of the bigger team: the map has this many places per side. */
export const seatsPerSide = (teams: PlayerId[][]) => Math.max(1, ...teams.map((t) => t.length));
export const inGame = (s: DeluxeState) => s.teams.flat().filter((p) => !s.gone.includes(p));
export const alive = (s: DeluxeState, p: PlayerId) => !s.gone.includes(p) && (s.cannons[p]?.hp ?? 0) > 0;
const teamAlive = (s: DeluxeState, t: number) => s.teams[t].some((p) => (s.phase === 'vote' ? !s.gone.includes(p) : alive(s, p)));
export const teamHp = (s: DeluxeState, t: number) => s.teams[t].reduce((n, p) => n + (alive(s, p) ? s.cannons[p].hp : 0), 0);
/** Health of each cannon at the start: a smaller team is tougher, so both teams have about the same total. */
const startHp = (teams: PlayerId[][], t: number) => Math.round((HP * seatsPerSide(teams)) / Math.max(1, teams[t].length));
/** Health left as a share (0-100) of what the team started with, to one decimal. */
export const teamHpPct = (s: DeluxeState, t: number, hp = teamHp(s, t)) => Math.round((hp / Math.max(1, startHp(s.teams, t) * s.teams[t].length)) * 1000) / 10;
/** How long a shot plays on screen, without the pause after it. */
export const flightMs = (shot: Shot) => Math.max(...shot.flights.map((f) => f.steps)) * STEP_MS;

export function initTeams(teams: PlayerId[][], rng: Rng, level = 1, now = 0): DeluxeState {
  const lvl = clamp(Math.round(level) || 0, 0, 2);
  const n = seatsPerSide(teams);
  return {
    level: lvl,
    teams: teams.map((t) => t.slice()),
    gone: [],
    phase: 'vote',
    phaseEnd: now ? now + VOTE_MS : 0,
    seed: Math.floor(rng() * 0xffffffff) >>> 0,
    options: shuffle(rng, MODE_IDS)
      .slice(0, 3)
      .map((mode) => ({ mode, seed: Math.floor(rng() * 0xffffffff) >>> 0 })),
    votes: {},
    chosen: -1,
    mode: 'tepeler',
    cols: [],
    hole: null,
    portals: null,
    marks: [],
    cannons: {},
    bag: {},
    crates: [],
    crateId: 0,
    turn: null,
    prev: [null, null],
    turns: 0,
    maxTurns: (n === 1 ? DUEL_SHOTS : SHOTS)[lvl] * n * 2,
    wind: 0,
    last: null,
    shotId: 0,
  };
}

export const init = (players: PlayerId[], rng: Rng, level = 1, now = 0) => initTeams(splitAlternate(players), rng, level, now);

/** The vote is over: builds the map and puts the cannons on it. */
export function begin(s: DeluxeState, now: number): DeluxeState {
  const count = s.options.map((_, i) => inGame(s).filter((p) => s.votes[p] === i).length);
  const most = Math.max(...count);
  const rng = rngFor(s, -1);
  const chosen = pick(
    rng,
    s.options.map((_, i) => i).filter((i) => count[i] === most),
  );
  const { mode, seed } = s.options[chosen];
  const n = seatsPerSide(s.teams);
  const map = makeMap(mode, seed, n);
  const cannons: DeluxeState['cannons'] = {};
  const bag: DeluxeState['bag'] = {};
  // Everybody starts with the same two special shells.
  const gift = shuffle(rng, SPECIALS).slice(0, 2);
  s.teams.forEach((members, t) => {
    // A smaller team stands on random places and is tougher, so both teams have about the same health.
    const xs = shuffle(rng, map.xs).slice(0, members.length).sort((a, b) => a - b);
    const hp = startHp(s.teams, t);
    members.forEach((p, i) => {
      cannons[p] = cannonAt(map.cols, t === 0 ? xs[i] : W - xs[i], t, hp);
      bag[p] = { dev: 0, uclu: 0, delici: 0, seken: 0 };
      for (const k of gift) bag[p][k] = 1;
    });
  });
  const t: DeluxeState = { ...s, phase: 'aim', chosen, mode, cols: map.cols, hole: map.hole, cannons, bag };
  return nextTurn(t, now + INTRO_MS);
}

/** Drops new crates until the mode's number is reached: all at once at the start, then one per turn. */
function addCrates(s: DeluxeState, rng: Rng, n: number): DeluxeState {
  const crates = s.crates.slice();
  let { crateId } = s;
  for (let i = 0; i < n && crates.length < MODES[s.mode].crates; i++) {
    const taken = [...inGame(s).filter((p) => alive(s, p)).map((p) => s.cannons[p].x), ...crates.map((c) => c.x), ...(s.hole ? [s.hole[0]] : [])];
    const spot = crateSpot(s.mode, s.cols, taken, rng);
    if (!spot) break;
    crates.push({ id: ++crateId, x: spot[0], y: spot[1], k: rng() < 0.25 ? 'tamir' : pick(rng, SPECIALS) });
  }
  return { ...s, crates, crateId };
}

const over = (s: DeluxeState): DeluxeState => ({ ...s, turn: null, marks: [], phase: 'over', phaseEnd: 0 });

/** Gives the turn to the next living player of the other team and sets up wind, portals, marks and crates. */
function nextTurn(s: DeluxeState, now: number): DeluxeState {
  if (!teamAlive(s, 0) || !teamAlive(s, 1) || s.turns >= s.maxTurns) return over(s);
  const rng = rngFor(s, s.turns);
  const t = (Math.floor(s.seed / 2) + s.turns) % 2;
  const team = s.teams[t];
  const i = s.prev[t] ? team.indexOf(s.prev[t]!) : -1;
  const turn = team.map((_, k) => team[(i + 1 + k) % team.length]).find((p) => alive(s, p))!;
  const max = Math.round(WIND_MAX[s.level] * MODES[s.mode].wind);
  const next: DeluxeState = {
    ...s,
    turn,
    prev: s.prev.map((p, k) => (k === t ? turn : p)),
    wind: Math.round((rng() * 2 - 1) * max),
    portals: s.mode === 'portal' ? placePortals(s.cols, rng) : null,
    marks: s.mode === 'yanardag' && s.turns % ERUPT_EVERY === ERUPT_EVERY - 1 ? lavaMarks(rng) : [],
    phase: 'aim',
    phaseEnd: now + AIM_MS,
  };
  return addCrates(next, rng, s.turns === 0 ? 9 : 1);
}

/** Two rocks on each side, mirrored so the volcano is fair. */
function lavaMarks(rng: Rng): number[] {
  const a = randInt(rng, 8, 42);
  const b = a + randInt(rng, 14, 30);
  return [a, b, W - b, W - a];
}

function lavaFlight(s: DeluxeState, x: number, i: number): Flight {
  const from: [number, number] = [W / 2, topAt(s.cols, W / 2) + 2];
  const g = gravity(s.mode);
  const vy = 2 + (i % 2) * 0.35;
  // Aim at the ground at the mark: solve the height for the time in the air.
  const drop = from[1] - Math.max(0, supportY(s.cols, x, topAt(s.cols, x)));
  const time = (vy + Math.sqrt(vy * vy + 2 * g * Math.max(0, drop))) / g;
  return launch(world(s), from, [(x - from[0]) / time, vy], { lava: true });
}

/** Where a cannon at `c` ends up after a push on ice. */
function slide(s: DeluxeState, cols: string[], p: PlayerId, c: Cannon, push: number): Cannon {
  let { x, y } = c;
  const dir = Math.sign(push);
  for (let i = 0; i < Math.abs(push); i++) {
    const nx = x + dir;
    if (nx < 5 || nx > W - 5) break;
    if (Object.entries(s.cannons).some(([q, o]) => q !== p && alive(s, q) && Math.abs(o.x - nx) < 7 && Math.abs(o.x - nx) < Math.abs(o.x - x))) break;
    const ny = supportY(cols, nx, y + 2);
    // One cube is a step it slides over; more is a wall.
    if (supportY(cols, nx, y + 8) > y + 2 || ny < 0) break;
    x = nx;
    y = ny;
  }
  return { ...c, x: round1(x), y };
}

function explode(s: DeluxeState, by: PlayerId | null, spec: Pick<Ammo, 'dmg' | 'blast' | 'crater'>, hit: [number, number], shot: Shot): DeluxeState {
  const [hx, hy] = hit;
  const cols = carve(s.cols, hit, spec.crater);
  const cannons = { ...s.cannons };
  let bag = s.bag;
  const hurt = (p: PlayerId, n: number) => {
    const c = cannons[p];
    const dmg = Math.min(c.hp, Math.round(n));
    if (dmg <= 0) return;
    shot.damage[p] = (shot.damage[p] ?? 0) + dmg;
    cannons[p] = { ...c, hp: c.hp - dmg };
    if (by && c.team !== cannons[by].team) cannons[by] = { ...cannons[by], dealt: cannons[by].dealt + dmg };
  };
  const living = Object.keys(cannons).filter((p) => alive(s, p));
  // Stones come down when the roof of the cave is hit.
  const roof = s.mode === 'magara' && hy > 40;
  for (const p of living) {
    const c = cannons[p];
    const d = Math.hypot(c.x - hx, c.y + 2 - hy);
    // Right on the cannon counts as a full hit.
    if (d < spec.blast) hurt(p, spec.dmg * Math.min(1, 1.25 * (1 - d / spec.blast)));
    else if (roof && Math.abs(c.x - hx) < ROOF_WIDTH) hurt(p, ROOF_DMG);
    if (s.mode === 'buzul' && d < spec.blast && cannons[p].hp > 0) {
      const push = Math.round(14 * (1 - d / spec.blast)) + 2;
      cannons[p] = slide({ ...s, cannons }, cols, p, cannons[p], c.x === hx ? 0 : Math.sign(c.x - hx) * push);
    }
  }
  const crates: Crate[] = [];
  for (const c of s.crates) {
    if (Math.hypot(c.x - hx, c.y + 2 - hy) < Math.max(9, spec.blast * 0.8)) {
      // The volcano destroys crates; a player who hits one gets what is inside.
      if (!by) continue;
      shot.got.push(c.k);
      if (c.k === 'tamir') {
        if (cannons[by].hp > 0) cannons[by] = { ...cannons[by], hp: Math.min(cannons[by].max, cannons[by].hp + HEAL) };
      } else bag = { ...bag, [by]: { ...bag[by], [c.k]: bag[by][c.k] + 1 } };
      continue;
    }
    const y = supportY(cols, c.x, c.y + 2);
    if (y >= 0 && !(s.mode === 'adalar' && y < SEA)) crates.push(y === c.y ? c : { ...c, y });
  }
  // Whatever lost its ground falls.
  for (const p of living) {
    const c = cannons[p];
    if (c.hp <= 0) continue;
    const y = supportY(cols, c.x, c.y + 4);
    if (y < 0 || (s.mode === 'adalar' && y < SEA)) {
      hurt(p, c.hp);
      cannons[p] = { ...cannons[p], y: 0 };
      shot.lost.push(p);
    } else if (y !== c.y) {
      hurt(p, Math.min(20, c.y - y - SAFE_FALL));
      cannons[p] = { ...cannons[p], y };
    }
  }
  return { ...s, cols, cannons, bag, crates };
}

/** Flies the shells, applies every explosion in landing order and starts the show. */
function shoot(s: DeluxeState, shot: Shot, spec: Pick<Ammo, 'dmg' | 'blast' | 'crater'>, now: number): DeluxeState {
  let t = s;
  for (const f of shot.flights.slice().sort((a, b) => a.steps - b.steps)) if (f.hit) t = explode(t, shot.by, spec, f.hit, shot);
  return { ...t, last: shot, shotId: shot.id, phase: 'fly', phaseEnd: now + flightMs(shot) + SETTLE_MS };
}

const newShot = (s: DeluxeState): Shot => ({ id: s.shotId + 1, by: null, ammo: 'lava', angle: 0, power: 0, flights: [], damage: {}, lost: [], got: [] });

export function fire(s: DeluxeState, by: PlayerId, angle: number, power: number, ammo: AmmoId, now: number): DeluxeState {
  const angles = ammo === 'uclu' ? [angle - 5, angle, angle + 5] : [angle];
  const shot: Shot = { ...newShot(s), by, ammo, angle, power, flights: angles.map((a) => fly(world(s), by, a, power, { ammo })) };
  const bag = ammo === 'normal' ? s.bag : { ...s.bag, [by]: { ...s.bag[by], [ammo]: s.bag[by][ammo] - 1 } };
  return shoot({ ...s, bag }, shot, AMMO[ammo], now);
}

function erupt(s: DeluxeState, now: number): DeluxeState {
  return shoot({ ...s, marks: [] }, { ...newShot(s), flights: s.marks.map((x, i) => lavaFlight(s, x, i)) }, LAVA, now);
}

export function act(s: DeluxeState, by: PlayerId, a: DeluxeAction, now = 0): DeluxeState | null {
  if (!a || s.gone.includes(by) || teamOf(s.teams, by) < 0) return null;
  if (a.t === 'vote') {
    if (s.phase !== 'vote' || !Number.isInteger(a.i) || !s.options[a.i] || s.votes[by] === a.i) return null;
    const next = { ...s, votes: { ...s.votes, [by]: a.i } };
    return allVoted(next) ? begin(next, now) : next;
  }
  if (a.t !== 'fire' || s.phase !== 'aim' || s.turn !== by || !alive(s, by)) return null;
  if (!Number.isFinite(a.angle) || !Number.isFinite(a.power)) return null;
  if (a.ammo !== 'normal' && !(SPECIALS.includes(a.ammo) && s.bag[by][a.ammo] > 0)) return null;
  return fire(s, by, clamp(Math.round(a.angle), 5, 85), clamp(Math.round(a.power), 10, 100), a.ammo, now);
}

const allVoted = (s: DeluxeState) => inGame(s).every((p) => s.votes[p] !== undefined);

/** The shot (or the lost turn) is done: the volcano may answer, then the next player aims. */
function afterShot(s: DeluxeState, now: number): DeluxeState {
  const t = s.last?.by === null && s.phase === 'fly' ? s : { ...s, turns: s.turns + 1 };
  if (t.marks.length && teamAlive(t, 0) && teamAlive(t, 1)) return erupt(t, now);
  return nextTurn(t, now);
}

export function tick(s: DeluxeState, now: number): DeluxeState {
  if (s.phase === 'over') return s;
  if (!s.phaseEnd) return { ...s, phaseEnd: now + (s.phase === 'vote' ? VOTE_MS : AIM_MS) };
  if (now < s.phaseEnd) return s;
  return s.phase === 'vote' ? begin(s, now) : afterShot(s, now);
}

export function drop(s: DeluxeState, id: PlayerId, now: number): DeluxeState {
  if (s.gone.includes(id) || teamOf(s.teams, id) < 0) return s;
  const t: DeluxeState = { ...s, gone: [...s.gone, id] };
  if (t.phase === 'over') return t;
  if (!teamAlive(t, 0) || !teamAlive(t, 1)) return over(t);
  if (t.phase === 'vote') return allVoted(t) ? begin(t, now) : t;
  return t.turn === id && t.phase === 'aim' ? afterShot(t, now) : t;
}

export function result(s: DeluxeState): GameResult | null {
  if (s.phase !== 'over') return null;
  // Someone may win before the map is even chosen, when the others leave.
  const hp = (t: number) => (s.chosen < 0 ? s.teams[t].filter((p) => !s.gone.includes(p)).length * startHp(s.teams, t) : teamHp(s, t));
  // Like Top Savaşı: each team scores the share of enemy health it took. The
  // team with more of its own left wins, and a narrow loss still pays well.
  const taken = (enemy: number) => Math.round((100 - teamHpPct(s, enemy, hp(enemy))) * 10) / 10;
  return teamResult(s.teams, [taken(1), taken(0)], s.gone, '% hasar');
}
