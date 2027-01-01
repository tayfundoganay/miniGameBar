import { createRng, type Rng } from './rng';
import type { RoomState } from './roomState';
import type { GameDefinition, Player, PlayerId, VersusGame } from './types';

/**
 * Computer players ("bilgisayar oyuncuları"): the host adds them to fill the
 * empty seats of a game. They sit in `RoomState.players` like everyone else,
 * but have no page of their own: the host's page moves for them (`BotDriver`).
 *
 * A bot decides with `VersusGame.bot`, which only gets what a player in that
 * seat would see: the public copy of the state and that seat's private info.
 */

export const MAX_BOTS = 5;
const PREFIX = 'bot:';
const NAMES = ['Rıza', 'Pakize', 'Kazım', 'Vildan', 'Dursun'];

export const isBot = (id: PlayerId): boolean => id.startsWith(PREFIX);

export const botsIn = (state: Pick<RoomState, 'players'>): Player[] => state.players.filter((p) => isBot(p.id));
export const humansOnline = (state: Pick<RoomState, 'players'>): Player[] => state.players.filter((p) => p.connected && !isBot(p.id));

/** Can computer players take a seat in this game? */
export const playsWithBots = (game: GameDefinition): boolean => game.kind === 'versus' && !!game.bot && !game.teams;

/**
 * Players a game can count on: everyone online, and the bots when it knows how
 * to play with them. Tournaments are for people only.
 */
export function seatsFor(state: Pick<RoomState, 'players' | 'tournament'>, game: GameDefinition): Player[] {
  const humans = humansOnline(state);
  return playsWithBots(game) && !state.tournament ? [...humans, ...botsIn(state)] : humans;
}

/** Head count to judge a game by: people first, bots only up to what it holds. */
export function headCount(state: Pick<RoomState, 'players' | 'tournament'>, game: GameDefinition): number {
  return Math.max(humansOnline(state).length, Math.min(seatsFor(state, game).length, game.maxPlayers));
}

/** Bots to add before the game can start with the people online; 0 when none are needed or they would not help. */
export function botsNeeded(state: Pick<RoomState, 'players' | 'tournament'>, game: GameDefinition): number {
  if (!playsWithBots(game) || state.tournament) return 0;
  const missing = Math.max(0, game.minPlayers - seatsFor(state, game).length);
  return botsIn(state).length + missing <= MAX_BOTS ? missing : 0;
}

/** The next free bot, or undefined when the room has the most it can have. */
export function nextBot(players: Player[]): Pick<Player, 'id' | 'name'> | undefined {
  const i = NAMES.findIndex((_, k) => !players.some((p) => p.id === PREFIX + k));
  return i < 0 ? undefined : { id: PREFIX + i, name: `${NAMES[i]} 🤖` };
}

/** Did at least two people play this round? Against bots alone it is practice: no records, no progress. */
export const isPractice = (participants: PlayerId[]): boolean => participants.some(isBot) && participants.filter((p) => !isBot(p)).length < 2;

/** How long a bot "thinks" (ms), so people can follow what it does. */
export const THINK_MIN_MS = 900;
export const THINK_MAX_MS = 2_200;

interface Plan {
  /** Game state the bot last looked at. */
  seen: unknown;
  /** When it moves; undefined while it has nothing to do. */
  due?: number;
}

/** Decides when the bots of the running round move. Host only, keeps nothing in the room state. */
export class BotDriver {
  private plans = new Map<PlayerId, Plan>();
  private roundId = -1;

  constructor(private rng: Rng = createRng(Math.floor(Math.random() * 0xffffffff))) {}

  /** The next bot move to apply now, if any. At most one per call, so each bot sees what the others did. */
  next(state: RoomState, game: GameDefinition | undefined, now: number): { id: PlayerId; action: unknown } | null {
    const round = state.round;
    if (state.phase !== 'playing' || !round || game?.kind !== 'versus' || !game.bot) return null;
    if (round.id !== this.roundId) {
      this.plans.clear();
      this.roundId = round.id;
    }
    for (const id of round.participants) {
      if (!isBot(id) || round.dropped?.includes(id)) continue;
      const plan = this.plans.get(id);
      if (plan?.due === undefined) {
        if (plan?.seen === round.game) continue;
        const wants = this.ask(game, round.game, id, round.level) !== null;
        this.plans.set(id, { seen: round.game, ...(wants ? { due: now + THINK_MIN_MS + this.rng() * (THINK_MAX_MS - THINK_MIN_MS) } : {}) });
        continue;
      }
      if (now < plan.due) continue;
      const action = this.ask(game, round.game, id, round.level);
      // If the game turns the move down, the bot waits for the state to change instead of trying forever.
      this.plans.set(id, { seen: round.game });
      if (action !== null) return { id, action };
    }
    return null;
  }

  private ask(game: VersusGame, full: unknown, me: PlayerId, level: number): unknown {
    return askBot(game, full, me, level, this.rng);
  }
}

/** What the bot in seat `me` would do, from what that seat may see. */
export function askBot(game: VersusGame, full: unknown, me: PlayerId, level: number, rng: Rng): unknown {
  const state = game.hidden ? game.hidden.publicView(full) : full;
  const secret = game.hidden?.privateView?.(full, me) ?? null;
  return game.bot!({ state, secret, me, level, rng }) ?? null;
}
