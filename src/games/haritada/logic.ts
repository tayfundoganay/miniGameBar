import { rankByScore } from '../../core/ranking';
import { preferFresh, remember } from '../../core/recent';
import { createRng, secretSeed, shuffle, type Rng } from '../../core/rng';
import type { GameResult, PlayerId } from '../../core/types';
import { napEnd, sleep, wake } from '../parti/asleep';
import { BIG, REST, SIGHTS, type Place } from './places';

/**
 * Haritada Bul: a place is named, everybody taps where it is on a blank map
 * of Türkiye. The closer the pin, the more points; the closest gets a bonus.
 */

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 12;
export const ROUNDS = [8, 10, 10];
export const GUESS_MS = [22_000, 18_000, 20_000];
export const REVEAL_MS = 8_000;
export const FULL = 100;
/** Pins this close count as a direct hit. */
export const HIT_KM = 15;
export const CLOSEST_BONUS = 15;

/** Map window in degrees. */
export const WEST = 25.4;
export const EAST = 45.1;
export const NORTH = 42.35;
export const SOUTH = 35.6;

export type Pin = [lon: number, lat: number];

export interface Reveal {
  place: Place;
  pins: Record<PlayerId, Pin>;
  km: Record<PlayerId, number>;
  gained: Record<PlayerId, number>;
  closest: PlayerId[];
}

export interface HaritaState {
  level: number;
  players: PlayerId[];
  gone: PlayerId[];
  /** Players who let the clock run out; nobody waits long for them. */
  asleep: PlayerId[];
  /** Null in the public copy. */
  plan: Place[] | null;
  rounds: number;
  /** 0-based. */
  round: number;
  /** Name of the place being asked. */
  ask: string;
  phase: 'guess' | 'reveal' | 'over';
  phaseEnd: number;
  /** Null in the public copy. */
  pins: Record<PlayerId, Pin> | null;
  placed: PlayerId[];
  /** Players happy with their pin; when all are, the round ends early. */
  ready: PlayerId[];
  scores: Record<PlayerId, number>;
  last: Reveal | null;
  /** Best single guess of the game. */
  best: { p: PlayerId; km: number; name: string } | null;
}

export type HaritaAction = { t: 'pin'; r: number; at: Pin } | { t: 'ready'; r: number };

export const active = (s: HaritaState) => s.players.filter((p) => !s.gone.includes(p));

export function distanceKm(a: Pin, b: Pin): number {
  const rad = Math.PI / 180;
  const dLat = (b[1] - a[1]) * rad;
  const dLon = (b[0] - a[0]) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * rad) * Math.cos(b[1] * rad) * Math.sin(dLon / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

/** 100 for a hit, about 50 at 120 km, next to nothing across the country. */
export const pointsFor = (km: number) => (km <= HIT_KM ? FULL : Math.round(FULL * Math.exp(-(km - HIT_KM) / 150)));

function choose(level: number, n: number, not: string[] = []): Place[] {
  const rng = createRng(secretSeed());
  const fresh = (pool: Place[]) => preferFresh('haritada', shuffle(rng, pool.filter((p) => !not.includes(p[0]))), (p) => p[0]);
  if (level === 0) return fresh(BIG).slice(0, n);
  const [easy, hard] = level === 1 ? [BIG, REST] : [REST, SIGHTS];
  const k = Math.round(n * 0.3);
  return shuffle(rng, [...fresh(easy).slice(0, k), ...fresh(hard).slice(0, n - k)]);
}

export function init(players: PlayerId[], _rng: Rng, level = 1, now = 0): HaritaState {
  const lvl = ROUNDS[level] ? level : 1;
  const plan = choose(lvl, ROUNDS[lvl]);
  remember('haritada', plan.map((p) => p[0]));
  return {
    level: lvl,
    players: players.slice(),
    gone: [],
    asleep: [],
    plan,
    rounds: plan.length,
    round: 0,
    ask: plan[0][0],
    phase: 'guess',
    phaseEnd: now ? now + GUESS_MS[lvl] + 4_000 : 0,
    pins: {},
    placed: [],
    ready: [],
    scores: Object.fromEntries(players.map((p) => [p, 0])),
    last: null,
    best: null,
  };
}

function reveal(s: HaritaState, now: number): HaritaState {
  const place = s.plan![s.round];
  const live = active(s);
  const pins = Object.fromEntries(live.filter((p) => s.pins![p]).map((p) => [p, s.pins![p]]));
  const km = Object.fromEntries(Object.entries(pins).map(([p, at]) => [p, Math.round(distanceKm(at, [place[1], place[2]]))]));
  const min = Math.min(...Object.values(km));
  const closest = live.filter((p) => km[p] === min);
  const gained = Object.fromEntries(live.map((p) => [p, p in km ? pointsFor(km[p]) + (closest.includes(p) ? CLOSEST_BONUS : 0) : 0]));
  const scores = { ...s.scores };
  for (const p of live) scores[p] += gained[p];
  const best = closest.length && (!s.best || min < s.best.km) ? { p: closest[0], km: min, name: place[0] } : s.best;
  return { ...s, scores, best, last: { place, pins, km, gained, closest }, pins: {}, placed: [], ready: [], phase: 'reveal', phaseEnd: now + REVEAL_MS };
}

function next(s: HaritaState, now: number): HaritaState {
  if (s.round >= s.rounds - 1) return { ...s, phase: 'over', phaseEnd: 0 };
  const round = s.round + 1;
  return { ...s, round, ask: s.plan![round][0], phase: 'guess', phaseEnd: now + GUESS_MS[s.level], pins: {}, placed: [], ready: [] };
}

const missing = (s: HaritaState) => active(s).filter((p) => !s.ready.includes(p));

function advance(s: HaritaState, now: number): HaritaState {
  if (s.phase === 'over' || !s.plan) return s;
  const wait = missing(s);
  if (wait.length) return { ...s, phaseEnd: napEnd(s.phaseEnd, now, wait, s.asleep) };
  return s.phase === 'guess' ? reveal(s, now) : next(s, now);
}

export function act(was: HaritaState, by: PlayerId, a: HaritaAction, now = 0): HaritaState | null {
  if (!a || !was.pins || a.r !== was.round || !active(was).includes(by)) return null;
  const s = { ...was, pins: was.pins, asleep: wake(was.asleep, by) };
  if (a.t === 'pin') {
    if (s.phase !== 'guess' || s.ready.includes(by) || !Array.isArray(a.at)) return null;
    const [lon, lat] = a.at;
    if (!(lon >= WEST && lon <= EAST && lat >= SOUTH && lat <= NORTH)) return null;
    const pin: Pin = [Math.round(lon * 1000) / 1000, Math.round(lat * 1000) / 1000];
    return { ...s, pins: { ...s.pins, [by]: pin }, placed: s.placed.includes(by) ? s.placed : [...s.placed, by] };
  }
  if (a.t === 'ready') {
    if (s.phase === 'over' || s.ready.includes(by) || (s.phase === 'guess' && !s.pins[by])) return null;
    return advance({ ...s, ready: [...s.ready, by] }, now);
  }
  return null;
}

export function tick(was: HaritaState, now: number): HaritaState {
  if (was.phase === 'over') return was;
  if (!was.phaseEnd) return { ...was, phaseEnd: now + (was.phase === 'guess' ? GUESS_MS[was.level] : REVEAL_MS) };
  if (now < was.phaseEnd) return was;
  const s = was.phase === 'guess' ? { ...was, asleep: sleep(was.asleep, active(was).filter((p) => !was.placed.includes(p))) } : was;
  return s.phase === 'guess' ? reveal(s, now) : next(s, now);
}

export function drop(s: HaritaState, id: PlayerId, now: number): HaritaState {
  if (s.gone.includes(id) || !s.players.includes(id)) return s;
  const not = (p: PlayerId) => p !== id;
  const t: HaritaState = { ...s, gone: [...s.gone, id], placed: s.placed.filter(not), ready: s.ready.filter(not) };
  if (t.phase === 'over') return t;
  return active(t).length < 2 ? { ...t, phase: 'over', phaseEnd: 0 } : advance(t, now);
}

export function result(s: HaritaState): GameResult | null {
  if (s.phase !== 'over') return null;
  return rankByScore(active(s), s.scores, s.gone, s.best ? `📍 Gecenin en iyi iğnesi: ${s.best.name}, sadece ${s.best.km} km sapma!` : undefined);
}

export const publicView = (s: HaritaState): HaritaState => ({ ...s, plan: null, pins: null });
export const privateView = (s: HaritaState, id: PlayerId): Pin | null => (s.phase === 'guess' ? (s.pins?.[id] ?? null) : null);

/** The plan left with the old host: the rest of the places are drawn again. */
export function restore(pub: HaritaState): HaritaState {
  if (pub.plan) return pub;
  const plan = choose(pub.level, pub.rounds, pub.last ? [pub.last.place[0]] : []);
  const s = { ...pub, plan, pins: {}, placed: [], ready: [] };
  return s.phase === 'guess' ? { ...s, ask: plan[s.round][0], phaseEnd: 0 } : s;
}
