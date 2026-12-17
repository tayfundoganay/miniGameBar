import { describe, expect, it } from 'vitest';
import { createRng } from '../src/core/rng';
import {
  BID_MS,
  DIGS_EACH,
  HAZARD_LOSS,
  START_FOOD,
  START_GOLD,
  act,
  drop,
  init,
  privateView,
  publicView,
  restore,
  result,
  scoreOf,
  tick,
  type SeferAction,
  type SeferState,
} from '../src/games/sefer/logic';

const P = ['a', 'b', 'c'];

function must(s: SeferState | null): SeferState {
  if (!s) throw new Error('illegal');
  return s;
}
function all(s: SeferState, action: (id: string) => SeferAction, t = 1): SeferState {
  for (const id of P.filter((p) => !s.gone.includes(p))) {
    if (s.phase === 'over') break;
    s = must(act(s, id, action(id), t));
  }
  return s;
}
/** Plays the queue head until the phase changes. */
function turns(s: SeferState, action: SeferAction, t = 1): SeferState {
  const phase = s.phase;
  const stage = s.stage;
  const round = s.marketRound;
  while (s.phase === phase && s.stage === stage && s.marketRound === round && s.queue.length) s = must(act(s, s.queue[0], action, t));
  return s;
}
function toCanyon(): SeferState {
  let s = init(P, createRng(1), 1, 1);
  s = all(s, () => ({ t: 'ready' }));
  s = all(s, (id) => ({ t: 'bid', gold: id === 'a' ? 5 : id === 'b' ? 2 : 0 }));
  s = turns(s, { t: 'pick', slot: 0 });
  s = all(s, () => ({ t: 'bid', gold: 0 }));
  s = turns(s, { t: 'pick', slot: 0 });
  expect(s.stage).toBe('kanyon');
  return all(s, () => ({ t: 'ready' }));
}

describe('Kayıp Vadi Seferi', () => {
  it('starts in the market with gold and food', () => {
    const s = init(P, createRng(1), 1, 1);
    expect(s.stage).toBe('carsi');
    expect(s.phase).toBe('intro');
    expect(s.explorers.a).toMatchObject({ gold: START_GOLD, food: START_FOOD, loot: 0 });
  });

  it('sells the stall in bid order, takes the bid and keeps bids secret', () => {
    let s = init(P, createRng(1), 1, 1);
    s = all(s, () => ({ t: 'ready' }));
    expect(s.phase).toBe('bid');
    expect(s.stall).toHaveLength(3);
    expect(act(s, 'a', { t: 'bid', gold: 11 }, 1)).toBeNull();
    s = must(act(s, 'a', { t: 'bid', gold: 7 }, 1));
    s = must(act(s, 'b', { t: 'bid', gold: 3 }, 1));
    expect(publicView(s).bids).toBeNull();
    expect(JSON.stringify(publicView(s))).not.toContain('"a":7');
    s = must(act(s, 'c', { t: 'bid', gold: 1 }, 1));
    expect(s.phase).toBe('pick');
    expect(s.queue).toEqual(['a', 'b', 'c']);
    expect(s.explorers.a.gold).toBe(START_GOLD - 7);
    expect(act(s, 'b', { t: 'pick', slot: 0 }, 1)).toBeNull();
    const item = s.stall[1];
    s = must(act(s, 'a', { t: 'pick', slot: 1 }, 1));
    expect(s.explorers.a.gear[item]).toBe(1);
    expect(s.stall).toHaveLength(2);
    expect(s.queue[0]).toBe('b');
  });

  it('closes bids when time runs out and auto-picks for slow players', () => {
    let s = init(P, createRng(1), 1, 1);
    s = all(s, () => ({ t: 'ready' }), 10);
    s = tick(s, 10 + BID_MS);
    expect(s.phase).toBe('pick');
    while (s.phase === 'pick') s = tick(s, s.phaseEnd);
    expect(s.marketRound).toBe(2);
    expect(Object.values(s.explorers).every((e) => Object.values(e.gear).reduce((a, b) => a + b, 0) === 1)).toBe(true);
  });

  it('splits canyon loot on crowded paths and punishes the hazard path', () => {
    let s = toCanyon();
    expect(s.phase).toBe('choose');
    const hazard = s.hazards[0];
    const safe = [0, 1, 2].find((i) => i !== hazard)!;
    // Give everyone food and no rope so the test is about the paths.
    for (const p of P) s.explorers[p] = { ...s.explorers[p], food: 5, loot: 5, gear: { ...s.explorers[p].gear, ip: 0, deve: 0 } };
    s = must(act(s, 'a', { t: 'path', path: safe }, 1));
    s = must(act(s, 'b', { t: 'path', path: safe }, 1));
    expect(publicView(s).choices).toBeNull();
    s = must(act(s, 'c', { t: 'path', path: hazard }, 1));
    expect(s.phase).toBe('reveal');
    const share = Math.floor(s.paths[safe].loot / 2);
    expect(s.explorers.a.loot).toBe(5 + share);
    expect(s.explorers.b.loot).toBe(5 + share);
    expect(s.explorers.c.loot).toBe(5 - HAZARD_LOSS[1]);
    expect(s.explorers.c.depth).toBe(0);
    expect(s.explorers.a.food).toBe(4);
  });

  it('saves a roped explorer once and lets campers forage', () => {
    let s = toCanyon();
    const hazard = s.hazards[0];
    for (const p of P) s.explorers[p] = { ...s.explorers[p], food: 5, loot: 0, gear: { ...s.explorers[p].gear, ip: p === 'a' ? 1 : 0, deve: 0 } };
    s = all(s, (id) => ({ t: 'path', path: id === 'c' ? -1 : hazard }));
    expect(s.lastStep!.gains.a.saved).toBe(true);
    expect(s.explorers.a.gear.ip).toBe(0);
    expect(s.explorers.a.depth).toBe(s.paths[hazard].dist);
    expect(s.lastStep!.gains.b.hit).toBe(true);
    expect(s.explorers.c.food).toBe(6);
  });

  it('shows the hazard only to map holders and only while choosing', () => {
    let s = toCanyon();
    s.explorers.a = { ...s.explorers.a, gear: { ...s.explorers.a.gear, harita: 1 } };
    s.explorers.b = { ...s.explorers.b, gear: { ...s.explorers.b.gear, harita: 0, fener: 0 } };
    expect(privateView(s, 'a')).toEqual({ hazard: s.hazards[0] });
    expect(privateView(s, 'b')).toBeNull();
    expect(publicView(s).hazards).toEqual([]);
  });

  it('runs the whole expedition: deepest digs first, snake order, final score', () => {
    let s = toCanyon();
    let t = 1;
    while (s.stage === 'kanyon') {
      if (s.phase === 'choose') s = all(s, (id) => ({ t: 'path', path: id === 'a' && s.explorers.a.food > 0 ? s.paths.findIndex((p) => p.dist === 2) : -1 }), t);
      else s = all(s, () => ({ t: 'ready' }), t);
      t++;
    }
    expect(s.stage).toBe('tapinak');
    expect(publicView(s).vault).toEqual([]);
    s = all(s, () => ({ t: 'ready' }));
    expect(s.phase).toBe('dig');
    expect(s.queue).toHaveLength(P.length * DIGS_EACH);
    const first = s.queue[0];
    expect(s.explorers[first].depth).toBe(Math.max(...P.map((p) => s.explorers[p].depth)));
    expect(s.queue[P.length]).toBe(s.queue[P.length - 1]); // snake
    expect(act(s, s.queue[1], { t: 'dig', tile: 0 })).toBeNull();
    while (s.phase === 'dig') {
      const tile = s.tiles.findIndex((x) => x.by === null);
      s = must(act(s, s.queue[0], { t: 'dig', tile }));
    }
    expect(s.phase).toBe('over');
    expect(s.tiles.filter((x) => x.by).length).toBe(P.length * DIGS_EACH);
    const r = result(s)!;
    const top = r.ranking[0][0];
    expect(scoreOf(s.explorers[top])).toBe(Math.max(...P.map((p) => scoreOf(s.explorers[p]))));
  });

  it('gives lantern holders private peeks that survive a host change', () => {
    let s = toCanyon();
    s.explorers.b = { ...s.explorers.b, gear: { ...s.explorers.b.gear, fener: 1 } };
    let t = 1;
    while (s.stage === 'kanyon') {
      s = s.phase === 'choose' ? all(s, () => ({ t: 'path', path: -1 }), t) : all(s, () => ({ t: 'ready' }), t);
      t++;
    }
    const peek = privateView(s, 'b') as { peeks: { tile: number; value: number }[] };
    expect(peek.peeks).toHaveLength(2);
    expect(peek.peeks[0].value).toBe(s.vault[peek.peeks[0].tile]);
    const r = restore(publicView(s));
    expect(r.vault).toHaveLength(s.tiles.length);
    const p2 = privateView(r, 'b') as { peeks: { tile: number; value: number }[] };
    expect(p2.peeks[0].value).toBe(r.vault[p2.peeks[0].tile]);
  });

  it('carries on without an explorer who leaves', () => {
    let s = toCanyon();
    s = must(act(s, 'a', { t: 'path', path: -1 }, 1));
    s = must(act(s, 'b', { t: 'path', path: -1 }, 1));
    s = drop(s, 'c', 2);
    expect(s.phase).toBe('reveal');
    s = drop(s, 'b', 3);
    expect(s.phase).toBe('over');
    expect(result(s)!.ranking[0]).toEqual(['a']);
  });
});
