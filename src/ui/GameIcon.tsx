/** Pastel tile colours; a game always gets the same one. */
const TILES = ['#ffa9bd', '#ffcf8f', '#a5e3c0', '#9fd2ff', '#cbb6ff', '#ffb899'];

function tileOf(id: string): string {
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return TILES[h % TILES.length];
}

/** A game's emoji on its soft coloured tile. The parent's font-size sets the size. */
export function GameIcon({ game, tilt }: { game: { id: string; icon: string }; tilt?: number }) {
  return (
    <span class="game-icon" style={{ '--tile': tileOf(game.id), ...(tilt !== undefined ? { '--tilt': `${tilt}deg` } : {}) }} aria-hidden="true">
      {game.icon}
    </span>
  );
}
