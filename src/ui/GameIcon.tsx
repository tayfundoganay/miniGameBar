/** Cube colours; a game always gets the same one. */
const TILES = ['#7f9cf5', '#f2bd4b', '#ee8573', '#58b8a8', '#a78be0', '#8dbb62'];

function tileOf(id: string): string {
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return TILES[h % TILES.length];
}

/** A game's emoji on the front of a coloured cube. The parent's font-size sets the size; `color` picks a cube colour by position instead. */
export function GameIcon({ game, color }: { game: { id: string; icon: string }; color?: number }) {
  return (
    <span class="game-icon" style={{ '--tile': color === undefined ? tileOf(game.id) : TILES[color % TILES.length] }} aria-hidden="true">
      {game.icon}
    </span>
  );
}
