import type { RoomController } from '../core/room';
import type { RoomState } from '../core/roomState';
import type { GameDefinition, Player } from '../core/types';
import { wishList, wishersOf } from '../core/wishes';
import { findGame } from '../games/registry';
import { colorOf } from './colors';
import './wishes.css';

/** The initials of the players who want a game. */
function Faces({ by }: { by: Player[] }) {
  return (
    <span class="wish-faces">
      {by.slice(0, 5).map((p) => (
        <span key={p.id} class="avatar" style={{ background: colorOf(p.color) }}>
          {(p.name.trim()[0] ?? '?').toLocaleUpperCase('tr')}
        </span>
      ))}
      {by.length > 5 && <small>+{by.length - 5}</small>}
    </span>
  );
}

/** On a lobby card: who wants this game. */
export function WishTag({ state, game }: { state: RoomState; game: GameDefinition }) {
  const by = wishersOf(state, game.id);
  if (!by.length) return null;
  return (
    <span class="wish-tag" title={`${by.map((p) => p.name).join(', ')} istiyor`}>
      ✋ <Faces by={by} />
    </span>
  );
}

/** Above the games: everything the room asked for. The host taps one to pick it, the others to join in. */
export function WishBar({ room, state, games, isHost, onPick }: { room: RoomController; state: RoomState; games: GameDefinition[]; isHost: boolean; onPick: (id: string) => void }) {
  const list = wishList(state).filter((w) => games.some((g) => g.id === w.gameId));
  if (!list.length) {
    if (isHost) return null;
    return <p class="hint wish-hint">✋ Oynamak istediğin oyuna dokun, oda sahibi görsün.</p>;
  }
  return (
    <div class="wish-bar">
      <h3>✋ {isHost ? 'Arkadaşların bunları istiyor' : 'Oynamak istedikleriniz'}</h3>
      <div class="wish-row">
        {list.map(({ gameId, by }) => {
          const g = findGame(gameId)!;
          const mine = by.some((p) => p.id === room.selfId);
          return (
            <button key={gameId} type="button" class={`wish-chip ${mine ? 'mine' : ''}`} aria-pressed={isHost ? undefined : mine} onClick={() => (isHost ? onPick(gameId) : room.wish(gameId, !mine))}>
              {g.icon} <b>{g.name}</b> <Faces by={by} />
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** After a round: the players ask for one more, the host sees how many do. */
export function AgainWish({ room, state, game, isHost }: { room: RoomController; state: RoomState; game: GameDefinition; isHost: boolean }) {
  const by = wishersOf(state, game.id);
  const mine = by.some((p) => p.id === room.selfId);
  return (
    <div class="wish-again">
      {!isHost && (
        <button type="button" class={`btn ${mine ? 'primary' : ''}`} aria-pressed={mine} onClick={() => room.wish(game.id, !mine)}>
          {mine ? '✓ Bir daha istiyorsun' : '🔁 Bir daha oynayalım'}
        </button>
      )}
      {by.length > 0 && (
        <span class="wish-tag">
          <Faces by={by} /> bir daha istiyor
        </span>
      )}
    </div>
  );
}

/** In the game's sheet, for guests: ask the host for this game. */
export function WishButton({ room, state, game }: { room: RoomController; state: RoomState; game: GameDefinition }) {
  const mine = wishersOf(state, game.id).some((p) => p.id === room.selfId);
  return (
    <button type="button" class={`btn ${mine ? '' : 'primary'}`} aria-pressed={mine} onClick={() => room.wish(game.id, !mine)}>
      {mine ? '✓ İstedin' : '✋ Bunu oynayalım'}
    </button>
  );
}
