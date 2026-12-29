import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRng } from '../src/core/rng';
import * as l from '../src/games/lokanta/logic';
import { idleRound } from './helpers/oda';

const cellOf = (s: l.LokantaState, k: string, n = 0) => {
  const cells = Array.from({ length: l.W * l.H }, (_, c) => c).filter((c) => l.kind(s, c) === k);
  return cells[n];
};
const start = (level = 0, ids = ['a', 'b']) => {
  const s = l.init(ids, createRng(4), level, 1000);
  return l.tick(s, s.startAt);
};
/** Sends a cook somewhere and lets the clock run until the job there is done. */
function run(s: l.LokantaState, clock: { t: number }, p: string, cell: number, extra = 0) {
  s = l.act(s, p, { t: 'use', cell }, clock.t) ?? s;
  while (s.cooks[p].go !== null || s.cooks[p].work !== null) s = l.tick(s, (clock.t += 250));
  for (const end = clock.t + extra; clock.t < end; ) s = l.tick(s, (clock.t += 250));
  return s;
}

/**
 * A plain bot kitchen: every cook takes one order and makes it alone, tapping
 * every `lag` ms at the earliest. Used to check that the kitchens work and to
 * set the star targets.
 */
function botKitchen(level: number, n: number, seed: number, lag = 700) {
  const ids = 'abcd'.slice(0, n).split('');
  let s = l.init(ids, createRng(seed), level, 1000);
  const claimed = new Map<number, string>();
  const reserved = new Map<number, string>();
  type Job = { order: number; steps: (() => number | null)[]; wait: number };
  const jobs = new Map<string, Job>();
  const cells = Array.from({ length: l.W * l.H }, (_, c) => c);
  const free = (p: string, k: string) => {
    const c = cells.find((x) => l.kind(s, x) === k && !s.slots[x].item && !reserved.has(x));
    if (c === undefined) return null;
    reserved.set(c, p);
    return c;
  };
  const crate: Record<string, string> = { domates: 'D', marul: 'M', et: 'E', ekmek: 'B' };
  const plan = (p: string, recipe: string) => {
    const steps: (() => number | null)[] = [];
    const picks: (() => number | null)[] = [];
    const parts = l.RECIPES[recipe].parts;
    for (const part of [...parts].sort((a, b) => Number(b.endsWith('.p')) - Number(a.endsWith('.p')))) {
      const [base, how] = part.split('.');
      if (!how) {
        picks.push(() => cellOf(s, crate[base]));
        continue;
      }
      let board = -1;
      let spot = -1;
      steps.push(() => cellOf(s, crate[base]));
      steps.push(() => { const c = free(p, 'K'); if (c !== null) board = c; return c; });
      if (how === 'p') {
        steps.push(() => board);
        steps.push(() => { const c = free(p, 'O'); if (c !== null) { spot = c; reserved.delete(board); } return c; });
        picks.push(() => (s.slots[spot].item?.endsWith('.d') ? null : spot));
      } else {
        // Clear the board for the others: chopped things wait on the counter.
        steps.push(() => board);
        steps.push(() => { const c = free(p, 'T'); if (c !== null) { spot = c; reserved.delete(board); } return c; });
        picks.push(() => spot);
      }
    }
    steps.push(() => cellOf(s, 'P'));
    return [...steps, ...picks, () => cellOf(s, 'S')];
  };
  const ready: Record<string, number> = {};
  for (let t = s.startAt; !s.done; t += 250) {
    s = l.tick(s, t);
    for (const p of ids) {
      const c = s.cooks[p];
      if (c.go !== null || c.work !== null) { ready[p] = t + lag; continue; }
      if (t < (ready[p] ?? 0)) continue;
      const job = jobs.get(p);
      if (job && !job.steps.length) {
        for (const [k, v] of reserved) if (v === p) reserved.delete(k);
        jobs.delete(p);
        // Order gone meanwhile: throw it away and start over.
        if (c.hand) { s = l.act(s, p, { t: 'use', cell: cellOf(s, 'C') }, t) ?? s; continue; }
      }
      if (!jobs.has(p)) {
        // Burnt or forgotten things block the kitchen: clear them first.
        if (c.hand) { s = l.act(s, p, { t: 'use', cell: cellOf(s, 'C') }, t) ?? s; continue; }
        const junk = cells.find((x) => s.slots[x]?.item && !s.slots[x].by && !reserved.has(x));
        if (junk !== undefined) { s = l.act(s, p, { t: 'use', cell: junk }, t) ?? s; continue; }
        const o = s.orders.find((x) => !claimed.has(x.id));
        if (!o) continue;
        claimed.set(o.id, p);
        jobs.set(p, { order: o.id, steps: plan(p, o.recipe), wait: 0 });
      }
      const j = jobs.get(p)!;
      const cell = j.steps[0]();
      if (cell === null) continue;
      j.steps.shift();
      s = l.act(s, p, { t: 'use', cell }, t) ?? s;
      ready[p] = t + lag;
    }
  }
  return s;
}

describe('Lokanta', () => {
  it('every station of every kitchen can be reached', () => {
    for (let level = 0; level < 3; level++) {
      const s = start(level);
      expect(l.LEVELS[level].map).toHaveLength(l.H);
      for (const row of l.LEVELS[level].map) expect(row).toHaveLength(l.W);
      for (let c = 0; c < l.W * l.H; c++) if (l.isStation(l.kind(s, c))) for (const p of ['a', 'b']) expect(l.act(s, p, { t: 'use', cell: c }, s.startAt), `${level}:${c}`).not.toBeNull();
      expect(l.act(s, 'a', { t: 'use', cell: 2 * l.W + 2 }, s.startAt)).toBeNull();
      expect(l.act(s, 'a', { t: 'use', cell: -1 }, s.startAt)).toBeNull();
    }
  });

  it('makes a köfte ekmek from crate to table', () => {
    let s = start();
    const clock = { t: s.startAt };
    s = { ...s, orders: [{ id: 99, recipe: 'kofte', at: clock.t, until: clock.t + 60_000 }], nextOrder: Infinity };
    s = run(s, clock, 'a', cellOf(s, 'E'));
    expect(s.cooks.a.hand).toBe('et');
    s = run(s, clock, 'a', cellOf(s, 'O'));
    expect(s.cooks.a.hand).toBe('et');
    expect(s.pops.at(-1)!.text).toBe('Önce doğra');
    s = run(s, clock, 'a', cellOf(s, 'K'));
    expect(s.slots[cellOf(s, 'K')].item).toBe('et.d');
    s = run(s, clock, 'a', cellOf(s, 'K'));
    s = run(s, clock, 'a', cellOf(s, 'O'), l.COOK_MS);
    expect(s.slots[cellOf(s, 'O')].item).toBe('et.p');
    s = run(s, clock, 'a', cellOf(s, 'P'));
    s = run(s, clock, 'a', cellOf(s, 'O'));
    s = run(s, clock, 'a', cellOf(s, 'B'));
    expect(s.cooks.a.hand).toBe('tabak:ekmek+et.p');
    s = run(s, clock, 'a', cellOf(s, 'S'));
    expect(s.cooks.a.hand).toBeNull();
    expect(s.served).toBe(1);
    expect(s.points).toBe(l.worth('kofte') + l.TIP);
    expect(s.scores.a).toBeGreaterThan(s.scores.b);
  });

  it('forgotten food burns, and chopping can be picked up by a friend', () => {
    let s = start();
    const clock = { t: s.startAt };
    const [K, O] = [cellOf(s, 'K'), cellOf(s, 'O')];
    s = { ...s, slots: { ...s.slots, [O]: { item: 'et.d', since: clock.t, left: 0, by: null } } };
    s = run(s, clock, 'a', cellOf(s, 'M'));
    s = l.act(s, 'a', { t: 'use', cell: K }, clock.t)!;
    while (s.cooks.a.work === null) s = l.tick(s, (clock.t += 250));
    s = l.tick(s, (clock.t += 1000));
    s = l.act(s, 'a', { t: 'use', cell: cellOf(s, 'D') }, clock.t)!;
    expect(s.slots[K]).toMatchObject({ item: 'marul', by: null, left: l.CHOP_MS - 1000 });
    s = run(s, clock, 'b', K);
    expect(s.slots[K].item).toBe('marul.d');
    s = run(s, clock, 'b', cellOf(s, 'C'), l.COOK_MS + l.LEVELS[0].burn);
    expect(s.slots[O].item).toBe('yanik');
  });

  it('late guests cost points but never below zero; a leaver does not stop the kitchen', () => {
    let s = start();
    s = l.tick(s, s.orders[0].until);
    expect(s.missed).toBe(1);
    expect(s.points).toBe(0);
    s = l.drop(s, 'a', s.startAt + 1);
    expect(s.done).toBe(false);
    expect(l.drop(s, 'b', s.startAt + 2).done).toBe(true);
  });

  it('three stars are within reach at every level and crew size, but take a good kitchen', () => {
    const table: string[] = [];
    for (let level = 0; level < 3; level++)
      for (let n = 2; n <= 4; n++) {
        const runs = Array.from({ length: 6 }, (_, i) => botKitchen(level, n, i + 1));
        const share = runs.reduce((x, s) => x + s.points / l.target(s), 0) / runs.length;
        table.push(`${level}/${n}: ${runs.map((s) => `${s.points}(${s.served}-${s.missed})`).join(' ')} ${share.toFixed(2)}`);
        expect(share, table.at(-1)).toBeGreaterThan(1);
        expect(share, table.at(-1)).toBeLessThan(1.6);
      }
  });

  describe('in a room', () => {
    beforeEach(() => void vi.useFakeTimers());
    afterEach(() => void vi.useRealTimers());
    it('finishes with only timers and survives the host leaving', () => idleRound('lokanta'), 60_000);
  });
});
