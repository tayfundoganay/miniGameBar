import { describe, expect, it } from 'vitest';
import { createRng } from '../src/core/rng';
import {
  LEVELS,
  ROUNDS,
  act,
  drop,
  execute,
  init,
  privateView,
  publicView,
  restore,
  result,
  tick,
  validProgram,
  type Bot,
  type Cmd,
  type RobotState,
} from '../src/games/robot/logic';

const bot = (x: number, y: number, dir: Bot['dir'], score = 0): Bot => ({ x, y, dir, score, down: false });
/** 5x5 open board with an optional custom map. */
const board = (map = '.'.repeat(25), gems: RobotState['gems'] = []) => ({ size: 5, map, gems });

describe('Robot Programı', () => {
  it('starts every robot on its own clear start cell', () => {
    const s = init(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'], createRng(3), 1, 1000);
    expect(s.size).toBe(11);
    const spots = new Set(Object.values(s.bots).map((b) => `${b.x},${b.y}`));
    expect(spots.size).toBe(8);
    for (const b of Object.values(s.bots)) expect(s.map[b.y * s.size + b.x]).toBe('.');
    expect(s.gems.filter((g) => g.v === 1)).toHaveLength(11);
    expect(s.phaseEnd).toBe(1000 + LEVELS[1].planMs);
    expect(init(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'], createRng(3), 1, 1000)).toEqual(s);
  });

  it('checks programs: length, known commands and at most two lasers', () => {
    expect(validProgram(['f1', 'f2', 'tl'], 3)).toBe(true);
    expect(validProgram(['f1', 'f2'], 3)).toBe(false);
    expect(validProgram(['f1', 'jump', 'tl'], 3)).toBe(false);
    expect(validProgram(['lz', 'lz', 'lz'], 3)).toBe(false);
  });

  it('pushes a line of robots and drops the last one off the board', () => {
    const bots = { a: bot(1, 2, 1, 0), b: bot(2, 2, 0, 3), c: bot(3, 2, 2, 1) };
    // a walks right twice: b and c are shoved; c leaves the board on the second push.
    const run = execute(board(), bots, ['a', 'b', 'c'], { a: ['f2'], b: ['w'], c: ['w'] }, 1);
    expect(run.bots.a).toMatchObject({ x: 3, y: 2 });
    expect(run.bots.b).toMatchObject({ x: 4, y: 2 });
    expect(run.bots.c.down).toBe(true);
    expect(run.bots.c.score).toBe(0);
    expect(run.bots.a.score).toBe(2);
    expect(run.frames[0].events).toContainEqual({ k: 'fall', who: 'c', by: 'a', lost: 1 });
  });

  it('a rock stops the whole line', () => {
    const map = '.....' + '.....' + '...#.' + '.....' + '.....';
    const run = execute(board(map), { a: bot(1, 2, 1), b: bot(2, 2, 0) }, ['a', 'b'], { a: ['f1'], b: ['w'] }, 1);
    expect(run.bots.a).toMatchObject({ x: 1, y: 2 });
    expect(run.bots.b).toMatchObject({ x: 2, y: 2 });
  });

  it('falling into a pit on your own costs gems and gives nobody a bonus', () => {
    const map = '.....' + '.....' + '..o..' + '.....' + '.....';
    const run = execute(board(map), { a: bot(1, 2, 1, 5), b: bot(4, 4, 0) }, ['a', 'b'], { a: ['f1', 'f1'], b: ['w', 'w'] }, 2);
    expect(run.bots.a.down).toBe(true);
    expect(run.bots.a.score).toBe(3);
    expect(run.bots.b.score).toBe(0);
    // A fallen robot skips the rest of its program.
    expect(run.frames[1].bots.a).toMatchObject({ x: 2, y: 2, down: true });
  });

  it('collects gems, also when pushed onto them', () => {
    const gems = [{ x: 3, y: 2, v: 1 }, { x: 0, y: 0, v: 3 }];
    const run = execute(board(undefined, gems), { a: bot(1, 2, 1), b: bot(2, 2, 3) }, ['a', 'b'], { a: ['f1'], b: ['w'] }, 1);
    expect(run.bots.b.score).toBe(1);
    expect(run.gems).toEqual([{ x: 0, y: 0, v: 3 }]);
  });

  it('the laser steals one gem from the first robot in line, rocks block it', () => {
    let run = execute(board(), { a: bot(0, 0, 1), b: bot(2, 0, 0, 2), c: bot(4, 0, 0, 2) }, ['a', 'b', 'c'], { a: ['lz'], b: ['w'], c: ['w'] }, 1);
    expect(run.bots.a.score).toBe(1);
    expect(run.bots.b.score).toBe(1);
    expect(run.bots.c.score).toBe(2);
    expect(run.frames[0].shots[0]).toMatchObject({ x1: 0, y1: 0, x2: 2, y2: 0 });
    const map = '.#...' + '.'.repeat(20);
    run = execute(board(map), { a: bot(0, 0, 1), b: bot(2, 0, 0, 2) }, ['a', 'b'], { a: ['lz'], b: ['w'] }, 1);
    expect(run.bots.b.score).toBe(2);
  });

  it('keeps programs sealed, runs them when everyone is ready and plays all rounds', () => {
    let s = init(['a', 'b', 'c'], createRng(5), 0, 1000);
    const prog: Cmd[] = ['tl', 'w', 'tr'];
    s = act(s, 'a', { t: 'prog', cmds: prog }, 1100)!;
    expect(s.ready).toEqual(['a']);
    expect(publicView(s).programs).toBeNull();
    expect(JSON.stringify(publicView(s))).not.toContain('"tl"');
    expect(privateView(s, 'a')).toEqual({ cmds: prog });
    expect(privateView(s, 'b')).toBeNull();
    expect(act(s, 'a', { t: 'prog', cmds: ['f1'] as Cmd[] }, 1100)).toBeNull();
    expect(act(s, 'zz', { t: 'prog', cmds: prog }, 1100)).toBeNull();
    s = act(s, 'b', { t: 'prog', cmds: prog }, 1200)!;
    s = act(s, 'c', { t: 'prog', cmds: prog }, 1300)!;
    expect(s.phase).toBe('show');
    expect(s.replay!.frames).toHaveLength(3);
    expect(s.replay!.programs.a).toEqual(prog);
    expect(act(s, 'a', { t: 'prog', cmds: prog }, 1400)).toBeNull();
    // Nobody acts: the clocks carry the game to the end.
    let now = 1300;
    for (let i = 0; i < 100 && s.phase !== 'over'; i++) {
      now = s.phaseEnd;
      s = tick(s, now);
    }
    expect(s.phase).toBe('over');
    expect(s.round).toBe(ROUNDS);
    const r = result(s)!;
    expect(r.ranking.flat().sort()).toEqual(['a', 'b', 'c']);
  });

  it('the first robot to act rotates every round', () => {
    let s = init(['a', 'b', 'c'], createRng(5), 1, 1000);
    s = tick(s, s.phaseEnd);
    expect(s.replay!.order).toEqual(['a', 'b', 'c']);
    s = tick(s, s.phaseEnd);
    s = tick(s, s.phaseEnd);
    expect(s.replay!.order).toEqual(['b', 'c', 'a']);
  });

  it('a new host asks everyone to program again', () => {
    let s = init(['a', 'b', 'c'], createRng(5), 1, 1000);
    s = act(s, 'a', { t: 'prog', cmds: ['f1', 'f1', 'f1', 'f1', 'f1'] }, 1100)!;
    const r = restore(publicView(s));
    expect(r.programs).toEqual({});
    expect(r.ready).toEqual([]);
    expect(r.phaseEnd).toBe(0);
    expect(tick(r, 5000).phaseEnd).toBe(5000 + LEVELS[1].planMs);
  });

  it('plays on without a player who left, ends when one is left', () => {
    let s = init(['a', 'b', 'c'], createRng(5), 1, 1000);
    const five: Cmd[] = ['w', 'w', 'w', 'w', 'w'];
    s = act(s, 'a', { t: 'prog', cmds: five }, 1100)!;
    s = act(s, 'b', { t: 'prog', cmds: five }, 1100)!;
    s = drop(s, 'c', 1200);
    expect(s.phase).toBe('show');
    expect(s.replay!.order).toEqual(['a', 'b']);
    s = drop(s, 'b', 1300);
    expect(s.phase).toBe('over');
    expect(result(s)!.ranking).toEqual([['a'], ['c', 'b']]);
  });

  it('fallen robots come back at their start next round', () => {
    let s = init(['a', 'b', 'c'], createRng(5), 1, 1000);
    const a = s.bots.a;
    // Walk backwards off the board (start cells are one step from the edge).
    const back: Cmd[] = ['b1', 'b1', 'w', 'w', 'w'];
    const wait: Cmd[] = ['w', 'w', 'w', 'w', 'w'];
    s = act(s, 'a', { t: 'prog', cmds: back }, 1100)!;
    s = act(s, 'b', { t: 'prog', cmds: wait }, 1100)!;
    s = act(s, 'c', { t: 'prog', cmds: wait }, 1100)!;
    expect(s.bots.a.down).toBe(true);
    s = tick(s, s.phaseEnd);
    expect(s.phase).toBe('plan');
    expect(s.bots.a).toMatchObject({ x: a.x, y: a.y, dir: a.dir, down: false });
  });
});
