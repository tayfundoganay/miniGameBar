import { describe, expect, it } from 'vitest';
import { createRng } from '../src/core/rng';
import * as A from '../src/games/ada/logic';

const rng = createRng(2);
const ids = ['a', 'b', 'c'];

/** Skip the intro of the current stage. */
const go = (s: A.AdaState) => ids.reduce((t, p) => A.act(t, p, { t: 'next' }) ?? t, s);

describe('Issız Ada', () => {
  it('wreck: unique grabs get the crate, shared grabs sink it', () => {
    let s = go(A.init(ids, rng, 1, 0, 5));
    expect(s.phase).toBe('choose');
    s = { ...s, crates: [{ kind: 'erzak', amount: 3 }, { kind: 'ip', amount: 1 }, { kind: 'sandik', amount: 4 }, { kind: 'bicak', amount: 1 }] };
    s = A.act(s, 'a', { t: 'pick', crate: 0 })!;
    s = A.act(s, 'b', { t: 'pick', crate: 2 })!;
    expect(s.phase).toBe('choose');
    s = A.act(s, 'c', { t: 'pick', crate: 2 })!;
    expect(s.phase).toBe('reveal');
    expect(s.people.a.erzak).toBe(4);
    expect(s.people.b.treasure).toBe(0);
    expect(s.people.c.treasure).toBe(0);
    expect(s.reveal).toMatchObject({ stage: 'enkaz', got: { a: 0, b: null, c: null } });
  });

  it('island: wood feeds the fire, cave treasure is shared, everyone eats', () => {
    let s = A.init(ids, rng, 0, 0, 5);
    s = { ...s, stage: 'ada', phase: 'choose', round: 0, people: Object.fromEntries(ids.map((p) => [p, { erzak: 2, health: 3, rope: true, knife: true, medicine: 0, treasure: 0, wood: 0 }])) };
    s = A.act(s, 'a', { t: 'job', job: 'odun' })!;
    s = A.act(s, 'b', { t: 'job', job: 'magara' })!;
    s = A.act(s, 'c', { t: 'job', job: 'magara' })!;
    expect(s.fire).toBe(1);
    expect(s.people.a.wood).toBe(1);
    expect(s.people.a.erzak).toBe(1);
    const r = s.reveal as Extract<A.Reveal, { stage: 'ada' }>;
    expect(s.people.b.treasure).toBe(Math.floor(r.cave / 2));
    expect(s.people.b.health).toBe(3); // rope keeps them safe
  });

  it('hunger and injuries cost health; medicine stops one injury; no health means rest only', () => {
    let s = A.init(['a', 'b'], rng, 2, 0, 5);
    s = { ...s, stage: 'ada', phase: 'choose', people: { a: { erzak: 0, health: 1, rope: false, knife: false, medicine: 0, treasure: 0, wood: 0 }, b: { erzak: 0, health: 3, rope: false, knife: false, medicine: 0, treasure: 0, wood: 0 } } };
    s = A.act(s, 'a', { t: 'job', job: 'odun' })!;
    s = A.act(s, 'b', { t: 'job', job: 'dinlen' })!;
    expect(s.people.a.health).toBe(0);
    expect(s.people.b.health).toBe(2);
    const t = { ...s, phase: 'choose' as const, done: [], choices: {} };
    expect(A.act(t, 'a', { t: 'job', job: 'orman' })).toBeNull();
    expect(A.act(t, 'a', { t: 'job', job: 'dinlen' })).not.toBeNull();
  });

  it('rescue: seats come from the fire; highest offer boards, wood breaks ties', () => {
    let s = A.init(ids, rng, 1, 0, 5);
    const person = (erzak: number, wood: number, treasure: number) => ({ erzak, health: 2, rope: false, knife: false, medicine: 0, treasure, wood });
    s = { ...s, stage: 'kurtarma', phase: 'choose', fire: 4, people: { a: person(3, 0, 6), b: person(3, 2, 6), c: person(5, 0, 6) } };
    expect(A.seatsFor(4, 1, 3)).toBe(2);
    s = A.act(s, 'a', { t: 'bid', amount: 2 })!;
    s = A.act(s, 'b', { t: 'bid', amount: 2 })!;
    expect(A.act(s, 'c', { t: 'bid', amount: 9 })).toBeNull();
    s = A.act(s, 'c', { t: 'bid', amount: 4 })!;
    expect(s.rescued.sort()).toEqual(['b', 'c']);
    expect(s.people.c.erzak).toBe(1);
    expect(s.people.a.erzak).toBe(3);
    s = go(s);
    expect(s.stage).toBe('over');
    expect(s.final).toEqual({ a: 3 + 3, b: 6 + 1 + A.RESCUE_BONUS, c: 6 + 1 + A.RESCUE_BONUS });
    expect(A.result(s)!.ranking).toEqual([['b', 'c'], ['a']]);
  });

  it('runs the whole campaign on timers alone', () => {
    let s = A.init(ids, rng, 2, 1, 8);
    let now = 1;
    const stages = new Set<string>();
    for (let i = 0; i < 200 && s.stage !== 'over'; i++) {
      now += A.CHOOSE_MS + 1;
      s = A.tick(s, now);
      stages.add(s.stage);
    }
    expect(s.stage).toBe('over');
    expect([...stages]).toEqual(expect.arrayContaining(['enkaz', 'ada', 'kurtarma', 'over']));
    expect(A.result(s)!.ranking.flat().sort()).toEqual(ids);
  });

  it('keeps secret choices on the host', () => {
    let s = go(A.init(ids, rng, 1, 0, 5));
    s = A.act(s, 'a', { t: 'pick', crate: 1 })!;
    expect(A.publicView(s).choices).toEqual({});
    expect(A.publicView(s).done).toEqual(['a']);
    expect(A.privateView(s, 'a')).toEqual({ mine: 1 });
    expect(A.privateView(s, 'b')).toBeNull();
    const r = A.restore(A.publicView(s), 3);
    expect(r.done).toEqual([]);
  });
});
