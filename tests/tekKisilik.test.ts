import { describe, expect, it } from 'vitest';
import { applyClientAction, createRoomState, startRound, syncPlayers } from '../src/core/roomState';
import { soloPoints } from '../src/core/scoring';
import { findGame } from '../src/games/registry';

describe('tek başına yarış', () => {
  it('a solo run is scored against the own record and pays nothing without a score', () => {
    expect(soloPoints(0, undefined)).toBe(0);
    expect(soloPoints(0, 40)).toBe(0);
    expect(soloPoints(25, undefined)).toBe(7);
    expect(soloPoints(40, 40)).toBe(10);
    expect(soloPoints(20, 40)).toBe(4);
    expect(soloPoints(50, 40, 1.4)).toBe(14);
  });

  it('a room with one player scores the run against the record sent with it', () => {
    const game = findGame('hedef')!;
    const run = (score: number, best?: number) => {
      let s = syncPlayers(createRoomState('X', { id: 'a', name: 'A', joinedAt: 1 }, 'hedef'), [{ id: 'a', name: 'A', joinedAt: 1 }], 1);
      s = startRound(s, game, 1, 1);
      return applyClientAction(s, game, 'a', { t: 'score', roundId: s.round!.id, score, done: true, best }, 2)!.round!.points;
    };
    expect(run(20, 40)).toEqual({ a: 4 });
    expect(run(41, 40)).toEqual({ a: 10 });
    expect(run(20)).toEqual({ a: 7 });
  });
});
