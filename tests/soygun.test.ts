import { describe, expect, it } from 'vitest';
import { createRng } from '../src/core/rng';
import {
  LOCK_MS,
  MAX_GUESSES,
  POT_PER_OPEN,
  act,
  drop,
  init,
  privateView,
  publicView,
  restore,
  result,
  settle,
  tick,
  totalOf,
  type SoygunAction,
  type SoygunState,
} from '../src/games/soygun/logic';

const P = ['a', 'b', 'c', 'd'];
const must = (s: SoygunState | null) => {
  if (!s) throw new Error('illegal');
  return s;
};
function all(s: SoygunState, f: (id: string) => SoygunAction | null, t = 1): SoygunState {
  for (const id of P.filter((p) => !s.gone.includes(p))) {
    const a = f(id);
    if (a && s.phase !== 'over') s = must(act(s, id, a, t));
  }
  return s;
}
function toVaults(): SoygunState {
  let s = init(P, createRng(1), 1, 1);
  s = all(s, () => ({ t: 'ready' }));
  expect(s.phase).toBe('lock');
  // a and b crack their lock with the real code, c and d give up by timing out.
  s = must(act(s, 'a', { t: 'guess', code: s.codes.a }, 2));
  s = must(act(s, 'b', { t: 'guess', code: s.codes.b }, 2));
  s = tick(s, 2 + LOCK_MS[1]);
  expect(s.stage).toBe('kasa');
  return all(s, () => ({ t: 'ready' }));
}

describe('Gece Soygunu', () => {
  it('keeps every lock and its feedback private', () => {
    let s = init(P, createRng(1), 1, 1);
    s = all(s, () => ({ t: 'ready' }));
    const wrong = s.codes.a.split('').reverse().join('');
    s = must(act(s, 'a', { t: 'guess', code: wrong }, 2));
    expect(act(s, 'a', { t: 'guess', code: wrong }, 2)).toBeNull(); // repeat
    expect(act(s, 'a', { t: 'guess', code: '112' }, 2)).toBeNull(); // invalid
    const pub = publicView(s);
    expect(pub.codes).toEqual({});
    expect(pub.attempts).toEqual({});
    expect(JSON.stringify(pub)).not.toContain(s.codes.a);
    const mine = privateView(s, 'a') as { attempts: unknown[]; code: string | null };
    expect(mine.attempts).toHaveLength(1);
    expect(mine.code).toBeNull();
    expect((privateView(s, 'b') as { attempts: unknown[] }).attempts).toHaveLength(0);
  });

  it('hands out tools by cracking order', () => {
    const s = toVaults();
    expect(s.thieves.a).toMatchObject({ cracked: 1, tools: 3 });
    expect(s.thieves.b).toMatchObject({ cracked: 2, tools: 2 });
    expect(s.thieves.c).toMatchObject({ cracked: 0, tools: 0 });
  });

  it('moves on once every lock is cracked or out of tries', () => {
    let s = init(['a', 'b', 'c'], createRng(1), 0, 1);
    s = must(act(s, 'a', { t: 'ready' }, 1));
    s = must(act(s, 'b', { t: 'ready' }, 1));
    s = must(act(s, 'c', { t: 'ready' }, 1));
    for (const p of ['a', 'b']) s = must(act(s, p, { t: 'guess', code: s.codes[p] }, 2));
    const digits = '0123456789'.split('').filter((d) => !s.codes.c.includes(d) || true);
    let n = 0;
    for (let i = 0; i < 10 && s.stage === 'sifre'; i++) {
      for (let j = 0; j < 10 && s.stage === 'sifre'; j++) {
        for (let k = 0; k < 10 && s.stage === 'sifre' && s.thieves.c.guesses < MAX_GUESSES; k++) {
          const g = digits[i] + digits[j] + digits[k];
          if (new Set(g).size < 3 || g === s.codes.c) continue;
          s = must(act(s, 'c', { t: 'guess', code: g }, 3));
          n++;
        }
        if (s.thieves.c.guesses >= MAX_GUESSES) break;
      }
      if (s.thieves.c.guesses >= MAX_GUESSES) break;
    }
    expect(n).toBe(MAX_GUESSES);
    expect(s.stage).toBe('kasa');
  });

  it('fills bags, uses tools silently and feeds the pot', () => {
    let s = toVaults();
    expect(s.phase).toBe('vault');
    const v = s.vault;
    s = all(s, (id) => ({ t: 'vault', open: id !== 'd' }));
    expect(s.phase).toBe('reveal');
    expect(s.thieves.a.bag).toBe(v);
    expect(s.thieves.a.tools).toBe(2);
    expect(s.thieves.d.status).toBe('out');
    expect(s.pot).toBe(3 * POT_PER_OPEN);
    expect(s.last!.silent.sort()).toEqual(['a', 'b']);
    expect(s.last!.noise).toBeGreaterThanOrEqual(1);
    expect(s.last!.noise).toBeLessThanOrEqual(3);
    expect(publicView(s).moves).toBeNull();
    // d is out and cannot come back.
    s = all(s, () => ({ t: 'ready' }));
    expect(act(s, 'd', { t: 'vault', open: true }, 1)).toBeNull();
  });

  it('halves the bags of everyone inside when the alarm goes off', () => {
    let s = toVaults();
    s = { ...s, alarm: s.alarmLimit - 1, thieves: { ...s.thieves, c: { ...s.thieves.c, bag: 9 }, d: { ...s.thieves.d, bag: 8 } } };
    s = all(s, (id) => (id === 'd' ? { t: 'vault', open: false } : { t: 'vault', open: true }));
    expect(s.last!.triggered).toBe(true);
    expect(s.thieves.c.status).toBe('caught');
    expect(s.thieves.c.bag).toBe(Math.floor((9 + s.last!.value) / 2));
    expect(s.thieves.d.bag).toBe(8);
    s = all(s, () => ({ t: 'ready' }));
    expect(s.stage).toBe('kacis');
  });

  it('settles the getaway: sharing, a few runners, or the police', () => {
    const base = { ...toVaults(), pot: 12 };
    const run = (choices: Record<string, 'sadik' | 'kacak'>) => settle({ ...base, escapeChoices: choices });
    let s = run({ a: 'sadik', b: 'sadik', c: 'sadik', d: 'sadik' });
    expect(s.outcome).toBe('paylasim');
    expect(s.thieves.a.potShare).toBe(3);
    s = run({ a: 'kacak', b: 'sadik', c: 'sadik', d: 'kacak' });
    expect(s.outcome).toBe('kacaklar');
    expect(s.thieves.a.potShare).toBe(6);
    expect(s.thieves.b.potShare).toBe(0);
    const rich = { ...base, pot: 12, thieves: { ...base.thieves, a: { ...base.thieves.a, bag: 9 } } };
    s = settle({ ...rich, escapeChoices: { a: 'kacak', b: 'kacak', c: 'kacak', d: 'sadik' } });
    expect(s.outcome).toBe('polis');
    expect(s.thieves.d.potShare).toBe(12);
    expect(s.thieves.a.bag).toBe(6);
    expect(result(s)!.ranking[0]).toEqual(['d']);
    expect(totalOf(s.thieves.d)).toBe(12 + s.thieves.d.bag);
  });

  it('plays from vault room to the end and keeps choices secret', () => {
    let s = toVaults();
    let t = 10;
    while (s.stage === 'kasa') {
      s = s.phase === 'vault' ? all(s, (id) => (s.thieves[id].status === 'in' ? { t: 'vault', open: s.vaultRound < 3 } : null), t) : all(s, () => ({ t: 'ready' }), t);
      t++;
    }
    s = all(s, () => ({ t: 'ready' }), t);
    expect(s.phase).toBe('escape');
    s = must(act(s, 'a', { t: 'escape', choice: 'kacak' }, t));
    expect(publicView(s).escapeChoices).toBeNull();
    s = all(s, (id) => (id === 'a' ? null : { t: 'escape', choice: 'sadik' }), t);
    expect(s.phase).toBe('over');
    expect(s.outcome).toBe('kacaklar');
    expect(publicView(s).escapeChoices).not.toBeNull();
  });

  it('survives a host change and players leaving', () => {
    let s = init(P, createRng(1), 1, 1);
    s = all(s, () => ({ t: 'ready' }));
    s = must(act(s, 'a', { t: 'guess', code: s.codes.a }, 2));
    const r = restore(publicView(s));
    expect(Object.keys(r.codes).sort()).toEqual(P);
    expect(r.thieves.a.cracked).toBe(1);
    let v = toVaults();
    v = must(act(v, 'a', { t: 'vault', open: true }, 1));
    v = must(act(v, 'b', { t: 'vault', open: true }, 1));
    v = must(act(v, 'c', { t: 'vault', open: false }, 1));
    v = drop(v, 'd', 2);
    expect(v.phase).toBe('reveal');
    v = drop(v, 'c', 3);
    v = drop(v, 'b', 4);
    expect(v.phase).toBe('over');
  });
});
