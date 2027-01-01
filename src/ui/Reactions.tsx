import { humansOnline } from '../core/bots';
import { useEffect, useRef, useState } from 'preact/hooks';
import { chatPaused, type ChatMessage } from '../core/chat';
import type { RoomController } from '../core/room';
import type { RoomState } from '../core/roomState';
import { findGame } from '../games/registry';
import { colorOf } from './colors';
import './reactions.css';

/** Quick reactions, one tap to send. In the chat they are ordinary lines. */
export const QUICK = ['👍', '😂', '🔥', 'GG', '😮', '👏'];

/** How long a reaction floats over the game. Keep in step with reactions.css. */
const FLOAT_MS = 2600;
const MAX_FLOATS = 6;

interface Float {
  key: string;
  text: string;
  name: string;
  color: number | undefined;
}

/** Reactions rise over the page for a moment, so they are seen during a game with the chat closed. */
export function ReactionFloats({ state, chat, selfId }: { state: RoomState; chat: ChatMessage[]; selfId: string }) {
  const [floats, setFloats] = useState<Float[]>([]);
  // The lines that were already there (a newcomer gets the last 30) do not float.
  const seen = useRef(new Set(chat.map((m) => m.id)));
  const since = useRef(Date.now());
  useEffect(() => {
    const fresh = chat.filter((m) => !seen.current.has(m.id));
    for (const m of fresh) seen.current.add(m.id);
    const added = fresh
      .filter((m) => QUICK.includes(m.text) && (m.from === selfId || Date.now() - since.current > 3000))
      .map((m) => ({ key: m.id, text: m.text, name: m.from === selfId ? 'Sen' : m.name, color: state.players.find((p) => p.id === m.from)?.color }));
    if (!added.length) return;
    setFloats((f) => [...f, ...added].slice(-MAX_FLOATS));
    const gone = new Set(added.map((a) => a.key));
    setTimeout(() => setFloats((f) => f.filter((x) => !gone.has(x.key))), FLOAT_MS);
  }, [chat]);
  if (!floats.length) return null;
  return (
    <div class="floats" aria-hidden="true">
      {floats.map((f) => (
        <span key={f.key} class="float">
          <span class="float-text">{f.text}</span>
          <small style={{ background: colorOf(f.color) }}>{f.name}</small>
        </span>
      ))}
    </div>
  );
}

/** Phones, during a game: 😀 in the slim bar opens the reactions without opening the chat over the board. */
export function ReactionButton({ room, state }: { room: RoomController; state: RoomState }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => !box.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, [open]);
  if (humansOnline(state).length < 2 || chatPaused(state, findGame(state.round?.gameId))) return null;
  return (
    <span class="react" ref={box}>
      <button type="button" class="focus-btn" aria-label="Tepki gönder" aria-expanded={open} onClick={() => setOpen(!open)}>
        😀
      </button>
      {open && (
        <span class="react-row" role="group" aria-label="Tepkiler">
          {QUICK.map((q) => (
            <button
              key={q}
              type="button"
              onClick={() => {
                room.sendChat(q);
                setOpen(false);
              }}
            >
              {q}
            </button>
          ))}
        </span>
      )}
    </span>
  );
}
