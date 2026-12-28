import type { ComponentChildren } from 'preact';
import { useEffect, useMemo, useState } from 'preact/hooks';
import { secondsLeft } from '../../core/ranking';
import type { Player, PlayerId } from '../../core/types';
import { colorOf } from '../../ui/colors';
import './kit.css';

/**
 * Shared bits for the table and party games: a clock that keeps countdowns
 * moving, player names and colours, the header with the timer, the score strip
 * and the "Devam" button everybody has to press.
 */

/** Re-renders a few times a second so countdowns move. */
export function useBeat(ms = 250) {
  const [, set] = useState(0);
  useEffect(() => {
    const t = setInterval(() => set((x) => x + 1), ms);
    return () => clearInterval(t);
  }, [ms]);
}

export interface People {
  /** "Sen" for this player, otherwise the player's name. */
  name(id: PlayerId): string;
  /** The player's name, also for this player. */
  real(id: PlayerId): string;
  color(id: PlayerId): string;
}

export function usePeople(players: Player[], me: PlayerId): People {
  return useMemo(() => {
    const byId = new Map(players.map((p) => [p.id, p]));
    const real = (id: PlayerId) => byId.get(id)?.name ?? '?';
    return { real, name: (id) => (id === me ? 'Sen' : real(id)), color: (id) => colorOf(byId.get(id)?.color) };
  }, [players, me]);
}

/** `--pc`, the player colour the styles use. */
export const pc = (color: string) => ({ '--pc': color }) as Record<string, string>;

/** A player as a small cube with the first letter of the name. */
export function Cube({ id, people, icon }: { id: PlayerId; people: People; icon?: ComponentChildren }) {
  return (
    <span class="prt-cube" style={pc(people.color(id))} aria-hidden="true">
      {icon ?? people.real(id).slice(0, 1).toLocaleUpperCase('tr')}
    </span>
  );
}

/** Title line of a phase with the countdown on the right. */
export function Head({ title, note, end, now, hurry = true }: { title: ComponentChildren; note?: ComponentChildren; end: number; now: number; hurry?: boolean }) {
  const left = secondsLeft(end, now);
  return (
    <div class="prt-head">
      <div>
        <b>{title}</b>
        {note && <small>{note}</small>}
      </div>
      {left !== null && (
        <span class={`prt-clock ${hurry && left <= 5 ? 'low' : ''}`} role="timer">
          {left}
        </span>
      )}
    </div>
  );
}

/** Everybody's score, best first. `mark` adds an icon next to a name. */
export function Scores({ ids, scores, gone = [], people, me, mark, unit }: { ids: PlayerId[]; scores: Record<PlayerId, number>; gone?: PlayerId[]; people: People; me: PlayerId; mark?: (id: PlayerId) => ComponentChildren; unit?: string }) {
  const order = ids.slice().sort((a, b) => (scores[b] ?? 0) - (scores[a] ?? 0));
  return (
    <ul class="prt-scores" aria-label="Puanlar">
      {order.map((p) => (
        <li key={p} class={`${p === me ? 'me' : ''} ${gone.includes(p) ? 'gone' : ''}`} style={pc(people.color(p))}>
          <span class="prt-dot" />
          <span class="prt-pname">{people.name(p)}</span>
          {mark?.(p)}
          <b>
            {scores[p] ?? 0}
            {unit}
          </b>
        </li>
      ))}
    </ul>
  );
}

/** "Devam": the game goes on when everybody pressed it (or time is up). */
export function Ready({ done, all, me, onReady, label = 'Devam ▶' }: { done: PlayerId[]; all: PlayerId[]; me: PlayerId; onReady: () => void; label?: string }) {
  if (!all.includes(me)) return null;
  const mine = done.includes(me);
  return (
    <button type="button" class="btn primary prt-ready" disabled={mine} onClick={onReady}>
      {mine ? `Diğerleri bekleniyor (${done.length}/${all.length})` : label}
    </button>
  );
}
