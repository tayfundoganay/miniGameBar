import { describe, expect, it } from 'vitest';
import {
  CLEAR_BONUS,
  LEVELS,
  board,
  chord,
  freshCells,
  initialProgress,
  isCleared,
  neighbors,
  open,
  scoreOf,
  toggleFlag,
  type MayinProgress,
} from '../src/games/mayin/logic';

describe('mayın avı', () => {
  it('boards are deterministic, have the right mine count and a safe start', () => {
    for (const lvl of [0, 1, 2]) {
      for (let i = 0; i < 10; i++) {
        const b = board(123, i, lvl);
        expect(b).toEqual(board(123, i, lvl));
        expect(b.mines.filter(Boolean)).toHaveLength(LEVELS[lvl].mines);
        expect(b.mines[b.start]).toBe(false);
        expect(b.counts[b.start]).toBe(0);
        for (const n of neighbors(b.w, b.h, b.start)) expect(b.mines[n]).toBe(false);
      }
    }
  });

  it('starts with an open region worth no points', () => {
    const p = initialProgress(4, 1);
    expect(p.cells.filter((c) => c === 1).length).toBeGreaterThanOrEqual(9);
    expect(scoreOf(4, 1, p)).toBe(0);
  });

  it('opening a safe cell scores, a mine costs a life', () => {
    const seed = 8;
    const b = board(seed, 0, 1);
    let p = initialProgress(seed, 1);
    const safe = p.cells.findIndex((c, i) => c === 0 && !b.mines[i]);
    let r = open(seed, 1, p, safe);
    expect(r.outcome).toBe('open');
    expect(scoreOf(seed, 1, r.progress)).toBeGreaterThan(0);
    p = r.progress;
    const mine = b.mines.findIndex(Boolean);
    r = open(seed, 1, p, mine);
    expect(r.outcome).toBe('boom');
    expect(r.progress.lives).toBe(2);
    expect(r.progress.cells[mine]).toBe(3);
    // Opening it again does nothing.
    expect(open(seed, 1, r.progress, mine).outcome).toBe('none');
  });

  it('three mines end the game', () => {
    const seed = 3;
    const b = board(seed, 0, 0);
    let p = initialProgress(seed, 0);
    const mines = b.mines.map((m, i) => (m ? i : -1)).filter((i) => i >= 0);
    const outcomes = mines.slice(0, 3).map((m) => {
      const r = open(seed, 0, p, m);
      p = r.progress;
      return r.outcome;
    });
    expect(outcomes).toEqual(['boom', 'boom', 'gameover']);
    expect(open(seed, 0, p, mines[3]).outcome).toBe('none');
  });

  it('flags block opening and chord opens neighbors when flags match', () => {
    const seed = 21;
    const b = board(seed, 0, 1);
    let p: MayinProgress = initialProgress(seed, 1);
    // An open number cell on the edge of the start region with hidden neighbors.
    const num = p.cells.findIndex((c, i) => c === 1 && b.counts[i] > 0 && neighbors(b.w, b.h, i).some((n) => p.cells[n] === 0));
    expect(num).toBeGreaterThanOrEqual(0);
    for (const n of neighbors(b.w, b.h, num)) if (b.mines[n]) p = toggleFlag(p, n);
    const flagged = p.cells.findIndex((c) => c === 2);
    expect(open(seed, 1, p, flagged).outcome).toBe('none');
    const r = chord(seed, 1, p, num);
    expect(['open', 'cleared']).toContain(r.outcome);
    for (const n of neighbors(b.w, b.h, num)) if (!b.mines[n]) expect(r.progress.cells[n]).toBe(1);
  });

  it('clearing a board banks cells plus bonus and deals the next board', () => {
    const seed = 99;
    const b = board(seed, 0, 0);
    let p = initialProgress(seed, 0);
    const free = p.cells.filter((c) => c === 1).length;
    let last;
    for (let i = 0; i < b.mines.length; i++) {
      if (b.mines[i] || p.cells[i] !== 0) continue;
      last = open(seed, 0, p, i);
      p = last.progress;
      if (last.outcome === 'cleared') break;
    }
    expect(last!.outcome).toBe('cleared');
    const safeTotal = b.mines.filter((m) => !m).length;
    expect(p).toMatchObject({ index: 1, cleared: 1, banked: safeTotal - free + CLEAR_BONUS, lives: 3 });
    expect(p.cells).toEqual(freshCells(board(seed, 1, 0)));
    expect(isCleared(board(seed, 1, 0), p.cells)).toBe(false);
    expect(scoreOf(seed, 0, p)).toBe(p.banked);
  });
});
