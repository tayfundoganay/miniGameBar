import type { ComponentType } from 'preact';
import type { Rng } from './rng';
import type { TeamRule } from './teams';

export type PlayerId = string;

export interface Player {
  id: PlayerId;
  name: string;
  /** Index into the shared player color palette. */
  color: number;
  joinedAt: number;
  connected: boolean;
  /** When the player dropped out (ms epoch, host clock). Undefined while connected. */
  disconnectedAt?: number;
  /** Left on purpose (the "Çık" button), so nobody waits for them for long. */
  left?: boolean;
  /** Number of rounds this player took part in (used to rotate seats in small games). */
  roundsPlayed: number;
  /** Account level of a signed-in player; guests have none. */
  lvl?: number;
}

/** Final standing of a round: groups of tied players, best group first. */
export interface GameResult {
  ranking: PlayerId[][];
  /** Optional short line shown on the results screen, e.g. "Yatay dörtlü!". */
  summary?: string;
  /**
   * Optional in-game score per player (higher is better), e.g. points, gold or
   * stones. Used to pay points by performance (see `core/scoring.ts`): a narrow
   * loss earns almost as much as the win. Leave out players who left the game.
   */
  scores?: Record<PlayerId, number>;
  /**
   * Games the whole table plays together (no opposing side): how well the team
   * did, 0 to 1. Points then follow the team's success instead of comparing
   * team-mates with each other (see `coopPoints` in `core/scoring.ts`).
   */
  coop?: number;
}

/** How demanding a game is in general; shown as a badge and used by the lobby filter. */
export type Difficulty = 'kolay' | 'orta' | 'zor';

export const DIFFICULTIES: { id: Difficulty; label: string; icon: string }[] = [
  { id: 'kolay', label: 'Kolay', icon: '🟢' },
  { id: 'orta', label: 'Orta', icon: '🟡' },
  { id: 'zor', label: 'Zor', icon: '🔴' },
];

/**
 * Names of the levels a host can pick for games that support it (index = level).
 * Kâbus exists only in the games that describe a fourth level.
 */
export const LEVEL_NAMES = ['Çaylak', 'Usta', 'Efsane', 'Kâbus'] as const;
/** The extra level on top of Efsane: a new rule, not just more speed. */
export const NIGHTMARE = 3;
/** Level used when the host did not choose one. */
export const DEFAULT_LEVEL = 1;

/** Short, simple "how to play" guide shown in the lobby, in game and between tournament games. */
export interface HowTo {
  /** What you are trying to do, one sentence. */
  goal: string;
  /** How to play: 1-4 short steps. */
  steps: string[];
  /** How the winner is decided, one or two short sentences. */
  win: string;
  /** Optional beginner tip. */
  tip?: string;
}

interface GameMeta {
  id: string;
  name: string;
  /** One-line pitch shown on the game card. */
  tagline: string;
  /** Full rules, shown in the lobby under "Ayrıntılı kurallar". */
  rules: string;
  /** Short beginner guide: goal, steps and how to win. */
  howTo: HowTo;
  /** Emoji shown on the game card. */
  icon: string;
  minPlayers: number;
  maxPlayers: number;
  /** Labels shown on the card, e.g. ["Klasik", "Sıra tabanlı"]. */
  tags: string[];
  /** General difficulty tier of the game. */
  difficulty: Difficulty;
  /**
   * Optional: the game can be played at three levels (Çaylak / Usta / Efsane),
   * and with a fourth description also at Kâbus.
   * One short description per level, e.g. "3 haneli şifre". When present the
   * host picks a level and everyone in the round plays at that level.
   */
  levels?: [string, string, string] | [string, string, string, string];
  /**
   * Typical length of one round in minutes, used for the tournament time
   * estimate. Race games derive it from their clock; versus games set it.
   */
  minutes?: number;
  /** Optional: for adults only. A random tournament never draws it; the host has to pick it. */
  adult?: boolean;
  /**
   * Optional: the game has its own chat as part of play (guesses, accusations).
   * The room chat is paused while a round of it runs so answers cannot leak there.
   */
  ownChat?: boolean;
  /**
   * Optional: a team game (2'ye 2, 3'e 3…). The room is split into two teams
   * with this many players each; `minPlayers`/`maxPlayers` should be twice
   * `min`/`max`. The game starts through `initTeams` (see `core/teams.ts`).
   */
  teams?: TeamRule;
}

/** What a computer player knows when it has to decide: no more than a person in its seat. */
export interface BotTurn<S> {
  /** The state everyone sees (`hidden.publicView`). */
  state: S;
  /** Its own private info (`hidden.privateView`), or null. */
  secret: unknown;
  me: PlayerId;
  /** Level of the round (0-3); bots play better at higher levels. */
  level: number;
  rng: Rng;
}

export interface VersusViewProps<S, A> {
  state: S;
  me: PlayerId;
  players: Player[];
  /** Seated players of this round, in seat order. */
  participants: PlayerId[];
  /** Sends an action to the host. Ignored for spectators. */
  send: (action: A) => void;
  /** False once the round has a result (view should be read-only). */
  live: boolean;
  /**
   * Estimate of the host's clock (ms epoch). Deadlines a game stores in its
   * state come from the host clock, so countdowns should use this.
   */
  now: () => number;
  /** This player's private info (`hidden.privateView`), or null when there is none. */
  secret: unknown;
  /** Team games: the two teams of this round. */
  teams?: PlayerId[][];
  /**
   * Optional live channel between the players' pages, outside the game state
   * (e.g. a runner's screen for teammates to watch). Frames go peer to peer,
   * may be lost, and come only from this round's participants: treat them as untrusted.
   */
  stream?: LiveStream;
}

export interface LiveStream {
  send(data: unknown): void;
  on(cb: (from: PlayerId, data: unknown) => void): () => void;
}

/**
 * Head-to-head game with one shared state. The host is authoritative: it runs
 * `act` for every action and broadcasts the new state. Logic must be pure.
 */
export interface VersusGame<S = unknown, A = unknown> extends GameMeta {
  kind: 'versus';
  /**
   * `level` is 0-2 (Çaylak/Usta/Efsane), or 3 (Kâbus) in games that have it; games without `levels` can ignore it.
   * `now` is the host clock (ms), for games with timed phases.
   */
  init(participants: PlayerId[], rng: Rng, level: number, now: number): S;
  /** Team games: starts with the two teams (players in seat order within each team). */
  initTeams?(teams: PlayerId[][], rng: Rng, level: number, now: number): S;
  /** Returns the next state, or null when the action is not allowed. `now` is the host clock (ms). */
  act(state: S, playerId: PlayerId, action: A, now: number): S | null;
  result(state: S): GameResult | null;
  View: ComponentType<VersusViewProps<S, A>>;
  /** Optional: information only the host may know (e.g. sealed bids). */
  hidden?: HiddenInfo<S>;
  /**
   * Optional: called by the host about four times a second, for timed phases
   * (e.g. "drawing ends at …"). Return the same object when nothing changes.
   */
  tick?(state: S, now: number): S;
  /**
   * Optional: a seated player stayed away too long (see REJOIN_MS). Return the
   * state without them so the others play on. Without `drop` the round ends
   * and the absent player loses (fine for two-player games).
   */
  drop?(state: S, playerId: PlayerId, now: number): S;
  /**
   * Optional, for games without their own move timer: the players whose move
   * the game is waiting for. If none of the waited players acts for MOVE_MS,
   * the host treats them like players who left (`drop`, or the round ends and
   * they lose). Return [] when nobody has to act (e.g. the game is over).
   */
  waitingOn?(state: S): PlayerId[];
  /**
   * Optional: lets computer players take a seat (see `core/bots.ts`). Returns
   * the move to make now, or null when there is nothing to do (not their turn,
   * already chose). Must be pure apart from `rng`, and quick: it runs on the
   * host's phone.
   */
  bot?(turn: BotTurn<S>): A | null;
}

/**
 * Hidden information for simultaneous secret choices. The host keeps the full
 * state; every broadcast and every view (the host's own included) only gets
 * `publicView(state)`, so secrets never travel over the network.
 */
export interface HiddenInfo<S> {
  /** Copy of the state with every secret removed. Must be pure. */
  publicView(state: S): S;
  /**
   * Optional: what one player alone may see (e.g. the word they have to draw,
   * or their secret role). The host sends it to that player only; it never
   * goes into the shared state. Return null when there is nothing private.
   * It travels encrypted for that player only (see `core/seal.ts`); the host
   * itself of course knows everything. Must be pure.
   */
  privateView?(state: S, playerId: PlayerId): unknown;
  /**
   * A new host only has the last public copy. Turn it back into a playable
   * full state (e.g. ask everyone to choose again). Must be pure.
   */
  restore(publicState: S): S;
}

export interface RaceViewProps {
  /** Same seed for everyone, so all players get the same puzzle sequence. */
  seed: number;
  /** Level chosen by the host (0-2, or 3 in games with Kâbus), the same for everyone. Ignore it if the game has no `levels`. */
  level: number;
  /** True while the clock is running. When false the view must ignore input. */
  running: boolean;
  /** Report the current score; the framework throttles network updates. */
  reportScore: (score: number) => void;
  /** Optional: end early (e.g. the player lost all lives). */
  finish: () => void;
}

/**
 * Score race: every player plays their own copy at the same time with the same
 * seed, and the highest score wins. Runs locally (no input lag); only scores
 * travel over the network.
 */
export interface RaceGame extends GameMeta {
  kind: 'race';
  durationSec: number;
  /** Optional: round length per level, overrides `durationSec`. */
  durationFor?: (level: number) => number;
  /** Text shown next to the score, e.g. "doğru". */
  scoreUnit: string;
  /**
   * Optional: highest score a human could plausibly reach in one round at a
   * level. All-time records above it are dropped as implausible (see
   * `core/records.ts`); without it a generous default per second is used.
   */
  maxScore?: (level: number) => number;
  View: ComponentType<RaceViewProps>;
}

export type GameDefinition = VersusGame<any, any> | RaceGame;

/** Round length of a race game at a level. */
export function raceDuration(game: RaceGame, level: number): number {
  return game.durationFor?.(level) ?? game.durationSec;
}

/** Does the game have the extra Kâbus level? */
export function hasNightmare(game: GameDefinition): boolean {
  return (game.levels?.length ?? 0) > NIGHTMARE;
}

/** Stars of a level, a skull for Kâbus. */
export function levelStars(level: number): string {
  return level === NIGHTMARE ? '💀' : '★'.repeat(level + 1);
}

/** "★★ Usta", "💀 Kâbus". */
export function levelLabel(level: number): string {
  return `${levelStars(level)} ${LEVEL_NAMES[level]}`;
}

/** Clamps a level for a game: games without levels always play the default, games without Kâbus play Efsane instead. */
export function levelFor(game: GameDefinition, level: number | undefined): number {
  if (!game.levels) return DEFAULT_LEVEL;
  const n = Math.round(Number(level));
  if (n === NIGHTMARE) return hasNightmare(game) ? NIGHTMARE : NIGHTMARE - 1;
  return Number.isFinite(n) && n >= 0 && n <= 2 ? n : DEFAULT_LEVEL;
}
