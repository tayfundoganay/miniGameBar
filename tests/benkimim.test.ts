import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRng } from '../src/core/rng';
import * as bn from '../src/games/benkimim/logic';
import { POOLS } from '../src/games/benkimim/names';
import { idleRound } from './helpers/oda';

const start = () => {
  const s = bn.init(['a', 'b', 'c'], createRng(1), 1, 1000);
  return { ...s, players: ['a', 'b', 'c'], turn: 'a', turns: { a: 1, b: 0, c: 0 }, names: { a: ['Keloğlan'], b: ['Shrek', 'şrek'], c: ['Süpermen', 'superman'] } } as bn.KimimState;
};
const act = (s: bn.KimimState, p: string, a: any) => bn.act(s, p, { ...a, s: s.step }, 1)!;

describe('Ben Kimim?', () => {
  it('names are unique and big enough for a full table', () => {
    for (const pool of POOLS) {
      expect(pool.length).toBeGreaterThan(40);
      expect(new Set(pool.map((n) => n[0])).size).toBe(pool.length);
    }
  });

  it('waits only a moment for an answer from a sleeper', () => {
    let s = act({ ...start(), asleep: ['c'] }, 'a', { t: 'ask', text: 'Canlı mıyım?' });
    const full = s.phaseEnd;
    s = act(s, 'b', { t: 'answer', a: 'evet' });
    expect(s.phase).toBe('answer');
    expect(s.phaseEnd).toBeLessThan(full);
    expect(bn.tick(s, s.phaseEnd)).toMatchObject({ phase: 'said', asleep: ['c'] });
  });

  it('accepts other spellings and small typos only', () => {
    expect(bn.isRight('KELOGLAN', ['Keloğlan'])).toBe(true);
    expect(bn.isRight('keloglann', ['Keloğlan'])).toBe(true);
    expect(bn.isRight('şrek', ['Shrek', 'şrek'])).toBe(true);
    expect(bn.isRight('tom', ['Tom (Tom ve Jerry)', 'tom'])).toBe(true);
    expect(bn.isRight('kel', ['Keloğlan'])).toBe(false);
    expect(bn.isRight('ya', ['Ay'])).toBe(false);
    expect(bn.isRight('', ['Ay'])).toBe(false);
  });

  it('a yes keeps the turn up to three questions, a no passes it', () => {
    let s = start();
    for (let i = 0; i < 3; i++) {
      s = act(s, 'a', { t: 'ask', text: 'Erkek miyim?' });
      expect(bn.act(s, 'a', { t: 'answer', a: 'evet', s: s.step }, 1)).toBeNull();
      s = act(act(s, 'b', { t: 'answer', a: 'evet' }), 'c', { t: 'answer', a: 'evet' });
      expect(s.phase).toBe('said');
      s = bn.tick(s, s.phaseEnd);
    }
    expect(s.turn).toBe('b');
    expect(s.asked.a).toHaveLength(3);
    s = act(s, 'b', { t: 'ask', text: '' });
    s = act(act(s, 'a', { t: 'answer', a: 'hayir' }), 'c', { t: 'answer', a: 'hayir' });
    expect(bn.tick(s, s.phaseEnd).turn).toBe('c');
  });

  it('majority', () => {
    expect(bn.verdict([])).toBeNull();
    expect(bn.verdict(['evet', 'hayir'])).toBe('kismen');
    expect(bn.verdict(['evet', 'evet', 'hayir'])).toBe('evet');
    expect(bn.verdict(['hayir', 'kismen'])).toBe('hayir');
  });

  it('finding yourself early pays more and the game ends when all are done', () => {
    let s = act(start(), 'a', { t: 'guess', text: 'keloglan' });
    expect(s.scores.a).toBe(100);
    s = bn.tick(s, s.phaseEnd);
    s = act(s, 'b', { t: 'guess', text: 'Garfield' });
    expect(s.said!.kind).toBe('wrong');
    s = bn.tick(s, s.phaseEnd);
    s = bn.tick(act(s, 'c', { t: 'giveup' }), 1e9);
    expect(s).toMatchObject({ turn: 'b', turns: { b: 2 } });
    s = act(s, 'b', { t: 'guess', text: 'shrek' });
    expect(s.scores.b).toBe(90);
    s = bn.tick(s, 2e9);
    expect(s.phase).toBe('over');
    expect(bn.result(s)!.ranking).toEqual([['a'], ['b'], ['c']]);
  });

  it('never tells you your own name', () => {
    const s = start();
    expect(bn.publicView(s).names).toBeNull();
    expect(bn.privateView(s, 'a')).toEqual({ b: 'Shrek', c: 'Süpermen' });
    const r = bn.restore(bn.publicView(act(s, 'a', { t: 'guess', text: 'keloglan' })));
    expect(r.solved).toEqual({ a: 'Keloğlan' });
    expect(Object.values(r.names!).map((n) => n[0])).not.toContain('Keloğlan');
  });
});

describe('Ben Kimim? odada', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());
  it('survives the host leaving and keeps the names secret', () => idleRound('benkimim', { secret: (g) => g.phase === 'over' || (g.names === null && !Object.keys(g.solved).length), steps: 600 }), 60_000);
});
