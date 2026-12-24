import type { RoomController } from '../core/room';
import { NIGHTMARE, levelLabel, type GameDefinition } from '../core/types';

/** Level buttons (Çaylak / Usta / Efsane, and Kâbus where it exists) for a game with levels; only the host can change them. */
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
      <div class={`level-row ${game.levels.length > NIGHTMARE ? 'four' : ''}`} role="radiogroup" aria-label="Seviye">
        {game.levels.map((desc, i) => (
          <button
            type="button"
            key={i}
            role="radio"
            aria-checked={level === i}
            class={`level-btn ${i === NIGHTMARE ? 'kabus' : ''} ${level === i ? 'on' : ''}`}
            disabled={!isHost}
            onClick={() => room.selectLevel(game.id, i)}
          >
            <b>
              {levelLabel(i)}
            </b>
            <small>{desc}</small>
          </button>
        ))}
      </div>
      {!isHost && <p class="hint">Seviyeyi oda sahibi seçer; herkes aynı seviyede oynar.</p>}
    </div>
  );
}
