import { describe, expect, it } from 'vitest';
import { canStart, createRoomState, setTeam, shuffleTeams, startRound, syncPlayers } from '../src/core/roomState';
import { gamePoints } from '../src/core/scoring';
import { interleave, resolveTeams, teamProblem, teamResult } from '../src/core/teams';
import { findGame } from '../src/games/registry';

const peers = (ids: string[]) => ids.map((id, i) => ({ id, name: id.toUpperCase(), joinedAt: i + 1 }));
function room(ids: string[]) {
  return syncPlayers(createRoomState('ABCD', peers(ids)[0], 'halat'), peers(ids), 1);
}

describe('takımlar', () => {
  it('fills the smaller team and keeps teams within one player', () => {
    const [a, b] = resolveTeams(['p1', 'p2', 'p3', 'p4', 'p5'], { p1: 0, p2: 0, p3: 0, p4: 0 }, 1);
    expect(Math.abs(a.length - b.length)).toBeLessThanOrEqual(1);
    expect(a.length + b.length).toBe(5);
    expect(interleave([['a1', 'a2'], ['b1', 'b2', 'b3']])).toEqual(['a1', 'b1', 'a2', 'b2', 'b3']);
    expect(teamProblem([1, 1], { min: 2, max: 4 })).not.toBeNull();
    expect(teamProblem([2, 3], { min: 2, max: 4 })).toBeNull();
  });

  it('a team result gives the whole winning team first place', () => {
    const r = teamResult([['a', 'c'], ['b', 'd']], [5, 3]);
    expect(r.ranking).toEqual([['a', 'c'], ['b', 'd']]);
    const pts = gamePoints(r.ranking, 1, r.scores, [['a', 'c'], ['b', 'd']]);
    expect(pts.a).toBe(10);
    expect(pts.c).toBe(10);
    // 3 against 5: 1 + 6 × 3/5 = 4,6.
    expect(pts.b).toBe(5);
    expect(pts.d).toBe(5);
    expect(teamResult([['a'], ['b']], [2, 2]).ranking).toEqual([['a', 'b']]);
  });

  it('the host places players; the round seats teams alternately', () => {
    let s = room(['a', 'b', 'c', 'd']);
    const halat = findGame('halat')!;
    expect(canStart(s, halat).ok).toBe(true);
    s = setTeam(s, 'a', 0);
    s = setTeam(s, 'b', 0);
    s = setTeam(s, 'c', 1);
    s = setTeam(s, 'd', 1);
    s = startRound(s, halat, 7, 1000);
    const teams = s.round!.teams!.map((t) => t.slice().sort());
    expect(teams).toEqual([['a', 'b'], ['c', 'd']]);
    expect((s.round!.game as any).teams).toEqual(s.round!.teams);
    const seats = s.round!.participants;
    // Seats alternate between the teams.
    expect(['a', 'b']).toContain(seats[0]);
    expect(['c', 'd']).toContain(seats[1]);
    expect(['a', 'b']).toContain(seats[2]);
  });

  it('needs enough players per team and refuses lopsided teams', () => {
    expect(canStart(room(['a', 'b', 'c']), findGame('halat')!).ok).toBe(false);
    let s = room(['a', 'b', 'c', 'd', 'e', 'f']);
    const esli = findGame('eslibatak')!;
    expect(canStart(s, esli).ok).toBe(false);
    s = room(['a', 'b', 'c', 'd']);
    expect(canStart(s, esli).ok).toBe(true);
    s = shuffleTeams(s, 3);
    expect(Object.values(s.teams!).filter((t) => t === 0).length).toBe(2);
  });
});
