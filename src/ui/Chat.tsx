import { useEffect, useRef, useState } from 'preact/hooks';
import { CHAT_MAX_LEN, chatPaused, type ChatMessage } from '../core/chat';
import type { RoomController } from '../core/room';
import type { RoomState } from '../core/roomState';
import { findGame } from '../games/registry';
import { colorOf } from './colors';

/** Quick reactions, one tap to send. */
const QUICK = ['👍', '😂', '🔥', 'GG', '😮', '👏'];

function time(at: number): string {
  if (!at) return '';
  return new Date(at).toLocaleTimeString('tr', { hour: '2-digit', minute: '2-digit' });
}

interface Props {
  room: RoomController;
  state: RoomState;
  chat: ChatMessage[];
  selfId: string;
}

/**
 * Room chat. On wide screens it sits under the player panel; on narrow screens
 * a 💬 button (with an unread count) opens it as a sheet over the game.
 */
export function ChatPanel({ room, state, chat, selfId }: Props) {
  const [text, setText] = useState('');
  const [note, setNote] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [seen, setSeen] = useState(chat.length ? chat[chat.length - 1].id : '');
  const box = useRef<HTMLOListElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const stick = useRef(true);

  const paused = chatPaused(state, findGame(state.round?.gameId));
  const playerOf = (id: string) => state.players.find((p) => p.id === id);

  // Keep scrolled to the newest line unless the reader scrolled up.
  useEffect(() => {
    const el = box.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [chat, open]);

  // Lines from others that arrived while the sheet was closed.
  const narrow = () => typeof matchMedia !== 'undefined' && matchMedia('(max-width: 820px)').matches;
  const lastSeenIdx = chat.findIndex((m) => m.id === seen);
  const unread = chat.slice(lastSeenIdx + 1).filter((m) => m.from !== selfId).length;
  const latest = chat.length ? chat[chat.length - 1].id : '';
  useEffect(() => {
    if (open || !narrow()) setSeen(latest);
  }, [latest, open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', onKey);
    queueMicrotask(() => input.current?.focus());
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const send = (value: string) => {
    const res = room.sendChat(value);
    if (res.ok) {
      setNote(null);
      stick.current = true;
      return true;
    }
    if (res.reason === 'slow') setNote(`Biraz yavaş 🙂 ${Math.ceil((res.waitMs ?? 1000) / 1000)} sn sonra tekrar dene.`);
    if (res.reason === 'paused') setNote('Bu oyunun kendi sohbeti var, oda sohbeti tur bitince açılır.');
    return false;
  };

  const submit = (e: Event) => {
    e.preventDefault();
    if (send(text)) setText('');
  };

  return (
    <>
      <button
        type="button"
        class={`chat-fab ${open ? 'hidden' : ''}`}
        onClick={() => setOpen(true)}
        aria-label={unread ? `Sohbet, ${unread} yeni mesaj` : 'Sohbet'}
      >
        💬{unread > 0 && <span class="chat-badge">{unread > 9 ? '9+' : unread}</span>}
      </button>
      {open && <div class="chat-scrim" onClick={() => setOpen(false)} />}
      <section class={`card chat ${open ? 'open' : ''}`} aria-label="Oda sohbeti">
        <h3 class="chat-head">
          <span>💬 Sohbet</span>
          <button type="button" class="btn small ghost chat-close" onClick={() => setOpen(false)} aria-label="Sohbeti kapat">
            ✕
          </button>
        </h3>
        <ol
          ref={box}
          class="chat-lines"
          aria-live="polite"
          onScroll={(e) => {
            const el = e.currentTarget;
            stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 24;
          }}
        >
          {chat.length === 0 && <li class="chat-empty">Henüz mesaj yok. İlk selamı sen ver 👋</li>}
          {chat.map((m, i) => {
            const p = playerOf(m.from);
            const same = i > 0 && chat[i - 1].from === m.from && m.at - chat[i - 1].at < 60_000;
            return (
              <li key={m.id} class={`${m.from === selfId ? 'me' : ''} ${same ? 'cont' : ''}`}>
                {!same && (
                  <span class="chat-meta">
                    <b style={{ color: p ? colorOf(p.color) : undefined }}>{m.from === selfId ? 'Sen' : p?.name ?? m.name}</b>
                    <time>{time(m.at)}</time>
                  </span>
                )}
                <span class="chat-text">{m.text}</span>
              </li>
            );
          })}
        </ol>
        {paused && <p class="hint chat-note">🔇 Bu oyunun kendi sohbeti var; oda sohbeti tur bitince açılır.</p>}
        {!paused && note && <p class="hint chat-note">{note}</p>}
        <div class="chat-quick">
          {QUICK.map((q) => (
            <button key={q} type="button" class="chip" disabled={paused} onClick={() => send(q)}>
              {q}
            </button>
          ))}
        </div>
        <form class="chat-form" onSubmit={submit}>
          <input
            ref={input}
            value={text}
            maxLength={CHAT_MAX_LEN}
            disabled={paused}
            placeholder={paused ? 'Tur bitince yazabilirsin' : 'Mesaj yaz…'}
            onInput={(e) => setText((e.target as HTMLInputElement).value)}
            aria-label="Sohbet mesajı"
            autocomplete="off"
            enterkeyhint="send"
          />
          <button class="btn small primary" type="submit" disabled={paused || !text.trim()}>
            Gönder
          </button>
        </form>
      </section>
    </>
  );
}
