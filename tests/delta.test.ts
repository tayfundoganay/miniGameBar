import { describe, expect, it } from 'vitest';
import { diff, patch } from '../src/core/delta';
import { createRng } from '../src/core/rng';

/** What the other side sees: everything goes through JSON. */
const wire = <T>(v: T): T => JSON.parse(JSON.stringify(v));

describe('state deltas', () => {
  it('sends only what changed and keeps untouched branches', () => {
    const a = { v: 1, board: [0, 0, 0, 0], players: [{ id: 'a', n: 1 }, { id: 'b', n: 2 }], meta: { big: 'x'.repeat(5000) } };
    const b = { ...a, v: 2, board: [0, 1, 0, 0], players: [a.players[0], { id: 'b', n: 3 }] };
    const ops = diff(a, b);
    expect(JSON.stringify(ops).length).toBeLessThan(200);
    const out = patch(wire(a), wire(ops));
    expect(out).toEqual(b);
  });

  it('turns a growing array into an append (drawing strokes)', () => {
    const s1 = { strokes: [{ id: 1, p: [1, 2, 3, 4] }] };
    const s2 = { strokes: [{ ...s1.strokes[0], p: [...s1.strokes[0].p, 5, 6] }, { id: 2, p: [7, 8] }] };
    const ops = diff(s1, s2);
    expect(ops).toEqual([
      [['strokes', 0, 'p'], 'a', [5, 6]],
      [['strokes'], 'a', [{ id: 2, p: [7, 8] }]],
    ]);
    expect(patch(wire(s1), wire(ops))).toEqual(s2);
  });

  it('handles removed keys, undefined values, shrinking arrays and type changes', () => {
    const a = { x: 1, y: { z: 2 }, list: [1, 2, 3], maybe: 5 as number | undefined, t: [1] as unknown };
    const b = { x: 1, list: [1], maybe: undefined, t: { now: 'object' } as unknown, extra: null };
    const out = patch(wire(a), wire(diff(a, b)));
    expect(out).toEqual(wire(b));
  });

  it('round-trips random edits through JSON', () => {
    const rng = createRng(123);
    const pick = (n: number) => Math.floor(rng() * n);
    let cur: Record<string, unknown> = { a: [1, 2, 3], b: { c: 'x', d: [{ e: 1 }] }, n: 0 };
    let remote = wire(cur);
    for (let i = 0; i < 300; i++) {
      const next: Record<string, unknown> = { ...cur };
      const r = pick(6);
      if (r === 0) next.n = pick(100);
      if (r === 1) next.a = [...(cur.a as number[]), pick(9)];
      if (r === 2) next.a = (cur.a as number[]).slice(0, pick(3));
      if (r === 3) next.b = { ...(cur.b as object), c: String(pick(9)) };
      if (r === 4) next[`k${pick(5)}`] = pick(2) ? { deep: [pick(9)] } : undefined;
      if (r === 5) next.b = { d: [...((cur.b as { d: unknown[] }).d ?? []), { e: pick(9) }] };
      remote = patch(remote, wire(diff(cur, next)));
      cur = next;
      expect(remote).toEqual(wire(cur));
    }
  });

  it('rejects malformed deltas', () => {
    expect(() => patch({ a: 1 }, [['a'] as never])).toThrow();
    expect(() => patch({ a: 1 }, [[['a'], 'a', [1]]])).toThrow();
  });
});
