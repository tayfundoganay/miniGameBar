import { describe, expect, it } from 'vitest';
import { applyClientAction, createRoomState, startRound, startSurvival, startTournament, nextTournamentGame, syncPlayers, selectGame, type RoomState } from '../src/core/roomState';
import { finalText, roundText } from '../src/core/shareText';
import { findGame } from '../src/games/registry';

const peers = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `Oyuncu ${i + 1}`, joinedAt: i }));
const room = (n: number) => syncPlayers(createRoomState('ABCD', peers(1)[0], 'hizhesap'), peers(n), 0);
const hiz = findGame('hizhesap')!;

function race(s: RoomState, scores: number[]): RoomState {
  const game = findGame(s.round!.gameId)!;
  scores.forEach((score, i) => (s = applyClientAction(s, game, `p${i}`, { t: 'score', roundId: s.round!.id, score, done: true }) ?? s));
  expect(s.phase).toBe('results');
  return s;
}

describe('share text', () => {
  it('lists a race with places and scores; tied players share a place', () => {
    const s = race(startRound(selectGame(room(4), 'hizhesap'), hiz, 3, 0), [10, 30, 10, 5]);
    // Who of the tied two comes first depends on the shuffled seats.
    const text = roundText(s, s.round!, hiz).split('\n');
    expect([...text.slice(0, 2), ...text.slice(2, 4).sort(), text[4]]).toEqual(['🧮 Hız Hesap (★★ Usta)', '🥇 Oyuncu 2: 30 doğru', '🥈 Oyuncu 1: 10 doğru', '🥈 Oyuncu 3: 10 doğru', '4. Oyuncu 4: 5 doğru']);
  });

  it('keeps big rooms short and solo games plain', () => {
    const big = race(startRound(room(12), hiz, 3, 0), Array.from({ length: 12 }, (_, i) => i + 1));
    expect(roundText(big, big.round!, hiz).split('\n').at(-1)).toBe('… ve 4 kişi daha');
    const solo = race(startRound(room(1), hiz, 3, 0), [7]);
    expect(roundText(solo, solo.round!, hiz)).toBe('🧮 Hız Hesap (★★ Usta)\nSkorum: 7 doğru');
  });

  it('sums up a tournament and Son Kalan', () => {
    const t = race(nextTournamentGame(startTournament(room(2), ['hizhesap', 'refleks'], findGame, 1, 0), findGame, 1, 0), [4, 9]);
    const [head, first] = finalText(t, t.tournament!).split('\n');
    expect(head).toBe('🏆 Turnuva (1 oyun)');
    expect(first).toMatch(/^🥇 Oyuncu 2: \d+ puan$/);
    const k = race(nextTournamentGame(startSurvival(room(3), ['hizhesap'], findGame, 7, 0), findGame, 2, 0), [1, 5, 9]);
    expect(finalText(k, k.tournament!).split('\n')).toEqual(['🪓 Son Kalan (1 yarış)', '🥇 Oyuncu 2', '🥇 Oyuncu 3', '🥉 Oyuncu 1']);
  });
});
