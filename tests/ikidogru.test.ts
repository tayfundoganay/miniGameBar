import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRng } from '../src/core/rng';
import * as ik from '../src/games/ikidogru/logic';
import { idleRound } from './helpers/oda';

const start = (level = 1) => ik.init(['a', 'b', 'c'], createRng(1), level, 1000);
const write = (s: ik.IkiState, p: string) => ik.act(s, p, { t: 'write', truths: [`${p} doğru bir`, `${p} doğru iki`], lie: `${p} yalan` }, 1)!;
const all = (s: ik.IkiState) => s.players.reduce(write, s);

describe('İki Doğru Bir Yalan', () => {
  it('needs three different sentences', () => {
    const s = start();
    expect(ik.act(s, 'a', { t: 'write', truths: ['x', 'y'], lie: ' ' }, 1)).toBeNull();
    expect(ik.act(s, 'a', { t: 'write', truths: ['Aynı', 'aynı '], lie: 'z' }, 1)).toBeNull();
    const e = write(s, 'a').entries!.a;
    expect(e.texts[e.lie]).toBe('a yalan');
    expect(e.texts.slice().sort()).toEqual(['a doğru bir', 'a doğru iki', 'a yalan']);
  });

  it('counts finds, bets and fooled friends', () => {
    const e: ik.Entry = { texts: ['1', '2', '3'], lie: 2 };
    expect(ik.count(e, { b: { v: 2, sure: true }, c: { v: 0, sure: true }, d: { v: 1, sure: false } }, 'a')).toEqual({ a: 2, b: 3, c: -1, d: 0 });
    expect(ik.count(e, { b: { v: 0, sure: false }, c: { v: 0, sure: false } }, 'a').a).toBe(4);
  });

  it('puts everybody on stage once', () => {
    let s = all(start());
    const seen: string[] = [];
    for (let i = 0; i < 3; i++) {
      expect(s.phase).toBe('vote');
      const p = s.todo[0];
      seen.push(p);
      expect(ik.act(s, p, { t: 'vote', v: 0, sure: false, n: s.turn }, 1)).toBeNull();
      for (const v of ik.voters(s)) s = ik.act(s, v, { t: 'vote', v: s.entries![p].lie, sure: false, n: s.turn }, 1)!;
      expect(s.last).toMatchObject({ p });
      s = ik.tick(s, s.phaseEnd);
    }
    expect(seen.sort()).toEqual(['a', 'b', 'c']);
    expect(s.phase).toBe('over');
    expect(s.scores).toEqual({ a: 4, b: 4, c: 4 });
  });

  it('keeps the lie and the votes secret', () => {
    const s = all(start());
    const pub = ik.publicView(s);
    expect(pub).toMatchObject({ entries: null, votes: null });
    expect(pub.texts).toHaveLength(3);
    const p = ik.voters(s)[0];
    expect(JSON.stringify(ik.privateView(s, p))).not.toContain(`${s.todo[0]} yalan`);
  });

  it('skips silent players and writers who left, and a new host asks again', () => {
    let s = write(start(), 'a');
    s = ik.tick(s, s.phaseEnd);
    expect(s).toMatchObject({ phase: 'vote', todo: ['a'] });
    expect(ik.drop(s, 'a', 5).phase).toBe('over');
    const mid = all(start());
    const p = mid.todo[0];
    const after = ik.drop(mid, p, 5);
    expect(after).toMatchObject({ phase: 'vote' });
    expect(after.todo).toHaveLength(2);
    const back = ik.restore(ik.publicView(ik.tick(mid, mid.phaseEnd)));
    expect(ik.tick(back, back.phaseEnd)).toMatchObject({ phase: 'write', written: [] });
  });
});

describe('İki Doğru Bir Yalan odada', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());
  it('survives the host leaving', () => idleRound('ikidogru', { level: 2, secret: (g) => g.entries === null && g.votes === null }), 60_000);
});
