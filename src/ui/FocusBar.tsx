import { useEffect, useState } from 'preact/hooks';
import type { RoomController } from '../core/room';
import type { RoomState, Round } from '../core/roomState';
import { LEVEL_NAMES, levelFor, levelStars, type GameDefinition } from '../core/types';
import { HowToButton } from './HowTo';
import { useFullScreen } from './mobile';
import { PlayerList } from './PlayerList';
import { ReactionButton } from './Reactions';

export interface RoomAction {
  label: string;
  title?: string;
  run: () => void;
}

interface Props {
  room: RoomController;
  state: RoomState;
  round: Round;
  game: GameDefinition;
  selfId: string;
  /** Host-only buttons (end the round, skip the game…). */
  actions: RoomAction[];
  onLeave: () => void;
}

/**
 * Phones, while a round runs: one slim bar instead of the room's top bar, the
 * player strip and the game title, so the game gets the whole screen. The rest
 * waits behind ☰. The chat button sits in this bar too (see `.chat-fab`).
 */
export function FocusBar({ room, state, round, game, selfId, actions, onLeave }: Props) {
  const [open, setOpen] = useState(false);
  const full = useFullScreen();
  const t = state.tournament;
  const level = levelFor(game, round.level);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const act = (run: () => void) => () => {
    setOpen(false);
    run();
  };

  return (
    <>
      <header class="focus-bar">
        <button type="button" class="focus-btn focus-menu-btn" onClick={() => setOpen(true)} aria-haspopup="dialog" aria-expanded={open} aria-label="Menü">
          ☰
        </button>
        <span class="focus-title">
          <b>
            {game.icon} {game.name}
          </b>
          {game.levels && (
            <span class="focus-stars" title={LEVEL_NAMES[level]}>
              {levelStars(level)}
            </span>
          )}
          {t && (
            <span class="focus-count">
              {t.survival ? `🪓 ${t.survival.alive.length} kişi` : `${t.index + 1}/${t.gameIds.length}`}
            </span>
          )}
        </span>
        <span class="focus-rotate">📱 Telefonu dik tutunca tahta büyür</span>
        <ReactionButton room={room} state={state} />
        <HowToButton key={game.id} game={game} label="" />
      </header>
      {open && (
        <div class="focus-scrim" onClick={() => setOpen(false)}>
          <section class="card focus-menu" role="dialog" aria-modal="true" aria-label="Oyun menüsü" onClick={(e) => e.stopPropagation()}>
            <div class="focus-menu-head">
              <h3>
                {game.icon} {game.name}
              </h3>
              <button type="button" class="btn small ghost" onClick={() => setOpen(false)} aria-label="Menüyü kapat">
                ✕
              </button>
            </div>
            <button type="button" class="btn primary" onClick={() => setOpen(false)}>
              ▶ Oyuna dön
            </button>
            {full.mode === 'toggle' && (
              <button type="button" class="btn" onClick={act(full.toggle)}>
                {full.on ? '⛶ Tam ekrandan çık' : '⛶ Tam ekran yap'}
              </button>
            )}
            {full.mode === 'install' && (
              <p class="hint">
                📲 Tam ekran için: tarayıcının <b>Paylaş</b> menüsünden <b>Ana Ekrana Ekle</b>'ye dokun, siteyi oradaki simgeden aç.
              </p>
            )}
            {actions.map((a) => (
              <button type="button" class="btn" key={a.label} title={a.title} onClick={act(a.run)}>
                {a.label}
              </button>
            ))}
            <button type="button" class="btn focus-leave" onClick={act(onLeave)}>
              Odadan çık
            </button>
            <PlayerList room={room} state={state} selfId={selfId} />
          </section>
        </div>
      )}
    </>
  );
}
