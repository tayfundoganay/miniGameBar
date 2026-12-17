import { describe, expect, it } from 'vitest';
import { createRng } from '../src/core/rng';
import {
  BUY_PRICE,
  CHEAP_WORKSHOP,
  GOODS,
  ORDER_SLOTS,
  RANDOM_INCOME,
  ROUNDS,
  START_GOLD,
  SUMMARY_MS,
  TRADE_MS,
  WORKSHOP_COST,
  act,
  bagSize,
  baseValue,
  drop,
  emptyBag,
  emptyLot,
  init,
  orderValue,
  publicView,
  restore,
  result,
  tick,
  type KervanState,
} from '../src/games/kervan/logic';

const T = 1_000_000;
const start = (players = ['a', 'b', 'c'], level = 1) => init(players, createRng(1), level, T);
const must = (s: KervanState | null) => {
  expect(s).not.toBeNull();
  return s!;
};
/** Gives a merchant exact goods and gold for a test. */
function setStock(s: KervanState, id: string, goods: Partial<Record<string, number>>, gold?: number): KervanState {
  const m = s.merchants[id];
  return { ...s, merchants: { ...s.merchants, [id]: { ...m, goods: { ...emptyBag(), ...goods }, gold: gold ?? m.gold } } };
}

describe('kervan pazarı', () => {
  it('starts every merchant with a speciality and first income', () => {
    const s = start(['a', 'b', 'c', 'd']);
    expect(s.round).toBe(1);
    expect(s.event).toBe('sakin');
    expect(s.orders).toHaveLength(ORDER_SLOTS);
    const specials = new Set<string>();
    for (const p of s.order) {
      const m = s.merchants[p];
      expect(m.gold).toBe(START_GOLD);
      expect(bagSize(m.workshops)).toBe(2);
      specials.add(GOODS.find((g) => m.workshops[g] === 2)!);
      expect(bagSize(m.goods)).toBe(2 + RANDOM_INCOME);
    }
    expect(specials.size).toBe(4);
    expect(s.phaseEnd).toBe(T + TRADE_MS[1]);
    expect(publicView(s).seed).toBe(0);
  });

  it('values varied and big orders more', () => {
    expect(baseValue({ baharat: 3, ipek: 0, cay: 0, seramik: 0 })).toBe(6);
    expect(baseValue({ baharat: 1, ipek: 1, cay: 1, seramik: 0 })).toBe(12);
    expect(baseValue({ baharat: 2, ipek: 1, cay: 1, seramik: 1 })).toBe(21);
    const o = { id: 1, age: 0, need: { baharat: 1, ipek: 2, cay: 0, seramik: 0 } };
    expect(orderValue(o, 'talep-ipek')).toBe(baseValue(o.need) + 3);
    expect(orderValue(o, 'talep-cay')).toBe(baseValue(o.need));
  });

  it('delivers an order for gold and refills the board', () => {
    let s = start();
    const o = s.orders[0];
    s = setStock(s, 'a', { ...o.need });
    s = setStock(s, 'b', {});
    expect(act(s, 'b', { t: 'fill', id: o.id }, T)).toBeNull();
    s = must(act(s, 'a', { t: 'fill', id: o.id }, T));
    expect(s.merchants.a.gold).toBe(START_GOLD + orderValue(o, s.event));
    expect(bagSize(s.merchants.a.goods)).toBe(0);
    expect(s.orders).toHaveLength(ORDER_SLOTS);
    expect(s.orders.some((x) => x.id === o.id)).toBe(false);
    expect(s.merchants.a.delivered).toBe(1);
    expect(act(s, 'a', { t: 'fill', id: o.id }, T)).toBeNull();
  });

  it('trades goods and gold between merchants, checked at acceptance', () => {
    let s = start();
    s = setStock(s, 'a', { baharat: 2 }, 5);
    s = setStock(s, 'b', { cay: 1 }, 5);
    const give = { ...emptyLot(), baharat: 2 };
    const want = { ...emptyLot(), cay: 1, altin: 2 };
    expect(act(s, 'a', { t: 'offer', to: null, give: { ...give, baharat: 3 }, want }, T)).toBeNull(); // not owned
    expect(act(s, 'a', { t: 'offer', to: 'a', give, want }, T)).toBeNull();
    expect(act(s, 'a', { t: 'offer', to: null, give: { ...give, baharat: -1 }, want }, T)).toBeNull();
    s = must(act(s, 'a', { t: 'offer', to: 'b', give, want }, T));
    const id = s.offers[0].id;
    expect(act(s, 'c', { t: 'accept', id }, T)).toBeNull(); // offered to b only
    expect(act(s, 'a', { t: 'accept', id }, T)).toBeNull();
    s = must(act(s, 'b', { t: 'accept', id }, T));
    expect(s.merchants.a).toMatchObject({ gold: 7, goods: { baharat: 0, cay: 1 } });
    expect(s.merchants.b).toMatchObject({ gold: 3, goods: { baharat: 2, cay: 0 } });
    expect(s.offers).toHaveLength(0);
  });

  it('refuses an offer that no longer holds, and lets players cancel or decline', () => {
    let s = start();
    s = setStock(s, 'a', { ipek: 1 });
    s = setStock(s, 'b', {}, 9);
    s = must(act(s, 'a', { t: 'offer', to: null, give: { ...emptyLot(), ipek: 1 }, want: { ...emptyLot(), altin: 3 } }, T));
    s = must(act(s, 'a', { t: 'sell', g: 'ipek' }, T));
    const id = s.offers[0].id;
    expect(act(s, 'b', { t: 'accept', id }, T)).toBeNull(); // a sold the silk meanwhile
    expect(act(s, 'b', { t: 'cancel', id }, T)).toBeNull();
    s = must(act(s, 'a', { t: 'cancel', id }, T));
    s = setStock(s, 'a', { ipek: 1 });
    s = must(act(s, 'a', { t: 'offer', to: 'b', give: { ...emptyLot(), ipek: 1 }, want: emptyLot() }, T));
    expect(act(s, 'c', { t: 'decline', id: s.offers[0].id }, T)).toBeNull();
    s = must(act(s, 'b', { t: 'decline', id: s.offers[0].id }, T));
    expect(s.offers).toHaveLength(0);
  });

  it('limits open offers per merchant', () => {
    let s = setStock(start(), 'a', {}, 10);
    const lot = { ...emptyLot(), altin: 1 };
    for (let i = 0; i < 3; i++) s = must(act(s, 'a', { t: 'offer', to: null, give: lot, want: { ...emptyLot(), cay: 1 } }, T));
    expect(act(s, 'a', { t: 'offer', to: null, give: lot, want: { ...emptyLot(), cay: 1 } }, T)).toBeNull();
  });

  it('runs the harbour and workshops, with events changing them', () => {
    let s = setStock(start(), 'a', { cay: 1 }, 20);
    s = must(act(s, 'a', { t: 'sell', g: 'cay' }, T));
    expect(s.merchants.a.gold).toBe(21);
    s = must(act(s, 'a', { t: 'buy', g: 'seramik' }, T));
    expect(s.merchants.a.gold).toBe(21 - BUY_PRICE);
    const shops = s.merchants.a.workshops.seramik;
    s = must(act(s, 'a', { t: 'build', g: 'seramik' }, T));
    expect(s.merchants.a.gold).toBe(21 - BUY_PRICE - WORKSHOP_COST);
    expect(s.merchants.a.workshops.seramik).toBe(shops + 1);
    const storm = { ...s, event: 'firtina' as const };
    expect(act(storm, 'a', { t: 'sell', g: 'seramik' }, T)).toBeNull();
    expect(act(storm, 'a', { t: 'buy', g: 'seramik' }, T)).toBeNull();
    const cheap = must(act({ ...s, event: 'ucuz-atolye' }, 'a', { t: 'build', g: 'cay' }, T));
    expect(cheap.merchants.a.gold).toBe(s.merchants.a.gold - CHEAP_WORKSHOP);
    expect(act(setStock(s, 'b', {}, 2), 'b', { t: 'build', g: 'cay' }, T)).toBeNull();
  });

  it('ends a round when everyone is ready, then pays workshops and rotates an order', () => {
    let s = start();
    const before = s.merchants.a;
    const ids = s.orders.map((o) => o.id);
    s = must(act(s, 'a', { t: 'ready', on: true }, T));
    s = must(act(s, 'a', { t: 'ready', on: false }, T));
    expect(s.ready).toEqual([]);
    for (const p of s.order) s = must(act(s, p, { t: 'ready', on: true }, T + 5000));
    expect(s.phase).toBe('summary');
    expect(act(s, 'a', { t: 'sell', g: 'cay' }, T)).toBeNull();
    s = tick(s, T + 5000 + SUMMARY_MS);
    expect(s.phase).toBe('trade');
    expect(s.round).toBe(2);
    const income = bagSize(s.merchants.a.goods) - bagSize(before.goods);
    const extra = s.event === 'bereket' ? RANDOM_INCOME + 2 : s.event === 'kitlik' ? 0 : RANDOM_INCOME;
    expect(income).toBe(bagSize(before.workshops) + extra);
    expect(s.orders).toHaveLength(ORDER_SLOTS);
    expect(s.orders.filter((o) => ids.includes(o.id))).toHaveLength(ORDER_SLOTS - 1);
  });

  it('plays all rounds on the clock and ranks by gold', () => {
    let s = start(['a', 'b'], 0);
    s = setStock(s, 'b', {}, 50);
    let guard = 0;
    while (s.phase !== 'over' && guard++ < 100) s = tick(s, s.phaseEnd);
    expect(s.round).toBe(ROUNDS[0]);
    expect(result(s)!.ranking[0]).toEqual(['b']);
  });

  it('removes a leaving merchant and their offers', () => {
    let s = setStock(start(), 'c', {}, 5);
    s = must(act(s, 'c', { t: 'offer', to: null, give: { ...emptyLot(), altin: 1 }, want: emptyLot() }, T));
    s = must(act(s, 'a', { t: 'ready', on: true }, T));
    s = must(act(s, 'b', { t: 'ready', on: true }, T));
    s = drop(s, 'c', T);
    expect(s.offers).toHaveLength(0);
    expect(s.phase).toBe('summary'); // everyone left is ready
    s = drop(s, 'b', T);
    expect(s.phase).toBe('over');
    expect(result(s)!.ranking.at(-1)).toEqual(['c', 'b']);
  });

  it('keeps playing after a host change with a fresh seed', () => {
    const s = start();
    const r = restore(publicView(s));
    expect(r.seed).not.toBe(0);
    expect(r.merchants).toEqual(s.merchants);
    expect(r.phaseEnd).toBe(s.phaseEnd);
  });
});
