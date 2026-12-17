import { randomSeed } from './rng';
import {
  applyClientAction,
  backToLobby,
  createRoomState,
  endTournament,
  nextTournamentGame,
  rerollTournamentGame,
  skipTournamentGame,
  startTournament,
  tournamentTick,
  hostTick,
  publicRoomState,
  restoreHidden,
  selectGame,
  selectLevel,
  startRound,
  syncPlayers,
  takeOver,
  type ClientAction,
  type RoomState,
} from './roomState';
import type { GameDefinition } from './types';
import { sortPeers, type Envelope, type PeerMeta, type RoomLink } from '../net/transport';

export interface RoomSnapshot {
  state: RoomState | null;
  peers: PeerMeta[];
  isHost: boolean;
  selfId: string;
  /** This player's private game info for the current round (see `HiddenInfo.privateView`). */
  secret: unknown;
}

/** A private message from the host to one player. */
interface SecretMsg {
  to: string;
  roundId: number;
  data: unknown;
}

export interface RoomOptions {
  games: GameDefinition[];
  now?: () => number;
  seed?: () => number;
  /** Host housekeeping interval (ms). */
  tickMs?: number;
  /** How long a newcomer waits for presence before it may act as host (ms). */
  settleMs?: number;
}

/**
 * Glue between the network link and the pure room logic. The earliest peer in
 * presence is the host; it applies every change and broadcasts the full state.
 * If the host leaves, the next earliest peer takes over from its latest copy.
 */
export class RoomController {
  private state: RoomState | null = null;
  private peers: PeerMeta[] = [];
  private listeners = new Set<(s: RoomSnapshot) => void>();
  private offs: (() => void)[] = [];
  private timer: ReturnType<typeof setInterval> | undefined;
  private games: Map<string, GameDefinition>;
  private now: () => number;
  private seed: () => number;
  private closed = false;
  private settled = false;
  private settleTimer: ReturnType<typeof setTimeout> | undefined;
  /** False while `state` is only a public copy received from another host. */
  private ownsState = false;
  private publicCache: { from: RoomState | null; to: RoomState | null } = { from: null, to: null };
  /** Host: last private info sent to each player (JSON), so only changes go out. */
  private sentSecrets = new Map<string, string>();
  private sentSecretsRound = -1;
  /** Our own private info for a round. */
  private mySecret: { roundId: number; data: unknown } | null = null;
  /** Recent (host clock - our clock) samples; the largest is the least delayed one. */
  private clockSamples: number[] = [];
  private clockOffset = 0;

  constructor(
    private link: RoomLink,
    private me: PeerMeta,
    private code: string,
    private opts: RoomOptions,
  ) {
    this.games = new Map(opts.games.map((g) => [g.id, g]));
    this.now = opts.now ?? Date.now;
    this.seed = opts.seed ?? randomSeed;
    this.peers = [me];
    this.offs.push(link.onMessage((m) => this.onMessage(m)));
    this.offs.push(link.onPeers((p) => this.onPeers(p)));
    // Ask whoever is host for the current state.
    link.send('hello', null);
    this.timer = setInterval(() => this.tick(), opts.tickMs ?? 250);
    // Do not claim the room until presence had a moment to show who is already here.
    this.settleTimer = setTimeout(() => {
      this.settled = true;
      this.onPeers(this.peers);
    }, opts.settleMs ?? 1500);
  }

  get selfId(): string {
    return this.me.id;
  }

  get hostId(): string {
    return sortPeers(this.peers)[0]?.id ?? this.me.id;
  }

  get isHost(): boolean {
    return this.settled && this.hostId === this.me.id;
  }

  /** Full state as this peer knows it (the host includes hidden game info). */
  getState(): RoomState | null {
    return this.state;
  }

  /** What everyone may see: the state without hidden game info. */
  getPublicState(): RoomState | null {
    if (this.publicCache.from !== this.state) {
      const s = this.state;
      this.publicCache = { from: s, to: s && publicRoomState(s, this.game(s.round?.gameId)) };
    }
    return this.publicCache.to;
  }

  snapshot(): RoomSnapshot {
    const state = this.getPublicState();
    const roundId = state?.round?.id;
    const secret = this.mySecret && this.mySecret.roundId === roundId ? this.mySecret.data : null;
    return { state, peers: this.peers, isHost: this.isHost, selfId: this.me.id, secret };
  }

  /** Estimate of the host's clock (ms). Game deadlines are in host time. */
  hostNow(): number {
    return this.now() + (this.isHost ? 0 : this.clockOffset);
  }

  subscribe(cb: (s: RoomSnapshot) => void): () => void {
    this.listeners.add(cb);
    cb(this.snapshot());
    return () => this.listeners.delete(cb);
  }

  game(id: string | undefined): GameDefinition | undefined {
    return id ? this.games.get(id) : undefined;
  }

  // ---- Commands (host only, except sendAction) ----

  selectGame(gameId: string): void {
    this.hostUpdate((s) => (this.games.has(gameId) ? selectGame(s, gameId) : s));
  }

  /** Host: picks the level (0-2) for a game that supports levels. */
  selectLevel(gameId: string, level: number): void {
    const game = this.games.get(gameId);
    this.hostUpdate((s) => (game ? selectLevel(s, game, level) : s));
  }

  start(): void {
    this.hostUpdate((s) => {
      const game = this.games.get(s.selectedGameId);
      return game ? startRound(s, game, this.seed(), this.now()) : s;
    });
  }

  /** Host: starts a tournament with these games (random order); `reserve` are spares for swaps. */
  startTournament(gameIds: string[], reserve: string[] = []): void {
    this.hostUpdate((s) => startTournament(s, gameIds, this.find, this.seed(), this.now(), reserve));
  }

  /** Host: swaps the announced next tournament game for a different one. */
  rerollTournamentGame(): void {
    this.hostUpdate((s) => rerollTournamentGame(s, this.find, this.seed(), this.now()));
  }

  /** Host: skips the rest of the break and starts the next tournament game now. */
  nextTournamentGame(): void {
    this.hostUpdate((s) => nextTournamentGame(s, this.find, this.seed(), this.now()));
  }

  /** Host: ends the running tournament game without points. */
  skipTournamentGame(): void {
    this.hostUpdate((s) => skipTournamentGame(s));
  }

  /** Host: stops the tournament and shows the final table. */
  endTournament(): void {
    this.hostUpdate((s) => endTournament(s));
  }

  backToLobby(): void {
    this.hostUpdate((s) => backToLobby(s));
  }

  /** Sends a gameplay message; the host applies it (locally when we are the host). */
  sendAction(action: ClientAction): void {
    if (this.isHost) this.applyAction(this.me.id, action);
    else this.link.send('act', action);
  }

  async leave(): Promise<void> {
    if (this.closed) return;
    this.closed = true;
    clearInterval(this.timer);
    clearTimeout(this.settleTimer);
    for (const off of this.offs) off();
    this.listeners.clear();
    await this.link.close();
  }

  // ---- Internals ----

  private find = (id: string): GameDefinition | undefined => this.games.get(id);

  private hostUpdate(fn: (s: RoomState) => RoomState): void {
    if (!this.isHost || !this.state) return;
    this.commit(fn(this.state));
  }

  private commit(next: RoomState, forceBroadcast = false): void {
    const changed = next !== this.state;
    this.state = next;
    if (this.isHost && (changed || forceBroadcast)) {
      this.broadcastState();
      this.sendSecrets(forceBroadcast);
    }
    if (changed || forceBroadcast) this.emit();
  }

  private broadcastState(): void {
    const pub = this.getPublicState();
    if (pub) this.link.send('state', { ...pub, sentAt: this.now() });
  }

  /** Host: sends each seated player their private info when it changed (or to `only`, always). */
  private sendSecrets(force = false, only?: string): void {
    const s = this.state;
    const round = s?.round;
    const game = this.game(round?.gameId);
    if (!s || !round || !game || game.kind !== 'versus' || !game.hidden?.privateView) return;
    if (this.sentSecretsRound !== round.id) {
      this.sentSecrets.clear();
      this.sentSecretsRound = round.id;
    }
    for (const id of round.participants) {
      if (only && id !== only) continue;
      const data = game.hidden.privateView(round.game, id) ?? null;
      const json = JSON.stringify(data);
      if (!force && !only && this.sentSecrets.get(id) === json) continue;
      this.sentSecrets.set(id, json);
      if (id === this.me.id) this.mySecret = { roundId: round.id, data };
      else this.link.send('secret', { to: id, roundId: round.id, data } satisfies SecretMsg);
    }
  }

  private sampleClock(sentAt: unknown): void {
    if (typeof sentAt !== 'number' || !Number.isFinite(sentAt)) return;
    this.clockSamples.push(sentAt - this.now());
    if (this.clockSamples.length > 12) this.clockSamples.shift();
    this.clockOffset = Math.max(...this.clockSamples);
  }

  private emit(): void {
    const snap = this.snapshot();
    for (const cb of [...this.listeners]) cb(snap);
  }

  private onPeers(peers: PeerMeta[]): void {
    if (this.closed) return;
    this.peers = peers.some((p) => p.id === this.me.id) ? peers : sortPeers([...peers, this.me]);
    if (this.isHost) {
      const defaultGame = this.opts.games[0]?.id ?? '';
      let s = this.state ?? createRoomState(this.code, this.me, defaultGame);
      if (!this.ownsState) s = restoreHidden(s, this.game(s.round?.gameId));
      this.ownsState = true;
      s = takeOver(s, this.me.id);
      s = syncPlayers(s, this.peers, this.now());
      // Always re-broadcast when membership changes so newcomers get the state.
      this.commit(s, true);
    }
    this.emit();
  }

  private onMessage(env: Envelope): void {
    if (this.closed) return;
    switch (env.type) {
      case 'hello':
        if (this.isHost && this.state) {
          this.broadcastState();
          this.sendSecrets(false, env.from);
        }
        break;
      case 'secret': {
        const msg = env.data as SecretMsg;
        if (!msg || msg.to !== this.me.id || this.isHost) return;
        if (env.from !== this.hostId && env.from !== this.state?.hostId) return;
        this.mySecret = { roundId: msg.roundId, data: msg.data };
        this.emit();
        break;
      }
      case 'state': {
        const incoming = env.data as RoomState;
        if (!incoming || incoming.hostId !== env.from || incoming.code !== this.code) return;
        if (this.isHost) {
          // Someone else still thinks they are host (presence views differ for a moment).
          // Quietly keep the newer data but do not answer, so two would-be hosts never
          // ping-pong. Our next broadcast carries it once their view catches up.
          if (this.state && incoming.v <= this.state.v) return;
          this.state = restoreHidden({ ...incoming, hostId: this.me.id }, this.game(incoming.round?.gameId));
          this.emit();
          return;
        }
        if (this.state && incoming.hostId !== this.state.hostId) this.clockSamples = [];
        this.sampleClock(incoming.sentAt);
        if (this.state && incoming.v <= this.state.v && incoming.hostId === this.state.hostId) return;
        this.state = incoming;
        this.ownsState = false;
        this.emit();
        break;
      }
      case 'act':
        if (this.isHost) this.applyAction(env.from, env.data as ClientAction);
        break;
    }
  }

  private applyAction(playerId: string, action: ClientAction): void {
    const s = this.state;
    if (!s || !s.round) return;
    const game = this.games.get(s.round.gameId);
    if (!game) return;
    const next = applyClientAction(s, game, playerId, action, this.now());
    if (next) this.commit(next);
  }

  private tick(): void {
    if (!this.isHost || !this.state) return;
    const s = this.state;
    const now = this.now();
    const next = hostTick(s, this.game(s.round?.gameId), now);
    this.commit(tournamentTick(next, this.find, this.seed, now));
  }
}
