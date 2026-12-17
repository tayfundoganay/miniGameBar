import { createPortal } from 'preact/compat';
import { useEffect, useState } from 'preact/hooks';
import type { GameDefinition } from '../core/types';

const SEEN_KEY = 'mgb.howtoSeen';

function seenList(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(SEEN_KEY) ?? '[]');
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

/** True when this browser has already shown the guide of this game. */
export function hasSeenHowTo(gameId: string): boolean {
  return seenList().includes(gameId);
}

export function markHowToSeen(gameId: string): void {
  const list = seenList();
  if (list.includes(gameId)) return;
  try {
    localStorage.setItem(SEEN_KEY, JSON.stringify([...list, gameId]));
  } catch {
    /* private mode: the guide may open again next time */
  }
}

/**
 * The short guide: goal, steps, how to win and an optional tip.
 * `compact` keeps only the goal and how to win (for tight spots like the tournament break).
 */
export function HowToBody({ game, compact = false }: { game: GameDefinition; compact?: boolean }) {
  const h = game.howTo;
  return (
    <div class={`howto ${compact ? 'compact' : ''}`}>
      <p class="howto-row">
        <span class="howto-label">🎯 Amaç</span>
        <span>{h.goal}</span>
      </p>
      {!compact && (
        <div class="howto-row">
          <span class="howto-label">🕹️ Nasıl oynanır?</span>
          <ol class="howto-steps">
            {h.steps.map((s, i) => (
              <li key={i}>{s}</li>
            ))}
          </ol>
        </div>
      )}
      <p class="howto-row">
        <span class="howto-label">🏆 Nasıl kazanılır?</span>
        <span>{h.win}</span>
      </p>
      {!compact && h.tip && (
        <p class="howto-row howto-tip">
          <span class="howto-label">💡 İpucu</span>
          <span>{h.tip}</span>
        </p>
      )}
    </div>
  );
}

/** Modal with the full guide and the detailed rules. Closes with Esc, the button or a click outside. */
export function HowToModal({ game, onClose }: { game: GameDefinition; onClose: () => void }) {
  useEffect(() => {
    markHowToSeen(game.id);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [game.id]);
  return createPortal(
    <div class="howto-backdrop" onClick={onClose}>
      <div
        class="card howto-modal"
        role="dialog"
        aria-modal="true"
        aria-label={`${game.name}: nasıl oynanır?`}
        onClick={(e) => e.stopPropagation()}
      >
        <h3>
          {game.icon} {game.name} <small class="muted">Nasıl oynanır?</small>
        </h3>
        <HowToBody game={game} />
        <details class="howto-more">
          <summary>Ayrıntılı kurallar</summary>
          <p>{game.rules}</p>
        </details>
        <button class="btn primary" type="button" onClick={onClose} autoFocus>
          Anladım
        </button>
      </div>
    </div>,
    document.body,
  );
}

/** "❓ Nasıl oynanır?" button that opens the guide. With `autoOpen` it opens once per browser per game. */
export function HowToButton({
  game,
  small = true,
  label = 'Nasıl oynanır?',
  autoOpen = false,
}: {
  game: GameDefinition;
  small?: boolean;
  label?: string;
  autoOpen?: boolean;
}) {
  const [open, setOpen] = useState(() => autoOpen && !hasSeenHowTo(game.id));
  return (
    <>
      <button
        type="button"
        class={`btn ${small ? 'small' : ''} howto-btn`}
        title={`${game.name}: nasıl oynanır?`}
        onClick={(e) => {
          e.stopPropagation();
          setOpen(true);
        }}
      >
        ❓{label && ` ${label}`}
      </button>
      {open && <HowToModal game={game} onClose={() => setOpen(false)} />}
    </>
  );
}
