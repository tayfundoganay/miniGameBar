import { useEffect, useState } from 'preact/hooks';
import './aim.css';

const byFinger = () => typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;

/**
 * Boards whose cells are smaller than a fingertip, where a slip loses the
 * game: on touch screens the first tap only shows the stone, which can still
 * be moved, and a second tap on it or the button places it. With a mouse one
 * click places it. `turn` changes with every move and drops the shown stone.
 */
export function useAim(myTurn: boolean, turn: number, place: (cell: number) => void) {
  const [aimed, setAimed] = useState<number | null>(null);
  useEffect(() => setAimed(null), [myTurn, turn]);
  return {
    aimed: myTurn ? aimed : null,
    tap: (cell: number) => {
      if (!byFinger() || cell === aimed) place(cell);
      else setAimed(cell);
    },
    // Always there on touch screens during a turn, so the board does not move when it is needed.
    button: byFinger() && (
      <button type="button" data-fit-end class={`btn primary aim-btn ${myTurn ? '' : 'idle'}`} disabled={!myTurn || aimed === null} onClick={() => aimed !== null && place(aimed)}>
        {aimed === null ? 'Taşın yerini seç' : 'Taşı buraya koy ✓'}
      </button>
    ),
  };
}
