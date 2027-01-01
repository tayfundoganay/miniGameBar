import { isBot } from './bots';
import type { RoomState } from './roomState';
import type { Player, PlayerId } from './types';

export type StatusKind = 'lobby' | 'playing' | 'done' | 'watching' | 'out' | 'away' | 'left';

export interface PlayerStatus {
  kind: StatusKind;
  label: string;
}

/** What a player is doing right now, as shown in the room's player list. */
export function playerStatus(state: RoomState, id: PlayerId): PlayerStatus {
  const p = state.players.find((x) => x.id === id);
  const round = state.round;
  const seated = !!round && round.participants.includes(id);
  if (p && isBot(id) && !(seated && state.phase === 'playing')) return { kind: 'lobby', label: 'Bilgisayar' };
  if (!p || !p.connected) {
    if (p && !p.left && state.phase === 'playing' && seated && !round.dropped?.includes(id)) return { kind: 'away', label: 'Bağlantı koptu, bekleniyor' };
    return { kind: 'left', label: state.kicked?.includes(id) ? 'Çıkarıldı' : 'Ayrıldı' };
  }
  if (state.phase === 'playing' && round) {
    const sk = state.tournament?.survival;
    if (!seated && sk?.out.some((o) => o.id === id)) return { kind: 'out', label: 'Elendi' };
    if (!seated) return { kind: 'watching', label: 'İzliyor' };
    if (round.dropped?.includes(id)) return { kind: 'out', label: 'Oyun dışı' };
    if (round.race?.[id]?.done) return { kind: 'done', label: 'Bitirdi' };
    return { kind: 'playing', label: 'Oynuyor' };
  }
  if (state.phase === 'results') return { kind: 'lobby', label: seated ? 'Sonuçlarda' : 'İzledi' };
  if (state.phase === 'intro') return { kind: 'lobby', label: 'Açılışta' };
  if (state.phase === 'final') return { kind: 'lobby', label: 'Finalde' };
  return { kind: 'lobby', label: 'Lobide' };
}

export type PresenceEventKind = 'join' | 'back' | 'lost' | 'leave' | 'host';

export interface PresenceEvent {
  kind: PresenceEventKind;
  id: PlayerId;
  name: string;
  color: number;
}

/** Join / leave / host-change notices between two copies of the room. */
export function presenceEvents(
  prev: Pick<RoomState, 'players' | 'hostId'>,
  next: Pick<RoomState, 'players' | 'hostId'>,
): PresenceEvent[] {
  const before = new Map(prev.players.map((p) => [p.id, p]));
  const out: PresenceEvent[] = [];
  const ev = (kind: PresenceEventKind, p: Player) => out.push({ kind, id: p.id, name: p.name, color: p.color });
  for (const p of next.players) {
    const old = before.get(p.id);
    if (!old) {
      if (p.connected) ev('join', p);
    } else if (!old.connected && p.connected) ev('back', p);
    else if (old.connected && !p.connected) ev(p.left ? 'leave' : 'lost', p);
  }
  if (prev.hostId && next.hostId && prev.hostId !== next.hostId) {
    const host = next.players.find((p) => p.id === next.hostId);
    if (host) ev('host', host);
  }
  return out;
}

export function presenceText(e: PresenceEvent, selfId: PlayerId): string {
  const who = e.id === selfId ? 'Sen' : e.name;
  switch (e.kind) {
    case 'join':
      return `${e.name} odaya katıldı`;
    case 'back':
      return `${e.name} geri döndü`;
    case 'lost':
      return `${e.name} bağlantısı koptu`;
    case 'leave':
      return `${e.name} odadan ayrıldı`;
    case 'host':
      return e.id === selfId ? 'Artık oda sahibi sensin 👑' : `${who} artık oda sahibi 👑`;
  }
}
