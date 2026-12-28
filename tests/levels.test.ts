import { describe, expect, it } from 'vitest';
import { createRoomState, levelOf, selectLevel, startRound, syncPlayers } from '../src/core/roomState';
import { DEFAULT_LEVEL, levelFor, raceDuration, type RaceGame } from '../src/core/types';
import { GAMES, findGame } from '../src/games/registry';
import { question } from '../src/games/hizhesap/logic';
import { target } from '../src/games/hedef/logic';
import { timing } from '../src/games/hafizazinciri/logic';
import { card, inkOnlyCards, optionCount } from '../src/games/renktuzagi/logic';
import { init as kutuInit } from '../src/games/kutu/logic';
import { delays, trialPoints } from '../src/games/refleks/logic';
import { tickMs } from '../src/games/yilan/logic';

const peers = [
  { id: 'a', name: 'A', joinedAt: 1 },
  { id: 'b', name: 'B', joinedAt: 2 },
];

function room() {
  return syncPlayers(createRoomState('ABCD', peers[0], 'dortle'), peers, 0);
}

describe('difficulty tiers', () => {
  it('every game has a tier and three level descriptions when it has levels', () => {
    for (const g of GAMES) {
      expect(['kolay', 'orta', 'zor']).toContain(g.difficulty);
      if (g.levels) {
        expect([3, 4]).toContain(g.levels.length);
        for (const d of g.levels) expect(d.length).toBeGreaterThan(3);
      }
    }
  });
});

describe('room levels', () => {
  it('defaults to the middle level and clamps bad values', () => {
    const kutu = findGame('kutu')!;
    expect(levelOf(room(), kutu)).toBe(DEFAULT_LEVEL);
    expect(levelFor(kutu, 7)).toBe(DEFAULT_LEVEL);
    expect(levelFor(kutu, -1)).toBe(DEFAULT_LEVEL);
    expect(levelFor(kutu, 0)).toBe(0);
    expect(levelFor(findGame('dortle')!, 2)).toBe(DEFAULT_LEVEL);
  });

  it('remembers the level per game and starts the round at it', () => {
    const kutu = findGame('kutu')!;
    let s = selectLevel(room(), kutu, 2);
    expect(levelOf(s, kutu)).toBe(2);
    expect(levelOf(s, findGame('hizhesap')!)).toBe(DEFAULT_LEVEL);
    s = startRound(s, kutu, 5, 0);
    expect(s.round!.level).toBe(2);
    expect(s.round!.game).toMatchObject({ w: 5, h: 5 });
    // Cannot change while playing.
    expect(selectLevel(s, kutu, 0)).toBe(s);
  });

  it('ignores levels for games without them', () => {
    const s = room();
    expect(selectLevel(s, findGame('dortle')!, 2)).toBe(s);
  });

  it('race duration falls back to durationSec', () => {
    const g = findGame('hizhesap') as RaceGame;
    expect(raceDuration(g, 0)).toBe(g.durationSec);
  });
});

describe('game levels', () => {
  it('hız hesap: easy level has no division, hard level is never trivial', () => {
    for (let i = 0; i < 60; i++) {
      expect(question(9, i, 0).text).not.toContain('÷');
      expect(question(9, i, 1)).toEqual(question(9, i));
    }
    const avg = (lvl: number) => {
      let sum = 0;
      for (let i = 0; i < 40; i++) sum += Math.abs(question(3, i, lvl).answer);
      return sum / 40;
    };
    expect(avg(2)).toBeGreaterThan(avg(0));
  });

  it('hedef avı: targets are bigger at Çaylak and smaller at Efsane', () => {
    for (const i of [0, 10, 40]) {
      expect(target(1, i, 0).r).toBeGreaterThan(target(1, i, 1).r);
      expect(target(1, i, 2).r).toBeLessThanOrEqual(target(1, i, 1).r);
      expect(target(1, i, 1)).toEqual(target(1, i));
    }
  });

  it('hafıza zinciri: playback slower at Çaylak, faster at Efsane', () => {
    expect(timing(5, 0).onMs).toBeGreaterThan(timing(5, 1).onMs);
    expect(timing(5, 2).onMs).toBeLessThan(timing(5, 1).onMs);
    expect(timing(5, 1)).toEqual(timing(5));
  });

  it('renk tuzağı: options and rule switching follow the level', () => {
    for (const lvl of [0, 1, 2]) {
      for (let i = 0; i < 60; i++) {
        const c = card(4, i, lvl);
        expect(c.options).toHaveLength(optionCount(i, lvl));
        expect(new Set(c.options).size).toBe(c.options.length);
        expect(c.options).toContain(c.ink);
        expect(c.options).toContain(c.word);
        if (i < inkOnlyCards(lvl)) expect(c.rule).toBe('ink');
      }
    }
    expect(Math.max(...Array.from({ length: 80 }, (_, i) => optionCount(i, 0)))).toBe(5);
    for (let i = 0; i < 30; i++) expect(card(4, i, 1)).toEqual(card(4, i));
  });

  it('kutu kapmaca: board grows with the level', () => {
    expect(kutuInit(['a', 'b'], 0)).toMatchObject({ w: 3, h: 3 });
    expect(kutuInit(['a', 'b'], 1)).toMatchObject({ w: 4, h: 4 });
    expect(kutuInit(['a', 'b', 'c'], 2)).toMatchObject({ w: 6, h: 6 });
  });

  it('refleks: scoring window and waits follow the level', () => {
    expect(trialPoints(600, 0)).toBeGreaterThan(trialPoints(600, 1));
    expect(trialPoints(600, 2)).toBe(0);
    expect(trialPoints(300, 1)).toBe(trialPoints(300));
    expect(delays(5, 1)).toEqual(delays(5));
    // All six waits fit comfortably in the 40 s round even at Efsane.
    for (const lvl of [0, 1, 2]) expect(delays(5, lvl).reduce((a, b) => a + b, 0)).toBeLessThan(28_000);
  });

  it('yılan koşusu: slower at Çaylak, faster at Efsane', () => {
    for (const score of [0, 10, 30]) {
      expect(tickMs(score, 0)).toBeGreaterThan(tickMs(score, 1));
      expect(tickMs(score, 2)).toBeLessThan(tickMs(score, 1));
      expect(tickMs(score, 1)).toBe(tickMs(score));
    }
  });
});

describe('level on the results screen', () => {
  it('the host can change the level after a round and the next round uses it', () => {
    const kutu = findGame('kutu')!;
    const played = startRound(selectLevel(room(), kutu, 0), kutu, 1, 0);
    expect(played.round?.level).toBe(0);
    const ended = { ...played, phase: 'results' as const };
    const picked = selectLevel(ended, kutu, 2);
    expect(levelOf(picked, kutu)).toBe(2);
    expect(startRound({ ...picked, selectedGameId: 'kutu' }, kutu, 2, 0).round?.level).toBe(2);
  });
});
