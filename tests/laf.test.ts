import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRng } from '../src/core/rng';
import * as lc from '../src/games/laf/logic';
import { PROMPTS } from '../src/games/laf/prompts';
import { idleRound } from './helpers/oda';

const ids = ['a', 'b', 'c', 'd'];
const start = (level = 0, p = ids) => lc.init(p, createRng(1), level, 1000);
const writeAll = (s: lc.LafState, skip: string[] = []) => {
  for (const p of ids)
    if (!skip.includes(p)) s.duels!.forEach((d, i) => d.by.includes(p) && (s = lc.act(s, p, { t: 'write', r: s.round, i, text: `${p}${i}` }, 1)!));
  return s;
};

describe('Laf Cambazı', () => {
  it('has enough different prompts', () => {
    expect(new Set(PROMPTS).size).toBe(PROMPTS.length);
    expect(PROMPTS.length).toBeGreaterThan(70);
  });

  it('gives everybody two prompts and every prompt two different players', () => {
    for (let n = 3; n <= 8; n++) {
      const p = 'abcdefgh'.slice(0, n).split('');
      const s = start(0, p);
      for (const d of s.duels!) expect(d.by[0]).not.toBe(d.by[1]);
      for (const x of p) expect(lc.privateView(s, x)!.mine).toHaveLength(2);
    }
  });

  it('waits less for a player who missed the last vote', () => {
    let s = writeAll({ ...start(), asleep: ['d'] }, ['d']);
    expect(s).toMatchObject({ phase: 'write', phaseEnd: 1 + 20_000 });
    s = lc.tick(s, s.phaseEnd);
    expect(s.asleep).toEqual(['d']);
    // Not pressing "Devam" is no sign of sleep.
    const calm = { ...s, phase: 'reveal' as const, phaseEnd: 50_000, asleep: [] };
    expect(lc.tick(calm, 50_000).asleep).toEqual([]);
  });

  it('shares the pot by votes, with a bonus for all of them', () => {
    expect(lc.share([0, 0, 0, 1], ['x', 'y'])).toEqual([75, 25]);
    expect(lc.share([1, 1], ['x', 'y'])).toEqual([0, 150]);
    expect(lc.share([1], ['x', 'y'])).toEqual([0, 100]);
    expect(lc.share([], ['x', 'y'])).toEqual([50, 50]);
    expect(lc.share([], ['x', ''])).toEqual([100, 0]);
  });

  it('plays a round: authors cannot vote, names stay hidden until the reveal', () => {
    let s = writeAll(start());
    expect(s).toMatchObject({ phase: 'vote', at: 0, need: 2 });
    expect(lc.publicView(s)).toMatchObject({ duels: null, votes: null, stage: { by: null, votes: null } });
    const by = s.duels![0].by;
    const others = ids.filter((p) => !by.includes(p));
    expect(lc.act(s, by[0], { t: 'vote', r: 1, i: 0, v: 0 }, 1)).toBeNull();
    for (const p of others) s = lc.act(s, p, { t: 'vote', r: 1, i: 0, v: 1 }, 1)!;
    expect(s.phase).toBe('reveal');
    expect(s.scores[by[1]]).toBe(150);
    expect(s.hits[0]).toMatchObject({ by: by[1], votes: 2, of: 2 });
  });

  it('skips empty duels and pays a lone answer without a vote', () => {
    const quiet = lc.tick(start(), 999_999);
    expect(quiet.phase).toBe('over');
    let s = start();
    const i = 0;
    const p = s.duels![i].by[0];
    s = lc.act(s, p, { t: 'write', r: 1, i, text: 'tek' }, 1)!;
    s = lc.tick(s, s.phaseEnd);
    expect(s).toMatchObject({ phase: 'reveal', at: 0 });
    expect(s.scores[p]).toBe(100);
  });

  it('writes the round again with a new host', () => {
    const s = writeAll(start(1));
    const r = lc.restore(lc.publicView(s));
    expect(r).toMatchObject({ phase: 'write', round: 1, done: [] });
    expect(r.duels).toHaveLength(4);
  });

  it('goes on when the players it waits for leave', () => {
    const s = writeAll(start(), ['d']);
    expect(s.phase).toBe('write');
    expect(lc.drop(s, 'd', 5).phase).not.toBe('write');
  });
});

describe('Laf Cambazı odada', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());
  it('survives the host leaving and keeps the answers secret', () => idleRound('laf', { level: 2, secret: (g) => g.duels === null && g.votes === null }), 60_000);
});
