import { createRng, shuffle } from './rng';
import { levelFor, raceDuration, type GameDefinition, type GameResult, type Player, type PlayerId } from './types';
import type { PeerMeta } from '../net/transport';

export const PLAYER_COLORS = 10;
/** A seated player who stays disconnected this long forfeits a head-to-head round. */
export const FORFEIT_MS = 15_000;
/** Race countdown before the clock starts (shown on every client). */
export const RACE_COUNTDOWN_MS = 3_000;
/** Extra time the host waits for late race scores before closing the round. */
export const RACE_GRACE_MS = 6_000;

export interface RaceEntry {
  score: number;
  done: boolean;
}

export interface Round {
  id: number;
  gameId: string;
  seed: number;
  /** Level (0-2) the round is played at. */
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
}

export type Phase = 'lobby' | 'playing' | 'results';

export interface RoomState {
  /** Increases with every change; clients keep the highest version. */
  v: number;
  code: string;
  hostId: PlayerId;
  players: Player[];
  /** Room scoreboard: total points across rounds. */
  scores: Record<PlayerId, number>;
  phase: Phase;
  selectedGameId: string;
  /** Level the host picked per game id (games with levels only). */
  levels: Record<string, number>;
  round: Round | null;
  roundCounter: number;
  /** Host clock when this copy was broadcast; clients use it to follow game timers. */
  sentAt?: number;
}

/** Messages a player sends to the host. */
export type ClientAction =
  | { t: 'game'; roundId: number; action: unknown }
  | { t: 'score'; roundId: number; score: number; done: boolean };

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
export function syncPlayers(state: RoomState, peers: PeerMeta[], now: number): RoomState {
  const online = new Map(peers.map((p) => [p.id, p]));
  let changed = false;
  const players = state.players.map((p) => {
    const peer = online.get(p.id);
    if (peer && !p.connected) {
      changed = true;
      return { ...p, name: peer.name, connected: true, disconnectedAt: undefined };
    }
    if (peer && peer.name !== p.name) {
      changed = true;
      return { ...p, name: peer.name };
    }
    if (!peer && p.connected) {
      changed = true;
      return { ...p, connected: false, disconnectedAt: now };
    }
    return p;
  });
  for (const peer of peers) {
    if (!players.some((p) => p.id === peer.id)) {
      changed = true;
      players.push({
        id: peer.id,
        name: peer.name,
        color: freeColor(players),
        joinedAt: peer.joinedAt,
        connected: true,
        roundsPlayed: 0,
      });
    }
  }
  if (!changed) return state;
  const scores = { ...state.scores };
  for (const p of players) scores[p.id] ??= 0;
  return bump(state, { players, scores });
}

export function selectGame(state: RoomState, gameId: string): RoomState {
  if (state.phase === 'playing' || state.selectedGameId === gameId) return state;
  return bump(state, { selectedGameId: gameId });
}

/** The level a game will be played at in this room. */
export function levelOf(state: RoomState, game: GameDefinition): number {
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
  const seated = players
    .filter((p) => p.connected)
    .sort((a, b) => a.roundsPlayed - b.roundsPlayed || a.joinedAt - b.joinedAt)
    .slice(0, max)
    .map((p) => p.id);
  return shuffle(createRng(seed ^ 0x5eed), seated);
}

export function canStart(state: RoomState, game: GameDefinition): { ok: boolean; reason?: string } {
  if (state.phase === 'playing') return { ok: false, reason: 'Bir oyun zaten sürüyor.' };
  const online = state.players.filter((p) => p.connected).length;
  if (online < game.minPlayers) {
    return { ok: false, reason: `${game.name} için en az ${game.minPlayers} oyuncu gerekiyor.` };
  }
  return { ok: true };
}

export function startRound(state: RoomState, game: GameDefinition, seed: number, now: number): RoomState {
  if (!canStart(state, game).ok) return state;
  const participants = chooseParticipants(state.players, game.maxPlayers, seed);
  const id = state.roundCounter + 1;
  const level = levelOf(state, game);
  const round: Round = { id, gameId: game.id, seed, level, participants, startedAt: now };
  if (game.kind === 'versus') {
    round.game = game.init(participants, createRng(seed), level, now);
  } else {
    round.race = Object.fromEntries(participants.map((p) => [p, { score: 0, done: false }]));
  }
  const players = state.players.map((p) =>
    participants.includes(p.id) ? { ...p, roundsPlayed: p.roundsPlayed + 1 } : p,
  );
  return bump(state, { phase: 'playing', selectedGameId: game.id, round, roundCounter: id, players });
}

/** Points per player: one point for every participant ranked below them. */
export function pointsFor(ranking: PlayerId[][]): Record<PlayerId, number> {
  const points: Record<PlayerId, number> = {};
  let below = ranking.reduce((n, g) => n + g.length, 0);
  for (const group of ranking) {
    below -= group.length;
    for (const id of group) points[id] = below;
  }
  return points;
}

export function finishRound(state: RoomState, result: GameResult): RoomState {
  const round = state.round;
  if (!round || state.phase !== 'playing') return state;
  const points = pointsFor(result.ranking);
  const scores = { ...state.scores };
  for (const [id, pts] of Object.entries(points)) scores[id] = (scores[id] ?? 0) + pts;
  return bump(state, { phase: 'results', scores, round: { ...round, result, points } });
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

function isPresent(state: RoomState, id: PlayerId): boolean {
  return state.players.some((p) => p.id === id && p.connected);
}

function maybeFinishRace(state: RoomState): RoomState {
  const round = state.round!;
  const race = round.race!;
  const waiting = round.participants.some((id) => !race[id]?.done && isPresent(state, id));
  if (waiting) return state;
  return finishRound(state, { ranking: raceRanking(race, round.participants) });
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
    const updated = bump(state, { round: { ...round, game: next } });
    const result = game.result(next);
    return result ? finishRound(updated, result) : updated;
  }

  if (msg.t === 'score' && game.kind === 'race') {
    const prev = round.race![playerId];
    if (!prev || prev.done) return null;
    const score = Number.isFinite(msg.score) ? Math.max(0, Math.floor(msg.score)) : 0;
    if (score === prev.score && msg.done === prev.done) return null;
    const race = { ...round.race!, [playerId]: { score, done: !!msg.done } };
    return maybeFinishRace(bump(state, { round: { ...round, race } }));
  }
  return null;
}

/** Periodic host housekeeping: race deadline, disconnects and forfeits. */
export function hostTick(state: RoomState, game: GameDefinition | undefined, now: number): RoomState {
  const round = state.round;
  if (state.phase !== 'playing' || !round || !game) return state;

  if (game.kind === 'race') {
    const deadline = round.startedAt + RACE_COUNTDOWN_MS + raceDuration(game, round.level) * 1000 + RACE_GRACE_MS;
    if (now >= deadline) return finishRound(state, { ranking: raceRanking(round.race!, round.participants) });
    return maybeFinishRace(state);
  }

  const gone = round.participants.filter((id) => {
    if (round.dropped?.includes(id)) return false;
    const p = state.players.find((x) => x.id === id);
    return !p || (!p.connected && now - (p.disconnectedAt ?? now) >= FORFEIT_MS);
  });

  if (gone.length > 0 && !game.drop) {
    const stayed = round.participants.filter((id) => !gone.includes(id));
    const ranking = stayed.length ? [stayed, gone] : [gone];
    return finishRound(state, { ranking, summary: 'Rakip oyundan ayrıldı.' });
  }

  let g = round.game;
  for (const id of gone) g = game.drop!(g, id, now);
  if (game.tick) g = game.tick(g, now);
  if (g === round.game && gone.length === 0) return state;
  const dropped = gone.length ? [...(round.dropped ?? []), ...gone] : round.dropped;
  const updated = bump(state, { round: { ...round, game: g, ...(dropped ? { dropped } : {}) } });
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
  return bump(state, { phase: 'lobby', round: null });
}

/** Host hand-over: the new host keeps everything and continues the version count. */
export function takeOver(state: RoomState, hostId: PlayerId): RoomState {
  return state.hostId === hostId ? state : bump(state, { hostId });
}
