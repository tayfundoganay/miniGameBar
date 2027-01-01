import {
  CHAT_BURST,
  CHAT_GAP_MS,
  CHAT_HISTORY,
  CHAT_MAX_LEN,
  CHAT_RECV_BURST,
  CHAT_WINDOW_MS,
  RateLimiter,
  chatPaused,
  mergeChat,
  parseChat,
  type ChatMessage,
  type ChatWire,
} from './chat';
import { BotDriver, botsNeeded, isBot } from './bots';
import { diff, patch, type DeltaOp } from './delta';
import type { SealedBox, Sealer } from './seal';
import { cleanText } from './text';
import { randomSeed } from './rng';
import {
  addBots,
  applyClientAction,
  backToLobby,
  createRoomState,
  endTournament,
  nextTournamentGame,
  rerollTournamentGame,
  skipTournamentGame,
  startSurvival,
  startTournament,
  tournamentTick,
  chooseHost,
  hostTick,
  kickPlayer,
  publicRoomState,
  removeBot,
  resetMoveClock,
  restoreHidden,
  selectGame,
  selectLevel,
  setTeam,
  shuffleTeams,
  stopWaiting,
  startRound,
  syncPlayers,
  takeOver,
  unkickPlayer,
  type ClientAction,
  type RoomState,
} from './roomState';
import type { GameDefinition } from './types';
import { setWish } from './wishes';
import { sortPeers, type Envelope, type LinkStatus, type PeerMeta, type RoomLink } from '../net/transport';

export interface RoomSnapshot {
  state: RoomState | null;
  peers: PeerMeta[];
  isHost: boolean;
  selfId: string;
  /** This player's private game info for the current round (see `HiddenInfo.privateView`). */
  secret: unknown;
  /** Room chat lines, oldest first. */
  chat: ChatMessage[];
  /** 'lost' while the connection is down (shown as a banner). */
  connection: LinkStatus;
}

/** Result of `sendChat`: sent, or why not. */
export type ChatSendResult = { ok: true } | { ok: false; reason: 'empty' | 'paused' | 'slow'; waitMs?: number };

/** Host -> newcomer: recent chat lines. */
interface ChatLogMsg {
  to: string;
  lines: ChatMessage[];
}

/** Host -> everyone: what changed since the host's previous broadcast (version `base`). */
interface DeltaMsg {
  code: string;
  hostId: string;
  base: number;
  v: number;
  term?: number;
  sentAt: number;
  ops: DeltaOp[];
}

/** At most one state broadcast per this many ms; changes in between are merged. */
export const STATE_GAP_MS = 200;
/** A full copy goes out at least this often, so a peer that missed a delta catches up. */
export const KEYFRAME_MS = 10_000;

/**
 * A peer whose page has been in the background this long (phone locked, other
 * app) no longer hosts: its timers stop there, so the game would freeze for
 * everyone. Short trips (sharing the invite link) do not move the room.
 */
export const AWAY_GRACE_MS = 8_000;

/** Largest live view frame (JSON characters) a peer sends or accepts. */
export const STREAM_MAX_CHARS = 60_000;

/** Peer -> everyone: a live view frame of a game (e.g. a relay runner's screen). Never stored in the room state. */
interface StreamMsg {
  roundId: number;
  data: unknown;
}

/** Asks the host for the state. `term` lets a newer host notice that we are behind. */
interface HelloMsg {
  resync?: boolean;
  term?: number;
}

/** Player -> host: would like to play this game, or not any more. */
interface WishMsg {
  gameId: string;
  on: boolean;
}

/** To a host who came back with an old copy: the room went on without them. */
interface NewerMsg {
  to: string;
  state: RoomState;
  /** The sender hosts this copy (and has its hidden info): the old host should step back. */
  owner: boolean;
}

/** A room as one device last knew it, to reopen it when everyone dropped out. */
export interface RoomCopy {
  state: RoomState;
  /** True when it includes the hidden game info (this device was the host). */
  full: boolean;
}

/** A private message from the host to one player. */
interface SecretMsg {
  to: string;
  roundId: number;
  /** Increases with every secret a host sends, so a late (older) one is ignored. */
  n: number;
  /** Sealed for `to` only (see `core/seal.ts`). */
  box?: SealedBox;
  /** Unsealed: only when the player's page cannot seal (no WebCrypto, e.g. plain-http LAN testing). */
  data?: unknown;
}

const secretAad = (to: string, roundId: number, n: number) => `mgb-secret|${to}|${roundId}|${n}`;

export interface RoomOptions {
  games: GameDefinition[];
  now?: () => number;
  seed?: () => number;
  /** Host housekeeping interval (ms). */
  tickMs?: number;
  /** How long a newcomer waits for presence before it may act as host (ms). */
  settleMs?: number;
  /** Minimum gap between state broadcasts (ms), see STATE_GAP_MS. */
  stateGapMs?: number;
  /** Our key pair for private game info; its public key must be in our presence meta (`key`). */
  sealer?: Sealer;
  /** Our copy of this room from before we dropped out; used only if nobody is there to give us a live one. */
  resume?: RoomCopy;
}

const termOf = (s: RoomState | null | undefined): number => s?.term ?? 0;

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
  /** Host: counter for outgoing secrets. Guest: the newest secret we accepted. */
  private secretSeq = 0;
  private lastSecret = { from: '', n: 0 };
  /** Recent (host clock - our clock) samples; the largest is the least delayed one. */
  private clockSamples: number[] = [];
  private clockOffset = 0;
  private chat: ChatMessage[] = [];
  private streamListeners = new Set<(from: string, data: unknown) => void>();
  private chatSeq = 0;
  private chatOut = new RateLimiter(CHAT_BURST, CHAT_WINDOW_MS, CHAT_GAP_MS);
  private chatIn = new Map<string, RateLimiter>();
  /** Host: the public state last broadcast (deltas are relative to it) and when. */
  private lastSent: RoomState | null = null;
  private lastSentAt = -Infinity;
  private lastFullAt = -Infinity;
  private sendTimer: ReturnType<typeof setTimeout> | undefined;
  /** When we first saw each away peer (our clock). */
  private awaySeen = new Map<string, number>();
  private awayAt: number | null = null;
  private lastHostId = '';
  private connection: LinkStatus = 'ok';
  /** Guest: when we last asked the host for a full copy. */
  private resyncAt = -Infinity;
  private resyncTimer: ReturnType<typeof setTimeout> | undefined;
  /** Players who said they are leaving on purpose. */
  private byes = new Set<string>();
  private bots = new BotDriver();
  private newerSentAt = -Infinity;
  /** Everyone presence has shown us since we (re)connected. */
  private seen = new Set<string>();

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
    if (link.onStatus) {
      this.offs.push(
        link.onStatus((st) => {
          this.connection = st;
          if (st === 'ok') this.reconnected();
          this.emit();
        }),
      );
    }
    // Ask whoever is host for the current state.
    link.send('hello', null);
    this.timer = setInterval(() => this.tick(), opts.tickMs ?? 250);
    this.settle();
  }

  /** Do not claim the room until presence had a moment to show who is already here. */
  private settle(): void {
    this.settled = false;
    clearTimeout(this.settleTimer);
    this.settleTimer = setTimeout(() => {
      this.settled = true;
      this.onPeers(this.peers);
    }, this.opts.settleMs ?? 1500);
  }

  /** Back online: ask for anything we missed, and find out whether someone else hosts by now. */
  private reconnected(): void {
    const hosting = this.isHost && this.ownsState;
    this.seen.clear();
    if (!hosting) this.settle();
    this.link.send('hello', { resync: true, term: termOf(this.state) } satisfies HelloMsg);
    if (hosting) this.broadcastState(true);
  }

  get selfId(): string {
    return this.me.id;
  }

  /** The player the last host chose, else the earliest peer that is not away for long; if everyone is away, the earliest. */
  get hostId(): string {
    const kicked = this.state?.kicked;
    const sorted = sortPeers(this.peers).filter((p) => !kicked?.includes(p.id));
    const now = this.now();
    const here = (p: PeerMeta) => {
      const seen = this.awaySeen.get(p.id);
      return seen === undefined || now - seen < AWAY_GRACE_MS;
    };
    const present = sorted.find((p) => p.id === this.state?.chosenHost && here(p)) ?? sorted.find(here);
    return (present ?? sorted[0])?.id ?? this.me.id;
  }

  /**
   * The page went to the background or came back. Others see it in presence;
   * after AWAY_GRACE_MS the next player takes over hosting. Coming back after a
   * hand-over we re-enter the hosting line at the end, so the room does not
   * bounce back (each hand-over re-deals hidden cards).
   */
  setAway(away: boolean): void {
    if (this.closed || !this.link.updateMeta) return;
    const now = this.now();
    if (away) {
      if (this.awayAt !== null) return;
      this.awayAt = now;
      this.link.updateMeta({ away: true });
      return;
    }
    if (this.awayAt === null) return;
    const long = now - this.awayAt >= AWAY_GRACE_MS;
    this.awayAt = null;
    const handedOver = this.state !== null && this.state.hostId !== this.me.id;
    if (long && handedOver) {
      this.me = { ...this.me, joinedAt: now };
      this.link.updateMeta({ away: false, joinedAt: now });
    } else {
      this.link.updateMeta({ away: false });
    }
    if (!this.isHost) this.link.send('hello', { resync: true, term: termOf(this.state) } satisfies HelloMsg);
  }

  /** Shows our account level (or none after signing out) to the room. */
  setLevel(lvl: number | undefined): void {
    if (this.closed || !this.link.updateMeta || this.me.lvl === lvl) return;
    this.me = { ...this.me, lvl };
    this.link.updateMeta({ lvl });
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
    return { state, peers: this.peers, isHost: this.isHost, selfId: this.me.id, secret, chat: this.chat, connection: this.connection };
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

  /** Host: picks the level (0-2, or 3 where Kâbus exists) for a game that supports levels. */
  selectLevel(gameId: string, level: number): void {
    const game = this.games.get(gameId);
    this.hostUpdate((s) => (game ? selectLevel(s, game, level) : s));
  }

  /** Host: puts a player in team 0 or 1 for team games (-1: placed automatically). */
  setTeam(playerId: string, team: number): void {
    this.hostUpdate((s) => setTeam(s, playerId, team));
  }

  /** Host: random, balanced teams. */
  shuffleTeams(): void {
    this.hostUpdate((s) => shuffleTeams(s, this.seed()));
  }

  /** Host: starts the selected game; `fill` first seats the computer players it is short of. */
  start(fill = false): void {
    this.hostUpdate((s) => {
      const game = this.games.get(s.selectedGameId);
      if (!game) return s;
      const ready = fill ? addBots(s, botsNeeded(s, game), this.now()) : s;
      return startRound(ready, game, this.seed(), this.now());
    });
  }

  /** Host: one more computer player in the room. */
  addBot(): void {
    this.hostUpdate((s) => addBots(s, 1, this.now()));
  }

  /** Host: takes a computer player out of the room. */
  removeBot(playerId: string): void {
    this.hostUpdate((s) => removeBot(s, playerId));
  }

  /**
   * Host: starts a tournament with these games (random order); `reserve` are
   * spares for swaps. With `picked` (multi-game mode) they are played in the
   * given order, all at `level` when given.
   */
  startTournament(gameIds: string[], reserve: string[] = [], opts: { picked?: boolean; level?: number } = {}): void {
    this.hostUpdate((s) => startTournament(s, gameIds, this.find, this.seed(), this.now(), reserve, opts));
  }

  /** Host: starts Son Kalan with everyone online; `gameIds` is the pool of races to draw from. */
  startSurvival(gameIds: string[]): void {
    this.hostUpdate((s) => startSurvival(s, gameIds, this.find, this.seed(), this.now()));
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

  /** Host: goes on without the players whose connection dropped. */
  stopWaiting(): void {
    this.hostUpdate((s) => stopWaiting(s, this.now()));
  }

  /** Host: removes a player from the room; their page sees it in the state and leaves. */
  kick(playerId: string): void {
    this.hostUpdate((s) => kickPlayer(s, playerId, this.now()));
  }

  /** Host: lets a removed player in again. */
  unkick(playerId: string): void {
    this.hostUpdate((s) => syncPlayers(unkickPlayer(s, playerId), this.peers, this.now(), this.byes));
  }

  /**
   * Host: hands the room over. The choice is part of the state, so everyone
   * agrees on it at once; presence, which orders the hosts otherwise, reaches
   * the players at different moments.
   */
  makeHost(playerId: string): void {
    if (!this.isHost || !this.state || playerId === this.me.id || !this.peers.some((p) => p.id === playerId && !p.away)) return;
    this.state = chooseHost(this.state, playerId);
    this.handOver();
    this.emit();
  }

  /** The state in which we stopped hosting. Sent again until the chosen player answers, in case it got lost. */
  private handOver(): void {
    this.lastSent = null;
    this.lastSentAt = this.now();
    clearTimeout(this.sendTimer);
    this.sendTimer = undefined;
    this.link.send('state', { ...this.getPublicState()!, sentAt: this.lastSentAt });
  }

  backToLobby(): void {
    this.hostUpdate((s) => backToLobby(s));
  }

  /** Sends a gameplay message; the host applies it (locally when we are the host). */
  sendAction(action: ClientAction): void {
    if (this.isHost) this.applyAction(this.me.id, action);
    else this.link.send('act', action);
  }

  /** Asks the host for a game (`on`), or takes it back. */
  wish(gameId: string, on: boolean): void {
    if (this.isHost) this.applyWish(this.me.id, { gameId, on });
    else this.link.send('wish', { gameId, on } satisfies WishMsg);
  }

  /** Sends a room chat line to everyone (no host round trip). */
  sendChat(raw: string): ChatSendResult {
    const text = cleanText(raw, CHAT_MAX_LEN);
    if (!text) return { ok: false, reason: 'empty' };
    const s = this.getPublicState();
    if (chatPaused(s, this.game(s?.round?.gameId))) return { ok: false, reason: 'paused' };
    const now = this.now();
    const waitMs = this.chatOut.take(now);
    if (waitMs > 0) return { ok: false, reason: 'slow', waitMs };
    // Time-based counter so ids stay unique when the same player rejoins.
    this.chatSeq = Math.max(this.chatSeq + 1, now);
    const wire: ChatWire = { n: this.chatSeq, name: this.me.name, text, at: now };
    this.link.send('chat', wire);
    this.addChat([{ id: `${this.me.id}:${wire.n}`, from: this.me.id, name: this.me.name, text, at: now }]);
    return { ok: true };
  }

  /**
   * Sends a live view frame of the current round to everyone, peer to peer
   * (no host round trip, not part of the state). Too large frames are dropped.
   */
  sendStream(data: unknown): void {
    const roundId = this.getPublicState()?.round?.id;
    if (this.closed || roundId === undefined) return;
    let size: number;
    try {
      size = JSON.stringify(data)?.length ?? 0;
    } catch {
      return;
    }
    if (size > STREAM_MAX_CHARS) return;
    this.link.send('stream', { roundId, data } satisfies StreamMsg);
  }

  /** Live view frames from the players of the current round. */
  onStream(cb: (from: string, data: unknown) => void): () => void {
    this.streamListeners.add(cb);
    return () => this.streamListeners.delete(cb);
  }

  /** What to keep on this device so the room can be reopened (see `RoomOptions.resume`). */
  copy(): RoomCopy | null {
    return this.state && { state: this.state, full: this.ownsState };
  }

  /** `forGood`: the player chose to leave. False when the page just closes: they may be right back. */
  async leave(forGood = true): Promise<void> {
    if (this.closed) return;
    if (forGood) this.link.send('bye', null);
    this.closed = true;
    clearInterval(this.timer);
    clearTimeout(this.settleTimer);
    clearTimeout(this.sendTimer);
    clearTimeout(this.resyncTimer);
    for (const off of this.offs) off();
    this.listeners.clear();
    this.streamListeners.clear();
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

  /**
   * Host: sends the state now, or soon when a broadcast just went out. Quick
   * changes (scores, moves, drawing) are merged into one message so a busy
   * room stays well under the realtime service's message limits.
   */
  private broadcastState(full = false): void {
    if (full) this.lastSent = null;
    const gap = this.opts.stateGapMs ?? STATE_GAP_MS;
    // A full copy (someone just joined or missed a message) goes out right away.
    const wait = full ? 0 : this.lastSentAt + gap - this.now();
    if (wait <= 0) {
      clearTimeout(this.sendTimer);
      this.sendTimer = undefined;
      this.flushState();
    } else if (this.sendTimer === undefined) {
      this.sendTimer = setTimeout(() => {
        this.sendTimer = undefined;
        this.flushState();
      }, wait);
    }
  }

  private flushState(): void {
    if (this.closed || !this.isHost) return;
    const pub = this.getPublicState();
    if (!pub) return;
    const now = this.now();
    const prev = this.lastSent;
    if (prev === pub && now - this.lastFullAt < KEYFRAME_MS) return;
    this.lastSentAt = now;
    this.lastSent = pub;
    if (prev && prev.hostId === pub.hostId && termOf(prev) === termOf(pub) && prev.v < pub.v && now - this.lastFullAt < KEYFRAME_MS) {
      const ops = diff(prev, pub);
      // Small changes go as a delta; a rewrite of most of the state goes in full.
      const size = JSON.stringify(ops).length;
      if (size < 2000 || size < JSON.stringify(pub).length * 0.6) {
        this.link.send('delta', { code: this.code, hostId: pub.hostId, base: prev.v, v: pub.v, term: termOf(pub), sentAt: now, ops } satisfies DeltaMsg);
        return;
      }
    }
    this.lastFullAt = now;
    this.link.send('state', { ...pub, sentAt: now });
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
      if (isBot(id)) continue;
      if (only && id !== only) continue;
      const data = game.hidden.privateView(round.game, id) ?? null;
      const json = JSON.stringify(data);
      if (!force && !only && this.sentSecrets.get(id) === json) continue;
      this.sentSecrets.set(id, json);
      if (id === this.me.id) this.mySecret = { roundId: round.id, data };
      else this.sendSecret(id, round.id, data);
    }
  }

  /** Host: sends one player their private info, sealed with their key when they have one. */
  private sendSecret(to: string, roundId: number, data: unknown): void {
    // Time-based so a new host's numbers do not fall behind the old host's.
    this.secretSeq = Math.max(this.secretSeq + 1, this.now());
    const n = this.secretSeq;
    const peer = this.peers.find((p) => p.id === to);
    // Not in presence yet: we do not know their key. They get it when presence syncs.
    if (!peer) return;
    const key = peer.key;
    const sealer = this.opts.sealer;
    if (!sealer || !key) {
      this.link.send('secret', { to, roundId, n, data } satisfies SecretMsg);
      return;
    }
    sealer.seal(key, data, secretAad(to, roundId, n)).then(
      (box) => {
        if (!this.closed) this.link.send('secret', { to, roundId, n, box } satisfies SecretMsg);
      },
      () => {
        /* their key is broken: they get the info again on their next hello */
      },
    );
  }

  private acceptSecret(from: string, msg: SecretMsg, data: unknown): void {
    if (this.closed) return;
    if (from === this.lastSecret.from && msg.n <= this.lastSecret.n) return;
    this.lastSecret = { from, n: msg.n };
    this.mySecret = { roundId: msg.roundId, data };
    this.emit();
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
    const now = this.now();
    for (const p of this.peers) {
      this.seen.add(p.id);
      if (!p.away) this.awaySeen.delete(p.id);
      else if (!this.awaySeen.has(p.id)) this.awaySeen.set(p.id, now);
    }
    this.lastHostId = this.hostId;
    if (this.isHost) {
      const defaultGame = this.opts.games[0]?.id ?? '';
      // Nobody answered: reopen the room from our own copy, if we have one.
      const copy = this.state ? null : (this.opts.resume ?? null);
      let s = this.state ?? copy?.state ?? createRoomState(this.code, this.me, defaultGame);
      if (!this.ownsState) {
        this.lastSent = null;
        if (!copy?.full) s = restoreHidden(s, this.game(s.round?.gameId));
        s = resetMoveClock(s, this.now());
      }
      this.ownsState = true;
      // Only a host we saw go is really gone; otherwise our presence view may just be incomplete.
      s = takeOver(s, this.me.id, !copy && this.seen.has(s.hostId));
      s = syncPlayers(s, this.peers, this.now(), this.byes);
      // Always re-broadcast when membership changes so newcomers get the state.
      this.commit(s, true);
    }
    this.emit();
  }

  /**
   * Someone acts as host with a copy older than ours (their connection dropped
   * and the room went on). The one hosting our copy tells them, or anyone who
   * has it when that host is gone.
   */
  private offerNewer(to: string): void {
    const pub = this.getPublicState();
    if (!pub || this.now() - this.newerSentAt < 500) return;
    const owner = this.ownsState && pub.hostId === this.me.id;
    if (!owner && pub.hostId !== to && this.peers.some((p) => p.id === pub.hostId)) return;
    this.newerSentAt = this.now();
    this.link.send('newer', { to, state: { ...pub, sentAt: this.now() }, owner } satisfies NewerMsg);
  }

  /** The room went on under another host while we were gone: follow them, at the end of the hosting line. */
  private stepBack(incoming: RoomState): void {
    this.me = { ...this.me, joinedAt: this.now() };
    this.peers = sortPeers(this.peers.map((p) => (p.id === this.me.id ? { ...p, joinedAt: this.me.joinedAt } : p)));
    this.state = incoming;
    this.ownsState = false;
    this.lastSent = null;
    clearTimeout(this.sendTimer);
    this.sendTimer = undefined;
    this.clockSamples = [];
    this.sampleClock(incoming.sentAt);
    this.lastHostId = this.hostId;
    this.link.updateMeta?.({ joinedAt: this.me.joinedAt });
    this.emit();
  }

  /** We are the only host left, but others hold a newer copy: go on from that one. */
  private adopt(incoming: RoomState): void {
    this.state = incoming;
    this.ownsState = false;
    this.onPeers(this.peers);
  }

  private onMessage(env: Envelope): void {
    if (this.closed) return;
    switch (env.type) {
      case 'bye':
        this.byes.add(env.from);
        if (this.isHost && this.state) this.commit(syncPlayers(this.state, this.peers, this.now(), this.byes));
        break;
      case 'newer': {
        const msg = env.data as NewerMsg;
        if (!msg || msg.to !== this.me.id || msg.state?.code !== this.code || !this.isHost) return;
        if (termOf(msg.state) <= termOf(this.state)) return;
        const canFollow = msg.owner && msg.state.hostId === env.from && this.link.updateMeta && this.peers.some((p) => p.id === env.from);
        if (canFollow) this.stepBack(msg.state);
        else this.adopt(msg.state);
        break;
      }
      case 'hello':
        this.byes.delete(env.from);
        if (!this.isHost && this.ownsState && this.state?.hostId === this.me.id) {
          // They are ahead of us in line but behind in the game.
          const theirs = (env.data as HelloMsg | null)?.term;
          if (typeof theirs === 'number' && theirs < termOf(this.state)) this.offerNewer(env.from);
        }
        if (this.isHost && this.state) {
          this.broadcastState(true);
          this.sendSecrets(false, env.from);
          if (this.chat.length && !(env.data as HelloMsg | null)?.resync) {
            this.link.send('chatlog', { to: env.from, lines: this.chat.slice(-CHAT_HISTORY) } satisfies ChatLogMsg);
          }
        }
        break;
      case 'chat': {
        const msg = parseChat(env.from, env.data);
        if (!msg) return;
        let limit = this.chatIn.get(env.from);
        if (!limit) this.chatIn.set(env.from, (limit = new RateLimiter(CHAT_RECV_BURST, CHAT_WINDOW_MS)));
        if (limit.take(this.now()) > 0) return;
        this.addChat([msg]);
        break;
      }
      case 'chatlog': {
        const log = env.data as ChatLogMsg;
        if (!log || log.to !== this.me.id || !Array.isArray(log.lines)) return;
        if (env.from !== this.hostId && env.from !== this.state?.hostId) return;
        const lines = log.lines.slice(-CHAT_HISTORY).flatMap((l) => {
          const from = typeof l?.from === 'string' ? l.from : '';
          const m = from && parseChat(from, { n: 0, name: l.name, text: l.text, at: l.at });
          return m && typeof l.id === 'string' ? [{ ...m, id: l.id }] : [];
        });
        this.addChat(lines);
        break;
      }
      case 'secret': {
        const msg = env.data as SecretMsg;
        if (!msg || msg.to !== this.me.id || this.isHost) return;
        if (env.from !== this.hostId && env.from !== this.state?.hostId) return;
        if (typeof msg.n !== 'number' || typeof msg.roundId !== 'number') return;
        if (!msg.box) {
          this.acceptSecret(env.from, msg, msg.data ?? null);
          return;
        }
        const hostKey = this.peers.find((p) => p.id === env.from)?.key;
        const sealer = this.opts.sealer;
        if (!sealer || !hostKey) return;
        sealer.open(hostKey, msg.box, secretAad(this.me.id, msg.roundId, msg.n)).then(
          (data) => this.acceptSecret(env.from, msg, data),
          () => {
            /* not for us or tampered with */
          },
        );
        break;
      }
      case 'state': {
        const incoming = env.data as RoomState;
        if (!incoming || incoming.hostId !== env.from || incoming.code !== this.code) return;
        if (this.state && termOf(incoming) < termOf(this.state)) {
          this.offerNewer(env.from);
          return;
        }
        if (this.isHost && this.state && termOf(incoming) > termOf(this.state) && this.link.updateMeta && this.peers.some((p) => p.id === env.from)) {
          this.stepBack(incoming);
          return;
        }
        if (this.isHost) {
          // Someone else still thinks they are host (presence views differ for a moment).
          // Quietly keep the newer data but do not answer, so two would-be hosts never
          // ping-pong. Our next broadcast carries it once their view catches up.
          if (this.state && termOf(incoming) === termOf(this.state) && incoming.v <= this.state.v) return;
          this.state = restoreHidden({ ...incoming, hostId: this.me.id }, this.game(incoming.round?.gameId));
          this.emit();
          return;
        }
        if (this.state && incoming.hostId !== this.state.hostId) this.clockSamples = [];
        this.sampleClock(incoming.sentAt);
        if (this.state && incoming.v <= this.state.v && incoming.hostId === this.state.hostId && termOf(incoming) === termOf(this.state)) return;
        this.state = incoming;
        this.ownsState = false;
        // The last host chose us: take over right away.
        if (this.isHost) this.onPeers(this.peers);
        else this.emit();
        break;
      }
      case 'delta': {
        const d = env.data as DeltaMsg;
        if (!d || d.hostId !== env.from || d.code !== this.code || !Array.isArray(d.ops)) return;
        const cur = this.state;
        if (cur && (d.term ?? 0) < termOf(cur)) {
          this.offerNewer(env.from);
          return;
        }
        if (this.isHost) return;
        const sameTerm = (d.term ?? 0) === termOf(cur);
        if (cur && sameTerm && d.v <= cur.v && d.hostId === cur.hostId) return;
        if (!cur || !sameTerm || cur.v !== d.base || cur.hostId !== d.hostId) {
          this.requestResync();
          return;
        }
        let next: RoomState;
        try {
          next = patch(cur, d.ops);
        } catch {
          this.requestResync();
          return;
        }
        this.sampleClock(d.sentAt);
        this.state = { ...next, v: d.v, sentAt: d.sentAt };
        this.ownsState = false;
        this.emit();
        break;
      }
      case 'stream': {
        const msg = env.data as StreamMsg;
        const round = this.state?.round;
        if (!msg || !round || msg.roundId !== round.id || !round.participants.includes(env.from)) return;
        for (const cb of [...this.streamListeners]) cb(env.from, msg.data);
        break;
      }
      case 'wish':
        this.applyWish(env.from, env.data as WishMsg | null);
        break;
      case 'act':
        if (this.isHost) this.applyAction(env.from, env.data as ClientAction);
        break;
    }
  }

  /** Guest: we missed a message; ask the host for a full copy (at most once a second). */
  private requestResync(): void {
    if (this.resyncTimer !== undefined || this.closed) return;
    const wait = Math.max(0, this.resyncAt + 1000 - this.now());
    this.resyncTimer = setTimeout(() => {
      this.resyncTimer = undefined;
      if (this.closed || this.isHost) return;
      this.resyncAt = this.now();
      this.link.send('hello', { resync: true, term: termOf(this.state) } satisfies HelloMsg);
    }, wait);
  }

  private addChat(lines: ChatMessage[]): void {
    const next = mergeChat(this.chat, lines);
    if (next === this.chat) return;
    this.chat = next;
    this.emit();
  }

  private applyAction(playerId: string, action: ClientAction): void {
    const s = this.state;
    if (!s || !s.round) return;
    const game = this.games.get(s.round.gameId);
    if (!game) return;
    const next = applyClientAction(s, game, playerId, action, this.now());
    if (next) this.commit(next);
  }

  private applyWish(playerId: string, msg: WishMsg | null): void {
    if (msg && this.games.has(msg.gameId)) this.hostUpdate((s) => setWish(s, playerId, msg.gameId, !!msg.on));
  }

  private tick(): void {
    // An away host's grace may run out, or the host may choose another, without any presence change: re-check who hosts.
    if (this.settled && this.hostId !== this.lastHostId) this.onPeers(this.peers);
    if (!this.isHost && this.ownsState && this.state?.chosenHost && this.state.hostId === this.me.id && this.now() - this.lastSentAt > 1000) this.handOver();
    if (!this.isHost || !this.state) return;
    // Cut off from the others: they go on without us, so do not run their game here.
    if (this.connection === 'lost' && this.peers.length > 1) return;
    const s = this.state;
    const now = this.now();
    const next = hostTick(s, this.game(s.round?.gameId), now);
    this.commit(tournamentTick(next, this.find, this.seed, now));
    const move = this.bots.next(this.state, this.game(this.state.round?.gameId), now);
    if (move) this.applyAction(move.id, { t: 'game', roundId: this.state.round!.id, action: move.action });
  }
}
