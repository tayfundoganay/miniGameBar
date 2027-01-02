import type { ComponentChildren } from 'preact';
import { createPortal } from 'preact/compat';
import { useEffect, useRef } from 'preact/hooks';
import type { RoomController } from '../core/room';
import { levelOf, type RoomState } from '../core/roomState';
import type { GameDefinition } from '../core/types';
import { GameIcon } from './GameIcon';
import { HowToBody } from './HowTo';
import { LevelPicker } from './LevelPicker';
import { RecordsBoard } from './Records';
import { WeightLine } from './Scoring';
import { TeamPanel } from './Teams';

/**
 * Everything about the picked game in one place: level and teams first, since
 * those are set before every round, then how to play and the records. Slides up
 * from the bottom on phones, a window in the middle elsewhere. `children` is
 * the row of buttons that stays in sight.
 */
export function GameSheet({ room, state, game, isHost, badges, onClose, children }: { room: RoomController; state: RoomState; game: GameDefinition; isHost: boolean; badges: ComponentChildren; onClose: () => void; children: ComponentChildren }) {
  const box = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close.current();
      if (e.key !== 'Tab' || !box.current) return;
      const stops = [...box.current.querySelectorAll<HTMLElement>('button:not(:disabled), summary, a[href]')].filter((el) => el.getClientRects().length);
      const edge = e.shiftKey ? stops[0] : stops[stops.length - 1];
      if (document.activeElement === edge || (e.shiftKey && document.activeElement === box.current)) {
        e.preventDefault();
        (e.shiftKey ? stops[stops.length - 1] : stops[0])?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    document.documentElement.classList.add('sheet-open');
    box.current?.focus();
    return () => {
      window.removeEventListener('keydown', onKey);
      document.documentElement.classList.remove('sheet-open');
      before?.focus?.({ preventScroll: true });
    };
  }, []);
  const level = levelOf(state, game);
  return createPortal(
    <div class="howto-backdrop sheet-backdrop" onClick={onClose}>
      <div class="card game-sheet" ref={box} tabIndex={-1} role="dialog" aria-modal="true" aria-label={game.name} onClick={(e) => e.stopPropagation()}>
        <header class="sheet-head">
          <GameIcon game={game} />
          <div>
            <h3>{game.name}</h3>
            <div class="tags">{badges}</div>
          </div>
          <button type="button" class="sheet-close" aria-label="Kapat" onClick={onClose}>
            ✕
          </button>
        </header>
        <div class="sheet-body">
          <LevelPicker room={room} game={game} level={level} isHost={isHost} />
          <TeamPanel room={room} state={state} game={game} isHost={isHost} />
          <HowToBody game={game} />
          <WeightLine game={game} level={level} />
          <details class="howto-more">
            <summary>Ayrıntılı kurallar</summary>
            <p>{game.rules}</p>
          </details>
          <details class="lobby-records">
            <summary>🏆 Rekorlar</summary>
            <RecordsBoard game={game} level={level} />
          </details>
        </div>
        <footer class="sheet-foot">{children}</footer>
      </div>
    </div>,
    document.body,
  );
}
