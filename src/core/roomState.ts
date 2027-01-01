import { humansOnline, isBot, isPractice, nextBot, seatsFor } from './bots';
import { createRng, shuffle } from './rng';
import { levelFor, raceDuration, type GameDefinition, type GameResult, type Player, type PlayerId } from './types';
import type { PeerMeta } from '../net/transport';
import { createRng as rngFor } from './rng';
import { coopPoints, gamePoints, soloPoints, weightOf } from './scoring';
import { interleave, resolveTeams, teamProblem } from './teams';
import { withoutGame } from './wishes';
import {
  FINALE_FACTOR,
  FINALE_MIN_GAMES,
  SURVIVAL_MAX,
  SURVIVAL_MAX_STALE,
  SURVIVAL_MIN,
  TOURNAMENT_BREAK_MS,
  TOURNAMENT_MAX_GAMES,
  eliminate,
  introDurationMs,
  survivalChoices,
  survivalLevel,
  survivalPool,
  type Tournament,
} from './tournament';

export const PLAYER_COLORS = 10;
/** A seated player who left on purpose and does not come back this fast forfeits a head-to-head round. */
export const FORFEIT_MS = 15_000;
/** The same for a player whose connection dropped (or whose page closed): their seat is kept this long. */
export const REJOIN_MS = 90_000;
/** How long a seated player may think in games without their own move timer (see `waitingOn`). */
export const MOVE_MS = 120_000;
/** The move clock is shown to everyone this long before it runs out. */
export const MOVE_WARN_MS = 30_000;
/** Race countdown before the clock starts (shown on every client). */
export const RACE_COUNTDOWN_MS = 3_000;
/** Extra time the host waits for late race scores before closing the round. */
export const RACE_GRACE_MS = 6_000;

export interface RaceEntry {
  score: number;
  done: boolean;
  /** Solo runs: the player's own record before this run, which it is scored against. */
  best?: number;
}

export interface Round {
  id: number;
  gameId: string;
  seed: number;
  /** Level (0-3) the round is played at. */
  level: number;
  participants: PlayerId[];
  startedAt: number;
  /** Shared state of a versus game. */
  game?: unknown;
  /** Live scores of a race game. */
  race?: Record<PlayerId, RaceEntry>;
  result?: GameResult;
  /** Points each participant earned for the room scoreboard. */
  points?: Record<PlayerId, number>;
  /** Participants a versus game with `drop` already let go (absent too long). */
  dropped?: PlayerId[];
  /** Scoring weight of this game (type × difficulty × level), see `core/scoring.ts`. */
  weight?: number;
  /** Last game of a tournament: `weight` already includes the finale factor. */
  finale?: boolean;
  /** Set when the round is part of a tournament: position in `tournament.order`. */
  tournamentGame?: number;
  /** Host clock by which a waited player (`VersusGame.waitingOn`) must act. */
  moveBy?: number;
  /** Team games: the two teams of this round. */
  teams?: PlayerId[][];
}

/**
 * `intro`: a tournament's opening screen (its games are revealed, then the
 * first one starts). `final`: a tournament ended and its leaderboard is shown.
 */
export type Phase = 'lobby' | 'intro' | 'playing' | 'results' | 'final';

export interface Tally {
  played: number;
  won: number;
  points: number;
}

/** Adds a finished round; a run alone is practice and does not count. */
export function addToTally(tally: Record<PlayerId, Tally> | undefined, ranking: PlayerId[][], points: Record<PlayerId, number>): Record<PlayerId, Tally> {
  const out = { ...tally };
  if (Object.keys(points).length < 2) return out;
  for (const [id, pts] of Object.entries(points)) {
    const t = out[id] ?? { played: 0, won: 0, points: 0 };
    const won = ranking.length > 1 && ranking[0].includes(id);
    out[id] = { played: t.played + 1, won: t.won + (won ? 1 : 0), points: t.points + pts };
  }
  return out;
}

export interface RoomState {
  /** Increases with every change; clients keep the highest version. */
  v: number;
  /**
   * Increases when another player takes over hosting. A host whose connection
   * dropped may come back with an old copy: the higher term is the room's real
   * state, whatever the versions say. Missing means 0.
   */
  term?: number;
  code: string;
  hostId: PlayerId;
  players: Player[];
  /** Room scoreboard: total points across rounds. */
  scores: Record<PlayerId, number>;
  /** Room record of every player: rounds played against others, how many they won, points from them. */
  tally?: Record<PlayerId, Tally>;
  phase: Phase;
  selectedGameId: string;
  /** Level the host picked per game id (games with levels only). */
  levels: Record<string, number>;
  round: Round | null;
  roundCounter: number;
  /** Mixed-game tournament in progress (or just finished, in the `final` phase). */
  tournament?: Tournament | null;
  /** Host clock when this copy was broadcast; clients use it to follow game timers. */
  sentAt?: number;
  /** The player the last host handed the room to; hosts while they are here. */
  chosenHost?: PlayerId;
  /** Players the host removed: they stay out of this room until the host lets them back in. */
  kicked?: PlayerId[];
  /** Team the host put each player in (0 or 1) for team games; others are placed at the start. */
  teams?: Record<PlayerId, number>;
  /** Games each player would like to play next (`core/wishes.ts`). */
  wishes?: Record<PlayerId, string[]>;
}

/** Messages a player sends to the host. */
export type ClientAction =
  | { t: 'game'; roundId: number; action: unknown }
  | { t: 'score'; roundId: number; score: number; done: boolean; best?: number };

export function createRoomState(code: string, host: PeerMeta, defaultGameId: string): RoomState {
  return {
    v: 1,
    code,
    hostId: host.id,
    players: [],
    scores: {},
    phase: 'lobby',
    selectedGameId: defaultGameId,
    levels: {},
    round: null,
    roundCounter: 0,
  };
}

function bump(state: RoomState, patch: Partial<RoomState>): RoomState {
  return { ...state, ...patch, v: state.v + 1 };
}

function freeColor(players: Player[]): number {
  const used = new Set(players.map((p) => p.color));
  for (let c = 0; c < PLAYER_COLORS; c++) if (!used.has(c)) return c;
  return players.length % PLAYER_COLORS;
}

/** Reconciles the player list with presence. Returns the same object when nothing changed. */
export function syncPlayers(state: RoomState, peers: PeerMeta[], now: number, byes?: ReadonlySet<PlayerId>): RoomState {
  if (state.kicked?.length) peers = peers.filter((p) => !state.kicked!.includes(p.id));
  const online = new Map(peers.map((p) => [p.id, p]));
  let changed = false;
  let returned = false;
  const players = state.players.map((p) => {
    if (isBot(p.id)) return p;
    const peer = online.get(p.id);
    if (peer && !p.connected) {
      changed = true;
      returned = true;
      return { ...p, name: peer.name, lvl: peer.lvl, connected: true, disconnectedAt: undefined, left: undefined };
    }
    if (peer && (peer.name !== p.name || peer.lvl !== p.lvl)) {
      changed = true;
      return { ...p, name: peer.name, lvl: peer.lvl };
    }
    if (!peer && p.connected) {
      changed = true;
      return { ...p, connected: false, disconnectedAt: now, ...(byes?.has(p.id) ? { left: true } : {}) };
    }
    if (!peer && !p.left && byes?.has(p.id)) {
      changed = true;
      return { ...p, left: true };
    }
    return p;
  });
  for (const peer of peers) {
    if (!isBot(peer.id) && !players.some((p) => p.id === peer.id)) {
      changed = true;
      players.push({
        id: peer.id,
        name: peer.name,
        color: freeColor(players),
        joinedAt: peer.joinedAt,
        connected: true,
        roundsPlayed: 0,
        ...(peer.lvl ? { lvl: peer.lvl } : {}),
      });
    }
  }
  if (!changed) return state;
  const scores = { ...state.scores };
  for (const p of players) scores[p.id] ??= 0;
  const next = bump(state, { players, scores });
  // Someone is back: they get a full move clock, not the rest of the one that ran while they were gone.
  const round = state.round;
  if (returned && state.phase === 'playing' && round?.moveBy !== undefined) return { ...next, round: { ...round, moveBy: now + MOVE_MS } };
  return next;
}

/** Is this player's seat still kept for them? */
function mayReturn(p: Player | undefined, now: number): boolean {
  return !!p && !p.connected && now - (p.disconnectedAt ?? now) < (p.left ? FORFEIT_MS : REJOIN_MS);
}

/** Host clock until which a dropped player's seat is kept. */
export function returnBy(p: Player): number {
  return (p.disconnectedAt ?? 0) + (p.left ? FORFEIT_MS : REJOIN_MS);
}

/**
 * Players the room is keeping a seat for: dropped from the running round, or
 * between the games of a tournament. Those who left on purpose are not listed.
 */
export function awaited(state: RoomState, now: number): Player[] {
  const t = state.tournament;
  const between = !!t && (state.phase === 'results' || state.phase === 'intro');
  if (state.phase !== 'playing' && !between) return [];
  return state.players.filter((p) => {
    if (p.left || !mayReturn(p, now)) return false;
    if (t?.survival && !t.survival.alive.includes(p.id)) return false;
    const round = state.round;
    if (!round) return true;
    return round.participants.includes(p.id) && !round.dropped?.includes(p.id) && !(state.phase === 'playing' && round.race?.[p.id]?.done);
  });
}

/** Host: do not wait for the dropped players any longer. */
export function stopWaiting(state: RoomState, now: number): RoomState {
  const ids = new Set(awaited(state, now).map((p) => p.id));
  if (!ids.size) return state;
  return bump(state, {
    players: state.players.map((p) => (ids.has(p.id) ? { ...p, left: true, disconnectedAt: now - FORFEIT_MS } : p)),
  });
}

/** Host: hands the room to another player. */
export function chooseHost(state: RoomState, id: PlayerId): RoomState {
  return bump(state, { chosenHost: id });
}

/** Host: seats `n` more computer players (as many as fit). */
export function addBots(state: RoomState, n: number, now: number): RoomState {
  if (state.phase === 'playing' || state.tournament) return state;
  const players = state.players.slice();
  const scores = { ...state.scores };
  for (let k = 0; k < n; k++) {
    const bot = nextBot(players);
    if (!bot) break;
    players.push({ ...bot, color: freeColor(players), joinedAt: now + k, connected: true, roundsPlayed: 0 });
    scores[bot.id] = 0;
  }
  return players.length === state.players.length ? state : bump(state, { players, scores });
}

/** Host: takes a computer player out of the room, between rounds. */
export function removeBot(state: RoomState, id: PlayerId): RoomState {
  if (!isBot(id) || state.phase === 'playing' || state.tournament || !state.players.some((p) => p.id === id)) return state;
  const { [id]: _score, ...scores } = state.scores;
  const { [id]: _tally, ...tally } = state.tally ?? {};
  return bump(state, { players: state.players.filter((p) => p.id !== id), scores, tally });
}

/** Host: removes a player. Their seat is not kept, so a running game goes on without them right away. */
export function kickPlayer(state: RoomState, id: PlayerId, now: number): RoomState {
  if (id === state.hostId || state.kicked?.includes(id) || !state.players.some((p) => p.id === id)) return state;
  return bump(state, {
    kicked: [...(state.kicked ?? []), id],
    players: state.players.map((p) => (p.id === id ? { ...p, connected: false, left: true, disconnectedAt: now - FORFEIT_MS } : p)),
  });
}

/** Host: a removed player may come back. */
export function unkickPlayer(state: RoomState, id: PlayerId): RoomState {
  return state.kicked?.includes(id) ? bump(state, { kicked: state.kicked.filter((k) => k !== id) }) : state;
}

export function selectGame(state: RoomState, gameId: string): RoomState {
  if (state.phase === 'playing' || state.selectedGameId === gameId) return state;
  return bump(state, { selectedGameId: gameId });
}

/** The level a game will be played at in this room. */
/** Level a game is played at: the multi-game mode's level while one runs, else the game's own lobby setting. */
export function levelOf(state: RoomState, game: GameDefinition): number {
  const t = state.tournament;
  if (t?.level !== undefined) return levelFor(game, t.level);
  return levelFor(game, state.levels?.[game.id]);
}

export function selectLevel(state: RoomState, game: GameDefinition, level: number): RoomState {
  if (state.phase === 'playing' || !game.levels) return state;
  const lvl = levelFor(game, level);
  if (levelOf(state, game) === lvl && state.levels?.[game.id] === lvl) return state;
  return bump(state, { levels: { ...state.levels, [game.id]: lvl } });
}

/** Picks who plays: players who sat out the most get priority; seat order is shuffled. */
export function chooseParticipants(players: Player[], max: number, seed: number): PlayerId[] {
  // Computer players only fill the seats people leave open.
  const seated = players
    .filter((p) => p.connected)
    .sort((a, b) => Number(isBot(a.id)) - Number(isBot(b.id)) || a.roundsPlayed - b.roundsPlayed || a.joinedAt - b.joinedAt)
    .slice(0, max)
    .map((p) => p.id);
  return shuffle(createRng(seed ^ 0x5eed), seated);
}

export function canStart(state: RoomState, game: GameDefinition): { ok: boolean; reason?: string } {
  if (state.phase === 'playing') return { ok: false, reason: 'Bir oyun zaten sürüyor.' };
  const online = humansOnline(state).length;
  if (seatsFor(state, game).length < game.minPlayers) {
    return { ok: false, reason: `${game.name} için en az ${game.minPlayers} oyuncu gerekiyor.` };
  }
  if (online > game.maxPlayers) {
    return { ok: false, reason: `${game.name} en fazla ${game.maxPlayers} kişiyle oynanır; odada ${online} kişi var.` };
  }
  if (game.teams) {
    const ids = humansOnline(state).map((p) => p.id);
    const problem = teamProblem(previewTeams(state, ids).map((t) => t.length), game.teams);
    if (problem) return { ok: false, reason: problem };
  }
  return { ok: true };
}

/** Teams as they would be if a team game started now (players not placed yet fill the smaller team). */
export function previewTeams(state: RoomState, ids = humansOnline(state).map((p) => p.id)): [PlayerId[], PlayerId[]] {
  return resolveTeams(ids, state.teams, 0);
}

/** Host: puts a player in team 0 or 1 (-1: let the game place them). */
export function setTeam(state: RoomState, id: PlayerId, team: number): RoomState {
  if (state.phase === 'playing' || !state.players.some((p) => p.id === id)) return state;
  const teams = { ...(state.teams ?? {}) };
  if (team === 0 || team === 1) {
    if (teams[id] === team) return state;
    teams[id] = team;
  } else {
    if (!(id in teams)) return state;
    delete teams[id];
  }
  return bump(state, { teams });
}

/** Host: random, balanced teams from everyone online. */
export function shuffleTeams(state: RoomState, seed: number): RoomState {
  if (state.phase === 'playing') return state;
  const ids = humansOnline(state).map((p) => p.id);
  const [a, b] = resolveTeams(ids, undefined, seed);
  const teams: Record<PlayerId, number> = {};
  for (const p of a) teams[p] = 0;
  for (const p of b) teams[p] = 1;
  return bump(state, { teams });
}

export function startRound(
  state: RoomState,
  game: GameDefinition,
  seed: number,
  now: number,
  tournamentGame?: number,
  /** Son Kalan: exactly these players play, whoever else is in the room. */
  only?: PlayerId[],
): RoomState {
  if (only ? state.phase === 'playing' : !canStart(state, game).ok) return state;
  if (state.tournament && tournamentGame === undefined) return state;
  let participants = only ?? chooseParticipants(seatsFor(state, game), game.maxPlayers, seed);
  let roomTeams = state.teams;
  let teams: PlayerId[][] | undefined;
  if (game.teams) {
    teams = resolveTeams(participants, state.teams, seed);
    participants = interleave(teams);
    roomTeams = { ...(state.teams ?? {}) };
    teams.forEach((t, i) => t.forEach((p) => (roomTeams![p] = i)));
  }
  const id = state.roundCounter + 1;
  const level = levelOf(state, game);
  const weight = weightOf(game, level).total;
  const round: Round = { id, gameId: game.id, seed, level, participants, startedAt: now, weight };
  if (teams) round.teams = teams;
  if (tournamentGame !== undefined) round.tournamentGame = tournamentGame;
  if (game.kind === 'versus') {
    round.game =
      teams && game.initTeams
        ? game.initTeams(teams, createRng(seed), level, now)
        : game.init(participants, createRng(seed), level, now);
    if (game.waitingOn) round.moveBy = now + MOVE_MS;
  } else {
    round.race = Object.fromEntries(participants.map((p) => [p, { score: 0, done: false }]));
  }
  const players = state.players.map((p) =>
    participants.includes(p.id) ? { ...p, roundsPlayed: p.roundsPlayed + 1 } : p,
  );
  const tournament = state.tournament && { ...state.tournament, index: tournamentGame!, nextAt: undefined };
  return bump(state, {
    phase: 'playing',
    selectedGameId: game.id,
    round,
    roundCounter: id,
    players,
    ...(roomTeams ? { teams: roomTeams } : {}),
    ...(tournament ? { tournament } : {}),
    ...(state.wishes ? { wishes: withoutGame(state.wishes, game.id) } : {}),
  });
}

export function finishRound(state: RoomState, result: GameResult): RoomState {
  const round = state.round;
  if (!round || state.phase !== 'playing') return state;
  const alone = round.race && round.participants.length === 1 ? round.participants[0] : undefined;
  const points = alone !== undefined
    ? { [alone]: soloPoints(round.race![alone]?.score ?? 0, round.race![alone]?.best, round.weight ?? 1) }
    : result.coop !== undefined
      ? coopPoints(result, result.coop, round.weight ?? 1)
      : gamePoints(result.ranking, round.weight ?? 1, result.scores, round.teams);
  const scores = { ...state.scores };
  for (const [id, pts] of Object.entries(points)) scores[id] = (scores[id] ?? 0) + pts;
  let tournament = state.tournament;
  if (tournament && round.tournamentGame !== undefined) {
    const gained = points;
    const total = { ...tournament.points };
    for (const [id, pts] of Object.entries(gained)) total[id] = (total[id] ?? 0) + pts;
    tournament = {
      ...tournament,
      points: total,
      history: [...tournament.history, { gameId: round.gameId, roundId: round.id, points: gained }],
      ...(tournament.survival ? { survival: eliminate(tournament.survival, result.ranking, tournament.index) } : {}),
    };
  }
  const tally = isPractice(round.participants) ? state.tally : addToTally(state.tally, result.ranking, points);
  return bump(state, { phase: 'results', scores, tally, round: { ...round, result, points }, tournament });
}

export function raceRanking(race: Record<PlayerId, RaceEntry>, participants: PlayerId[]): PlayerId[][] {
  const sorted = participants.slice().sort((a, b) => (race[b]?.score ?? 0) - (race[a]?.score ?? 0));
  const groups: PlayerId[][] = [];
  for (const id of sorted) {
    const last = groups[groups.length - 1];
    if (last && (race[last[0]]?.score ?? 0) === (race[id]?.score ?? 0)) last.push(id);
    else groups.push([id]);
  }
  return groups;
}

/** Result of a race: ranked by score, points paid by score share. */
export function raceResult(race: Record<PlayerId, RaceEntry>, participants: PlayerId[]): GameResult {
  const scores: Record<PlayerId, number> = {};
  for (const id of participants) scores[id] = race[id]?.score ?? 0;
  return { ranking: raceRanking(race, participants), scores };
}

function names(state: RoomState, ids: PlayerId[]): string {
  return ids.map((id) => state.players.find((p) => p.id === id)?.name ?? '?').join(', ');
}

/** A new host's clock may differ from the old one: give the waited player and the dropped ones a fresh clock. */
export function resetMoveClock(state: RoomState, now: number): RoomState {
  if (state.players.some((p) => !p.connected)) {
    state = bump(state, { players: state.players.map((p) => (p.connected ? p : { ...p, disconnectedAt: now })) });
  }
  const round = state.round;
  if (state.phase !== 'playing' || !round || round.moveBy === undefined) return state;
  return bump(state, { round: { ...round, moveBy: now + MOVE_MS } });
}

function isPresent(state: RoomState, id: PlayerId): boolean {
  return state.players.some((p) => p.id === id && p.connected);
}

function maybeFinishRace(state: RoomState, now: number): RoomState {
  const round = state.round!;
  const race = round.race!;
  const waiting = round.participants.some((id) => {
    if (race[id]?.done) return false;
    const p = state.players.find((x) => x.id === id);
    return !!p && (p.connected || (!p.left && mayReturn(p, now)));
  });
  if (waiting) return state;
  return finishRound(state, raceResult(race, round.participants));
}

/** Applies a player's action on the host. Returns null when it is rejected. */
export function applyClientAction(
  state: RoomState,
  game: GameDefinition,
  playerId: PlayerId,
  msg: ClientAction,
  now = 0,
): RoomState | null {
  const round = state.round;
  if (state.phase !== 'playing' || !round || round.id !== msg.roundId) return null;
  if (!round.participants.includes(playerId) || round.gameId !== game.id) return null;

  if (msg.t === 'game' && game.kind === 'versus') {
    if (round.dropped?.includes(playerId)) return null;
    const next = game.act(round.game, playerId, msg.action, now);
    if (next === null) return null;
    // Any accepted move restarts the move clock for whoever is waited on next.
    const moveBy = game.waitingOn ? { moveBy: now + MOVE_MS } : {};
    const updated = bump(state, { round: { ...round, game: next, ...moveBy } });
    const result = game.result(next);
    return result ? finishRound(updated, result) : updated;
  }

  if (msg.t === 'score' && game.kind === 'race') {
    const prev = round.race![playerId];
    if (!prev || prev.done) return null;
    const score = Number.isFinite(msg.score) ? Math.max(0, Math.floor(msg.score)) : 0;
    if (score === prev.score && msg.done === prev.done) return null;
    const best = round.participants.length === 1 && Number.isFinite(msg.best) ? { best: msg.best } : {};
    const race = { ...round.race!, [playerId]: { score, done: !!msg.done, ...best } };
    return maybeFinishRace(bump(state, { round: { ...round, race } }), now);
  }
  return null;
}

/** Periodic host housekeeping: race deadline, disconnects and forfeits. */
export function hostTick(state: RoomState, game: GameDefinition | undefined, now: number): RoomState {
  const round = state.round;
  if (state.phase !== 'playing' || !round || !game) return state;

  if (game.kind === 'race') {
    const deadline = round.startedAt + RACE_COUNTDOWN_MS + raceDuration(game, round.level) * 1000 + RACE_GRACE_MS;
    if (now >= deadline) return finishRound(state, raceResult(round.race!, round.participants));
    return maybeFinishRace(state, now);
  }

  const left = round.participants.filter((id) => {
    if (round.dropped?.includes(id)) return false;
    const p = state.players.find((x) => x.id === id);
    return !p || (!p.connected && !mayReturn(p, now));
  });
  // Seated but not moving: after MOVE_MS they count as gone too (a dropped player has their own clock).
  const idle =
    game.waitingOn && round.moveBy !== undefined && now >= round.moveBy
      ? game.waitingOn(round.game).filter((id) => round.participants.includes(id) && !round.dropped?.includes(id) && !left.includes(id) && isPresent(state, id))
      : [];
  const gone = [...left, ...idle];

  if (gone.length > 0 && !game.drop) {
    const stayed = round.participants.filter((id) => !gone.includes(id));
    const ranking = stayed.length ? [stayed, gone] : [gone];
    const summary = left.length ? 'Rakip oyundan ayrıldı.' : `${names(state, idle)} süresinde hamle yapmadı.`;
    return finishRound(state, { ranking, summary });
  }

  let g = round.game;
  for (const id of gone) g = game.drop!(g, id, now);
  if (game.tick) g = game.tick(g, now);
  if (g === round.game && gone.length === 0) return state;
  const dropped = gone.length ? [...(round.dropped ?? []), ...gone] : round.dropped;
  const moveBy = idle.length ? { moveBy: now + MOVE_MS } : {};
  const updated = bump(state, { round: { ...round, game: g, ...(dropped ? { dropped } : {}), ...moveBy } });
  const result = game.result(g);
  return result ? finishRound(updated, result) : updated;
}

/** The state with a versus game's secrets removed: what gets broadcast and shown. */
export function publicRoomState(state: RoomState, game: GameDefinition | undefined): RoomState {
  const round = state.round;
  if (!round || !game || game.kind !== 'versus' || !game.hidden || round.gameId !== game.id) return state;
  return { ...state, round: { ...round, game: game.hidden.publicView(round.game) } };
}

/** A new host continuing from a public copy rebuilds the game's secrets. */
export function restoreHidden(state: RoomState, game: GameDefinition | undefined): RoomState {
  const round = state.round;
  if (!round || !game || game.kind !== 'versus' || !game.hidden || round.gameId !== game.id) return state;
  if (state.phase !== 'playing') return state;
  return bump(state, { round: { ...round, game: game.hidden.restore(round.game) } });
}

export function backToLobby(state: RoomState): RoomState {
  if (state.phase === 'lobby') return state;
  return bump(state, { phase: 'lobby', round: null, tournament: null });
}

// ---- Tournament: different games back to back, placement points ----

export type GameLookup = (id: string) => GameDefinition | undefined;

/**
 * Starts a tournament with these games (at least two): the opening screen
 * reveals them, then the first game starts. The play order is random and
 * decided game by game. `reserve` holds spare games the host can swap in later.
 * With `picked` (multi-game mode) the games are played in the given order and
 * there are no spares; `level` then sets one level for every game with levels.
 */
export function startTournament(
  state: RoomState,
  gameIds: string[],
  find: GameLookup,
  seed: number,
  now: number,
  reserve: string[] = [],
  opts: { picked?: boolean; level?: number } = {},
): RoomState {
  const picked = !!opts.picked;
  if (state.phase === 'playing' || state.phase === 'intro' || state.tournament) return state;
  const ids = [...new Set(gameIds.filter((id) => find(id)))].slice(0, TOURNAMENT_MAX_GAMES);
  if (ids.length < 2) return state;
  const spare = picked ? [] : [...new Set(reserve.filter((id) => find(id) && !ids.includes(id)))];
  const tournament: Tournament = {
    gameIds: ids,
    ...(picked ? { picked: true } : {}),
    ...(picked && opts.level !== undefined ? { level: Math.max(0, Math.min(3, Math.round(opts.level))) } : {}),
    order: [],
    index: -1,
    reserve: spare,
    points: {},
    history: [],
    startedAt: now,
  };
  // Nothing in the lineup can be played right now: leave the room as it was.
  if (!drawNextGame({ ...state, tournament }, tournament, find, seed)) return state;
  return bump(state, {
    phase: 'intro',
    round: null,
    tournament: { ...tournament, nextAt: now + introDurationMs(ids.length) },
  });
}

/** Why Son Kalan cannot start with the players online, or undefined when it can. */
export function survivalProblem(state: RoomState): string | undefined {
  const online = humansOnline(state).length;
  if (online < SURVIVAL_MIN) return `Son Kalan için en az ${SURVIVAL_MIN} oyuncu gerekiyor.`;
  if (online > SURVIVAL_MAX) return `Son Kalan en fazla ${SURVIVAL_MAX} kişiyle oynanır; odada ${online} kişi var.`;
  return undefined;
}

/** Starts Son Kalan: random races from the pool, and the last player of each one is out. */
export function startSurvival(state: RoomState, gameIds: string[], find: GameLookup, seed: number, now: number): RoomState {
  if (state.phase === 'playing' || state.phase === 'intro' || state.tournament || survivalProblem(state)) return state;
  const games = [...new Set(gameIds)].map(find).filter((g): g is GameDefinition => !!g);
  const ids = survivalPool(games).map((g) => g.id);
  if (!ids.length) return state;
  const alive = shuffle(createRng(seed), humansOnline(state).map((p) => p.id));
  return bump(state, {
    phase: 'intro',
    round: null,
    tournament: {
      gameIds: ids,
      level: survivalLevel(alive.length, alive.length),
      survival: { start: alive, alive, out: [], stale: 0 },
      order: [],
      index: -1,
      reserve: [],
      points: {},
      history: [],
      startedAt: now,
      nextAt: now + introDurationMs(alive.length),
    },
  });
}

/** Son Kalan: players who are gone when a game starts are out; the level follows how many are left. */
function settleSurvival(state: RoomState, t: Tournament): Tournament {
  const s = t.survival;
  if (!s) return t;
  const gone = s.alive.filter((id) => !isPresent(state, id));
  const alive = s.alive.filter((id) => !gone.includes(id));
  const survival = gone.length ? { ...s, alive, out: [...s.out, ...gone.map((id) => ({ id, round: t.index + 0.5 }))] } : s;
  return { ...t, survival, level: survivalLevel(s.start.length, alive.length) };
}

/** Games of the tournament not started yet that can be played with the players online. */
function playableLeft(state: RoomState, t: Tournament, find: GameLookup): string[] {
  return t.gameIds.filter((id) => {
    const g = find(id);
    return !t.order.includes(id) && !!g && canStart(state, g).ok;
  });
}

/** Would this game be the tournament's last one, with nothing else left to play after it? */
function isFinale(state: RoomState, t: Tournament, id: string | undefined, find: GameLookup): boolean {
  if (!id || t.survival || t.order.length + 1 < FINALE_MIN_GAMES) return false;
  return playableLeft(state, t, find).every((x) => x === id);
}

/** Races Son Kalan can go on with; none once it is decided. */
function survivalLeft(t: Tournament, find: GameLookup): string[] {
  const s = t.survival!;
  if (s.alive.length < 2 || s.stale >= SURVIVAL_MAX_STALE) return [];
  const pool = t.gameIds.map(find).filter((g): g is GameDefinition => !!g);
  return survivalChoices(t, pool).map((g) => g.id);
}

/**
 * Draws the next game at random from the ones left (or takes the first one
 * left when the host picked the order), or undefined when none can be played.
 */
export function drawNextGame(state: RoomState, t: Tournament, find: GameLookup, seed: number): string | undefined {
  const left = t.survival ? survivalLeft(t, find) : playableLeft(state, t, find);
  if (!left.length) return undefined;
  return t.picked ? left[0] : left[Math.floor(rngFor(seed)() * left.length)];
}

/**
 * Starts the announced next game (or a random one if it can no longer be
 * played), or shows the final table when nothing is left.
 */
export function nextTournamentGame(state: RoomState, find: GameLookup, seed: number, now: number): RoomState {
  if (!state.tournament || state.phase === 'playing' || state.phase === 'final') return state;
  const t = settleSurvival(state, state.tournament);
  const left = t.survival ? survivalLeft(t, find) : playableLeft(state, t, find);
  const id = t.nextGameId && left.includes(t.nextGameId) ? t.nextGameId : drawNextGame(state, t, find, seed);
  if (!id) {
    return bump(state, { phase: 'final', round: null, tournament: { ...t, nextAt: undefined, nextGameId: undefined } });
  }
  const next = startRound({ ...state, tournament: t }, find(id)!, seed, now, t.order.length, t.survival?.alive);
  const finale = isFinale(state, t, id, find);
  const round = next.round!;
  return {
    ...next,
    ...(finale ? { round: { ...round, finale, weight: Math.round((round.weight ?? 1) * FINALE_FACTOR * 100) / 100 } } : {}),
    tournament: { ...next.tournament!, order: [...t.order, id], nextGameId: undefined, finale },
  };
}

/**
 * Host: nobody wants the announced next game. It leaves the tournament and a
 * spare game takes its place (or another game of the lineup when no spare
 * fits). The break restarts so everyone can read the new game's rules.
 */
export function rerollTournamentGame(state: RoomState, find: GameLookup, seed: number, now: number): RoomState {
  const t = state.tournament;
  if (!t || state.phase !== 'results' || !t.nextGameId) return state;
  const vetoed = t.nextGameId;
  const spares = t.reserve.filter((id) => {
    const g = find(id);
    return !!g && canStart(state, g).ok;
  });
  const rng = rngFor(seed);
  const swapIn = spares.length ? spares[Math.floor(rng() * spares.length)] : undefined;
  const gameIds = t.gameIds.filter((id) => id !== vetoed);
  if (swapIn) gameIds.push(swapIn);
  const reserve = t.reserve.filter((id) => id !== swapIn);
  const base: Tournament = { ...t, gameIds, reserve, nextGameId: undefined };
  const nextGameId = swapIn ?? drawNextGame(state, base, find, seed);
  // Son Kalan needs a game to go on: never swap the last one away.
  if (t.survival && !nextGameId) return state;
  const finale = isFinale(state, base, nextGameId, find);
  return bump(state, { tournament: { ...base, nextGameId, finale, nextAt: now + TOURNAMENT_BREAK_MS } });
}

/** Host: ends the current tournament game without points (results screen, then the break). */
export function skipTournamentGame(state: RoomState): RoomState {
  const round = state.round;
  if (!state.tournament || state.phase !== 'playing' || !round) return state;
  const result: GameResult = { ranking: [round.participants], summary: 'Oda sahibi bu oyunu geçti, puan verilmedi.' };
  return bump(state, { phase: 'results', round: { ...round, result, points: {} } });
}

/** Host: stops the tournament now and shows the final table (an unfinished game earns nothing). */
export function endTournament(state: RoomState): RoomState {
  const t = state.tournament;
  if (!t || state.phase === 'final') return state;
  return bump(state, { phase: 'final', round: null, tournament: { ...t, nextAt: undefined, nextGameId: undefined } });
}

/**
 * Host housekeeping: the opening screen, then after each game a short break,
 * then the next game or the final table.
 */
export function tournamentTick(state: RoomState, find: GameLookup, seed: () => number, now: number): RoomState {
  const t = state.tournament;
  if (!t || (state.phase !== 'results' && state.phase !== 'intro')) return state;
  // The next game would start without someone who may be right back: hold it a little.
  const hold = awaited(state, now).length > 0;
  if (state.phase === 'intro') {
    return (t.nextAt !== undefined && now < t.nextAt) || hold ? state : nextTournamentGame(state, find, seed(), now);
  }
  if (t.nextAt === undefined) {
    // Son Kalan: only the level is settled here, a player who dropped out may still be back in time.
    const level = t.survival ? { level: survivalLevel(t.survival.start.length, t.survival.alive.length) } : {};
    const nextGameId = drawNextGame(state, t, find, seed());
    const finale = isFinale(state, t, nextGameId, find);
    return bump(state, { tournament: { ...t, ...level, nextAt: now + TOURNAMENT_BREAK_MS, nextGameId, finale } });
  }
  if (now < t.nextAt || hold) return state;
  return nextTournamentGame(state, find, seed(), now);
}

/**
 * Host hand-over: the new host keeps everything and continues the version
 * count. `newTerm` is false when a returning player reopens the room from the
 * copy on their device: that copy must not win over a room still going on.
 */
export function takeOver(state: RoomState, hostId: PlayerId, newTerm = true): RoomState {
  if (state.hostId === hostId) return state;
  // Someone else than the chosen one took over: from here on it is first come, first served again.
  return bump(state, { hostId, ...(state.chosenHost && state.chosenHost !== hostId ? { chosenHost: undefined } : {}), ...(newTerm ? { term: (state.term ?? 0) + 1 } : {}) });
}
