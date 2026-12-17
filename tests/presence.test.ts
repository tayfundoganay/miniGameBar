import { describe, expect, it } from 'vitest';
import { playerStatus, presenceEvents, presenceText } from '../src/core/presence';
import type { RoomState } from '../src/core/roomState';
import type { Player } from '../src/core/types';

const pl = (id: string, connected = true): Player => ({ id, name: id.toUpperCase(), color: 0, joinedAt: 1, connected, roundsPlayed: 0 });

function room(patch: Partial<RoomState> = {}): RoomState {
  return {
    v: 1, code: 'ABCD', hostId: 'a', players: [pl('a'), pl('b'), pl('c')], scores: {},
    phase: 'lobby', selectedGameId: 'x', levels: {}, round: null, roundCounter: 0, ...patch,
  };
}

describe('playerStatus', () => {
  it('lobby and left', () => {
    const s = room({ players: [pl('a'), pl('b', false)] });
    expect(playerStatus(s, 'a').kind).toBe('lobby');
    expect(playerStatus(s, 'b').kind).toBe('left');
    expect(playerStatus(s, 'zz').kind).toBe('left');
  });
  it('playing, watching, done, out, away', () => {
    const s = room({
      phase: 'playing',
      players: [pl('a'), pl('b'), pl('c'), pl('d', false), pl('e')],
      round: {
        id: 1, gameId: 'x', seed: 1, level: 0, participants: ['a', 'b', 'd', 'e'], startedAt: 0,
        race: { a: { score: 3, done: true }, b: { score: 1, done: false } }, dropped: ['e'],
      },
    });
    expect(playerStatus(s, 'a').kind).toBe('done');
    expect(playerStatus(s, 'b').kind).toBe('playing');
    expect(playerStatus(s, 'c').kind).toBe('watching');
    expect(playerStatus(s, 'd').kind).toBe('away');
    expect(playerStatus(s, 'e').kind).toBe('out');
  });
});

describe('presenceEvents', () => {
  it('reports join, leave, return and host change', () => {
    const prev = { hostId: 'a', players: [pl('a'), pl('b'), pl('c', false)] };
    const next = { hostId: 'b', players: [pl('a', false), pl('b'), pl('c'), pl('d')] };
    const ev = presenceEvents(prev, next);
    expect(ev.map((e) => `${e.kind}:${e.id}`)).toEqual(['leave:a', 'back:c', 'join:d', 'host:b']);
    expect(presenceText(ev[3], 'b')).toContain('sensin');
    expect(presenceText(ev[2], 'a')).toBe('D odaya katıldı');
  });
  it('is quiet when nothing changed', () => {
    const s = room();
    expect(presenceEvents(s, { ...s, players: s.players.map((p) => ({ ...p, roundsPlayed: 2 })) })).toEqual([]);
  });
});
