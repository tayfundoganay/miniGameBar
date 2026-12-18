import { describe, expect, it } from 'vitest';
import { createRng } from '../src/core/rng';
import { REVEAL_MS, act, drop, initTeams, publicView, restore, result, same, tick } from '../src/games/aynikafa/logic';

const T = 1_000_000;

describe('aynı kafa', () => {
  it('forgives typos, Turkish letters and suffixes', () => {
    expect(same('Simit', 'simitler')).toBe(true);
    expect(same('köpek', 'kopek')).toBe(true);
    expect(same('peynir', 'peyinr')).toBe(false);
    expect(same('peynir', 'peynit')).toBe(true);
    expect(same('çay', 'su')).toBe(false);
  });

  it('whole team alike = 3, two alike = 1; answers stay hidden', () => {
    let s = initTeams([['a', 'b', 'c'], ['d', 'e', 'f']], createRng(3), 1, T);
    s = act(s, 'a', { t: 'write', text: 'çay' }, T)!;
    expect(publicView(s).answers).toBeNull();
    s = act(s, 'b', { t: 'write', text: 'Çay ' }, T)!;
    s = act(s, 'c', { t: 'write', text: 'cay' }, T)!;
    s = act(s, 'd', { t: 'write', text: 'yumurta' }, T)!;
    s = act(s, 'e', { t: 'write', text: 'yumurtalar' }, T)!;
    s = act(s, 'f', { t: 'write', text: 'zeytin' }, T)!;
    expect(s.phase).toBe('reveal');
    expect(s.score).toEqual([3, 1]);
    s = tick(s, T + REVEAL_MS);
    expect(s.round).toBe(2);
  });

  it('Efsane: the same answer as the other team burns the points', () => {
    let s = initTeams([['a', 'b'], ['c', 'd']], createRng(3), 2, T);
    for (const p of ['a', 'b', 'c', 'd']) s = act(s, p, { t: 'write', text: 'çay' }, T)!;
    expect(s.score).toEqual([0, 0]);
    expect(s.history[0].teams[0].clash).toBe(true);
  });

  it('runs on timers to the end; a new host asks again', () => {
    let s = initTeams([['a', 'b'], ['c', 'd']], createRng(3), 0, T);
    s = act(s, 'a', { t: 'write', text: 'x' }, T)!;
    expect(restore(publicView(s)).written).toEqual([]);
    let t = T;
    while (s.phase !== 'over') s = tick(s, (t += 60_000));
    expect(result(s)!.ranking.length).toBe(1);
    const gone = drop(initTeams([['a', 'b'], ['c', 'd']], createRng(3), 0, T), 'a', T);
    expect(drop(gone, 'b', T).phase).toBe('over');
  });
});
