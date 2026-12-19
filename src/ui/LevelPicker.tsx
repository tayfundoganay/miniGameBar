import type { RoomController } from '../core/room';
import { LEVEL_NAMES, type GameDefinition } from '../core/types';

/** Three level buttons (Çaylak / Usta / Efsane) for a game with levels; only the host can change them. */
export function LevelPicker({
  room,
  game,
  level,
  isHost,
  label = 'Seviye',
}: {
  room: RoomController;
  game: GameDefinition;
  level: number;
  isHost: boolean;
  label?: string;
}) {
  if (!game.levels) return null;
  return (
    <div class="levels">
      <span class="levels-label">{label}</span>
      <div class="level-row" role="radiogroup" aria-label="Seviye">
        {game.levels.map((desc, i) => (
          <button
            type="button"
            key={i}
            role="radio"
            aria-checked={level === i}
            class={`level-btn ${level === i ? 'on' : ''}`}
            disabled={!isHost}
            onClick={() => room.selectLevel(game.id, i)}
          >
            <b>
              {'★'.repeat(i + 1)} {LEVEL_NAMES[i]}
            </b>
            <small>{desc}</small>
          </button>
        ))}
      </div>
      {!isHost && <p class="hint">Seviyeyi oda sahibi seçer; herkes aynı seviyede oynar.</p>}
    </div>
  );
}
