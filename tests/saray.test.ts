import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRng, pick } from '../src/core/rng';
import * as sr from '../src/games/saray/logic';
import { idleRound } from './helpers/oda';

type Hands = Record<string, sr.Role[]>;
/** Three players a, b, c in that order with known people. */
function table(hands: Hands, gold = 5): sr.SarayState {
  const s = sr.init(['a', 'b', 'c'], createRng(1), 1, 1000);
  const rest = sr.ROLES.flatMap((r) => [r, r, r]);
  for (const r of Object.values(hands).flat()) rest.splice(rest.indexOf(r), 1);
  return { ...s, players: ['a', 'b', 'c'], turn: 'a', hands, deck: rest, gold: { a: gold, b: gold, c: gold } };
}
const H: Hands = { a: ['defterdar', 'elci'], b: ['valide', 'korsan'], c: ['suikastci', 'defterdar'] };
const act = (s: sr.SarayState, by: string, a: any) => sr.act(s, by, { ...a, s: s.step }, 1)!;
const total = (s: sr.SarayState) => s.deck!.length + Object.values(s.hands!).flat().length + Object.values(s.lost).flat().length;

describe('Saray Entrikası', () => {
  it('plain income and a tax nobody doubts', () => {
    let s = act(table(H), 'a', { t: 'move', k: 'harclik' });
    expect(s).toMatchObject({ turn: 'b', gold: { a: 6 } });
    s = act(s, 'b', { t: 'move', k: 'vergi' });
    s = act(act(s, 'a', { t: 'pass' }), 'c', { t: 'pass' });
    expect(s).toMatchObject({ turn: 'c', gold: { b: 8 }, phase: 'turn' });
  });

  it('does not wait the full time for a player who is asleep', () => {
    let s: sr.SarayState = { ...table(H), asleep: ['c'] };
    s = act(s, 'a', { t: 'move', k: 'vergi' });
    const full = s.phaseEnd;
    s = act(s, 'b', { t: 'pass' });
    expect(s.phase).toBe('react');
    expect(s.phaseEnd).toBeLessThan(full);
    s = act(s, 'c', { t: 'pass' });
    expect(s).toMatchObject({ turn: 'b', asleep: [] });
  });

  it('a caught liar loses a person and the move', () => {
    let s = act(table(H), 'a', { t: 'move', k: 'suikast', target: 'b' });
    expect(s.gold.a).toBe(2);
    s = act(s, 'c', { t: 'liar' });
    expect(s).toMatchObject({ phase: 'lose', loser: { p: 'a' }, gold: { a: 5 } });
    expect(sr.act(s, 'b', { t: 'lose', i: 0, s: s.step }, 1)).toBeNull();
    s = act(s, 'a', { t: 'lose', i: 1 });
    expect(s).toMatchObject({ turn: 'b', count: { a: 1, b: 2 }, lost: { a: ['elci'] } });
    expect(total(s)).toBe(15);
  });

  it('a wrong accuser loses a person, the claim goes on with a fresh card', () => {
    let s = act(table(H), 'a', { t: 'move', k: 'vergi' });
    s = act(s, 'b', { t: 'liar' });
    expect(s.loser!.p).toBe('b');
    s = act(s, 'b', { t: 'lose', i: 0 });
    expect(s).toMatchObject({ turn: 'b', gold: { a: 8 }, count: { b: 1 } });
    expect(total(s)).toBe(15);
  });

  it('the target can block an assassination, and the block can be doubted', () => {
    const hit = act(table({ ...H, a: ['suikastci', 'elci'] }), 'a', { t: 'move', k: 'suikast', target: 'b' });
    expect(sr.act(hit, 'c', { t: 'block', role: 'valide', s: hit.step }, 1)).toBeNull();
    const block = act(hit, 'b', { t: 'block', role: 'valide' });
    const ok = act(act(block, 'a', { t: 'pass' }), 'c', { t: 'pass' });
    expect(ok).toMatchObject({ turn: 'b', count: { b: 2 }, gold: { a: 2 } });
    const wrong = act(block, 'a', { t: 'liar' });
    expect(wrong.loser).toEqual({ p: 'a', then: 'next' });
  });

  it('a false block costs both people', () => {
    const hands: Hands = { a: ['suikastci', 'elci'], b: ['korsan', 'korsan'], c: ['defterdar', 'defterdar'] };
    let s = act(table(hands), 'a', { t: 'move', k: 'suikast', target: 'b' });
    s = act(act(s, 'b', { t: 'block', role: 'valide' }), 'a', { t: 'liar' });
    s = act(s, 'b', { t: 'lose', i: 0 });
    expect(s).toMatchObject({ count: { b: 0 }, out: ['b'], turn: 'c' });
  });

  it('after a wrong doubt the target may still block', () => {
    let s = act(table({ ...H, a: ['korsan', 'elci'] }), 'a', { t: 'move', k: 'yagma', target: 'b' });
    s = act(act(s, 'c', { t: 'liar' }), 'c', { t: 'lose', i: 0 });
    expect(s).toMatchObject({ phase: 'react', doubt: false });
    expect(sr.askable(s)).toEqual(['b']);
    expect(sr.act(s, 'b', { t: 'liar', s: s.step }, 1)).toBeNull();
    s = act(s, 'b', { t: 'pass' });
    expect(s.gold).toEqual({ a: 7, b: 3, c: 5 });
  });

  it('an exchange keeps as many people as before', () => {
    let s = act(table(H), 'a', { t: 'move', k: 'degisim' });
    s = act(act(s, 'b', { t: 'pass' }), 'c', { t: 'pass' });
    expect(sr.privateView(s, 'a')).toHaveLength(4);
    expect(sr.act(s, 'a', { t: 'keep', i: [0], s: s.step }, 1)).toBeNull();
    expect(sr.act(s, 'a', { t: 'keep', i: [0, 0], s: s.step }, 1)).toBeNull();
    const want = [s.hands!.a[2], s.hands!.a[0]];
    s = act(s, 'a', { t: 'keep', i: [2, 0] });
    expect(s.hands!.a).toEqual(want);
    expect(total(s)).toBe(15);
  });

  it('ten gold forces a coup', () => {
    const s = table(H, 10);
    expect(sr.act(s, 'a', { t: 'move', k: 'harclik', s: 0 }, 1)).toBeNull();
    expect(sr.act(s, 'a', { t: 'move', k: 'darbe', target: 'a', s: 0 }, 1)).toBeNull();
    expect(act(s, 'a', { t: 'move', k: 'darbe', target: 'c' })).toMatchObject({ phase: 'lose', gold: { a: 3 } });
  });

  it('late answers and secrets', () => {
    const s = act(table(H), 'a', { t: 'move', k: 'vergi' });
    expect(sr.act(s, 'b', { t: 'pass', s: 0 }, 1)).toBeNull();
    expect(sr.publicView(s)).toMatchObject({ hands: null, deck: null });
    const back = sr.restore(sr.publicView({ ...s, lost: { a: [], b: ['valide'], c: [] }, count: { a: 2, b: 1, c: 2 } }));
    expect(back.phase).toBe('turn');
    expect(back.hands!.b).toHaveLength(1);
    expect(total(back)).toBe(15);
  });

  it('random games always end with one winner and fifteen people', () => {
    for (let seed = 1; seed <= 150; seed++) {
      const rng = createRng(seed);
      const ids = 'abcdef'.slice(0, 3 + (seed % 4)).split('');
      let s = sr.init(ids, rng, seed % 3, 1000);
      let i = 0;
      for (; i < 3000 && s.phase !== 'over'; i++) {
        const all: [string, any][] = [];
        for (const p of sr.active(s)) {
          if (s.phase === 'turn') for (const k of Object.keys(sr.MOVES)) all.push([p, { t: 'move', k, target: pick(rng, ids) }]);
          all.push([p, { t: 'pass' }], [p, { t: 'liar' }], [p, { t: 'block', role: pick(rng, sr.ROLES) }], [p, { t: 'lose', i: 0 }], [p, { t: 'keep', i: Array.from({ length: s.count[p] }, (_, x) => x + 1) }]);
        }
        const [p, a] = pick(rng, all);
        s = rng() < 0.03 ? sr.tick(s, s.phaseEnd) : rng() < 0.0008 ? sr.drop(s, pick(rng, ids), 1) : (act(s, p, a) ?? s);
        expect(total(s)).toBe(15);
        expect(Math.min(...Object.values(s.gold))).toBeGreaterThanOrEqual(0);
        if (s.phase !== 'swap') for (const q of ids) expect(s.hands![q].length).toBe(s.count[q]);
      }
      expect(s.phase).toBe('over');
      expect(sr.result(s)!.ranking.flat().sort()).toEqual(ids);
    }
  });
});

describe('Saray Entrikası odada', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());
  it('survives the host leaving and keeps the hands secret', () => idleRound('saray', { secret: (g) => g.hands === null && g.deck === null, steps: 900 }), 60_000);
});
