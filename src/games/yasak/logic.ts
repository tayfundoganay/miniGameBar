import { createRng, secretSeed, shuffle, type Rng } from '../../core/rng';
import { splitAlternate, teamOf, teamResult } from '../../core/teams';
import { cleanText, editDistance, fold, normalize } from '../../core/text';
import type { GameResult, PlayerId } from '../../core/types';
import { preferFresh, remember } from '../../core/recent';
import { CARDS } from './cards';

/**
 * Yasak Kelime: teams take turns. One player of the team describes a secret
 * word to their teammates without saying the word or its five forbidden
 * words. Clues are typed in the game (the host checks them), guesses too.
 * Friends on a voice call can play out loud: the describer confirms a right
 * guess with "Bildi!" and the other team, who also sees the card, presses
 * "Dıt!" when a forbidden word is said.
 *
 * A right guess is +1 for the describing team; a forbidden word is +1 for
 * the other team. The word list order is secret (host only).
 */

export const TURN_MS = [75_000, 60_000, 45_000] as const;
export const READY_MS = 6_000;
export const PASSES = 3;
export const BUZZES = 3;
export const MAX_CLUE = 80;
export const MAX_GUESS = 30;
/** Lines kept in the feed. */
export const FEED = 14;

export type Phase = 'ready' | 'play' | 'over';

export interface Line {
  id: number;
  by: PlayerId;
  kind: 'clue' | 'guess' | 'ok' | 'pass' | 'taboo' | 'buzz';
  text: string;
}

export interface Done {
  word: string;
  kind: 'ok' | 'pass' | 'taboo';
  team: number;
}

export interface YasakState {
  level: number;
  teams: PlayerId[][];
  gone: PlayerId[];
  /** Turns per team. */
  turnsEach: number;
  /** 0-based turn number; teams alternate, team 0 first. */
  turn: number;
  /** How many turns each team has described (picks the next describer). */
  told: [number, number];
  phase: Phase;
  phaseEnd: number;
  describer: PlayerId | null;
  /** Host only: shuffled card numbers and the position of the current card. */
  deck: number[];
  pos: number;
  seed: number;
  passes: number;
  buzzes: number;
  score: [number, number];
  feed: Line[];
  lineId: number;
  /** Words finished this turn and before (revealed once done). */
  done: Done[];
}

export type YasakAction =
  | { t: 'start' }
  | { t: 'clue'; text: string }
  | { t: 'guess'; text: string }
  | { t: 'pass' }
  | { t: 'got' }
  | { t: 'buzz' };

export interface YasakSecret {
  word: string;
  taboo: string[];
}

export const team = (s: YasakState) => s.turn % 2;
const live = (s: YasakState, t: number) => s.teams[t].filter((p) => !s.gone.includes(p));

/** Is a forbidden word (or the word itself) in the clue? Endings count: "denizde" says "deniz". */
export function saysForbidden(clue: string, words: string[]): string | null {
  const tokens = normalize(clue).split(' ').map(fold).filter(Boolean);
  const whole = fold(clue);
  for (const w of words) {
    const f = fold(w);
    if (!f) continue;
    if (f.length >= 5 && whole.includes(f)) return w;
    const stem = f.length <= 4 ? f : f.slice(0, Math.max(4, f.length - 2));
    if (normalize(w).includes(' ')) {
      if (whole.includes(f)) return w;
      continue;
    }
    if (tokens.some((t) => (f.length <= 3 ? t === f : t.startsWith(stem)))) return w;
  }
  return null;
}

/** A guess hits the word (typos and endings forgiven). */
export function guessed(guess: string, word: string): boolean {
  const g = fold(guess);
  const w = fold(word);
  if (!g) return false;
  if (g === w) return true;
  if (w.length >= 4 && g.startsWith(w) && g.length - w.length <= 3) return true;
  return w.length >= 5 && editDistance(g, w) <= 1;
}

function deckFor(seed: number): number[] {
  // Cards this device showed in recent games go to the bottom of the deck.
  return preferFresh('yasak', shuffle(createRng(seed), CARDS.map((_, i) => i)), (i) => CARDS[i][0]);
}

export function card(s: YasakState): YasakSecret | null {
  if (!s.deck.length) return null;
  const [word, taboo] = CARDS[s.deck[s.pos % s.deck.length]];
  return { word, taboo };
}

export function initTeams(teams: PlayerId[][], _rng: Rng, level = 1, now = 0, seed = secretSeed()): YasakState {
  const lvl = Math.max(0, Math.min(2, Math.round(level) || 0));
  const s: YasakState = {
    level: lvl,
    teams: teams.map((t) => t.slice()),
    gone: [],
    turnsEach: Math.max(teams[0].length, teams[1].length),
    turn: 0,
    told: [0, 0],
    phase: 'ready',
    phaseEnd: 0,
    describer: null,
    deck: deckFor(seed),
    pos: 0,
    seed,
    passes: PASSES,
    buzzes: BUZZES,
    score: [0, 0],
    feed: [],
    lineId: 0,
    done: [],
  };
  return startTurn(s, 0, now);
}

export const init = (players: PlayerId[], rng: Rng, level = 1, now = 0) => initTeams(splitAlternate(players), rng, level, now);

function startTurn(s: YasakState, turn: number, now: number): YasakState {
  if (turn >= s.turnsEach * 2) return { ...s, phase: 'over', phaseEnd: 0, describer: null };
  const t = turn % 2;
  const members = live(s, t);
  if (!members.length) return { ...s, phase: 'over', phaseEnd: 0, describer: null };
  const describer = members[s.told[t] % members.length];
  return {
    ...s,
    turn,
    phase: 'ready',
    phaseEnd: now ? now + READY_MS : 0,
    describer,
    passes: PASSES,
    buzzes: BUZZES,
    feed: [],
  };
}

function say(s: YasakState, by: PlayerId, kind: Line['kind'], text: string): YasakState {
  return { ...s, feed: [...s.feed, { id: s.lineId + 1, by, kind, text }].slice(-FEED), lineId: s.lineId + 1 };
}

/** The current word is finished: score it and draw the next card. */
function finishWord(s: YasakState, by: PlayerId, kind: Done['kind']): YasakState {
  const c = card(s);
  const t = team(s);
  const score: [number, number] = [...s.score];
  if (kind === 'ok') score[t] += 1;
  if (kind === 'taboo') score[1 - t] += 1;
  const done = c ? [...s.done, { word: c.word, kind, team: t }] : s.done;
  if (c) remember('yasak', [c.word]);
  let pos = s.pos + 1;
  let deck = s.deck;
  let seed = s.seed;
  if (pos >= deck.length) {
    // Every card was used: shuffle again.
    seed = (seed * 1664525 + 1013904223) >>> 0;
    deck = deckFor(seed);
    pos = 0;
  }
  const label = kind === 'ok' ? `✅ ${c?.word}` : kind === 'pass' ? `⏭ ${c?.word}` : `🚫 ${c?.word}`;
  return say({ ...s, score, done, pos, deck, seed }, by, kind, label);
}

export function act(s: YasakState, by: PlayerId, a: YasakAction, now = 0): YasakState | null {
  if (!a || typeof a !== 'object' || s.phase === 'over' || s.gone.includes(by)) return null;
  const myTeam = teamOf(s.teams, by);
  if (myTeam < 0) return null;
  const t = team(s);
  const describing = by === s.describer;
  if (a.t === 'start') {
    if (s.phase !== 'ready' || !describing) return null;
    return { ...s, phase: 'play', phaseEnd: now + TURN_MS[s.level] };
  }
  if (s.phase !== 'play') return null;
  const c = card(s);
  if (!c) return null;
  if (a.t === 'clue') {
    if (!describing) return null;
    const text = cleanText(a.text, MAX_CLUE);
    if (!text) return null;
    const hit = saysForbidden(text, [c.word, ...c.taboo]);
    if (hit) return finishWord(say(s, by, 'clue', text), by, 'taboo');
    return say(s, by, 'clue', text);
  }
  if (a.t === 'guess') {
    if (describing || myTeam !== t) return null;
    const text = cleanText(a.text, MAX_GUESS);
    if (!text) return null;
    const next = say(s, by, 'guess', text);
    return guessed(text, c.word) ? finishWord(next, by, 'ok') : next;
  }
  if (a.t === 'got') return describing ? finishWord(s, by, 'ok') : null;
  if (a.t === 'pass') {
    if (!describing || s.passes <= 0) return null;
    return finishWord({ ...s, passes: s.passes - 1 }, by, 'pass');
  }
  if (a.t === 'buzz') {
    if (myTeam === t || s.buzzes <= 0) return null;
    return finishWord(say({ ...s, buzzes: s.buzzes - 1 }, by, 'buzz', 'Dıt! 🚨'), by, 'taboo');
  }
  return null;
}

function endTurn(s: YasakState, now: number): YasakState {
  const t = team(s);
  const told: [number, number] = [...s.told];
  told[t] += 1;
  return startTurn({ ...s, told }, s.turn + 1, now);
}

export function tick(s: YasakState, now: number): YasakState {
  if (s.phase === 'over') return s;
  if (!s.phaseEnd) return { ...s, phaseEnd: now + (s.phase === 'ready' ? READY_MS : TURN_MS[s.level]) };
  if (now < s.phaseEnd) return s;
  if (s.phase === 'ready') return { ...s, phase: 'play', phaseEnd: now + TURN_MS[s.level] };
  return endTurn(s, now);
}

export function drop(s: YasakState, id: PlayerId, now: number): YasakState {
  if (s.gone.includes(id) || teamOf(s.teams, id) < 0) return s;
  const t: YasakState = { ...s, gone: [...s.gone, id] };
  if (t.phase === 'over') return t;
  if (live(t, 0).length === 0 || live(t, 1).length === 0) return { ...t, phase: 'over', phaseEnd: 0 };
  // The describer left: the turn goes to the next team.
  if (id === s.describer) return endTurn(t, now);
  return t;
}

export function result(s: YasakState): GameResult | null {
  if (s.phase !== 'over') return null;
  const score: [number, number] = [...s.score];
  if (live(s, 0).length === 0 && score[0] >= score[1]) score[0] = score[1] - 1;
  if (live(s, 1).length === 0 && score[1] >= score[0]) score[1] = score[0] - 1;
  return teamResult(s.teams, score, s.gone, 'kelime');
}

// ---------- Hidden info ----------

export function publicView(s: YasakState): YasakState {
  return { ...s, deck: [], seed: 0 };
}

/** The describer and the other team see the card; the guessers do not. */
export function privateView(s: YasakState, id: PlayerId): YasakSecret | null {
  if (s.phase !== 'play' || s.gone.includes(id)) return null;
  const mine = teamOf(s.teams, id);
  if (mine < 0 || (mine === team(s) && id !== s.describer)) return null;
  return card(s);
}

/** A new host does not know the deck: shuffle a fresh one. */
export function restore(pub: YasakState, seed = secretSeed()): YasakState {
  return { ...pub, deck: deckFor(seed), pos: 0, seed, phaseEnd: 0 };
}
