import { describe, expect, it } from 'vitest';
import { createRng } from '../src/core/rng';
import {
  N,
  SHIP_CELLS,
  act,
  answerFor,
  commitment,
  init,
  randomFleet,
  result,
  validFleet,
  type Fleet,
  type SeaAction,
  type SeaState,
} from '../src/games/denizsavasi/logic';

const ids = ['a', 'b'];

function must(s: SeaState, seat: number, a: SeaAction): SeaState {
  const n = act(s, ids[seat], a);
  if (!n) throw new Error(`rejected ${JSON.stringify(a)}`);
  return n;
}

function setup(fleets: Fleet[], salts = ['s0', 's1']) {
  let s = init(ids, createRng(1));
  s = must(s, 0, { t: 'commit', hash: commitment(fleets[0], salts[0]) });
  expect(s.phase).toBe('setup');
  s = must(s, 1, { t: 'commit', hash: commitment(fleets[1], salts[1]) });
  expect(s.phase).toBe('battle');
  return s;
}

/** Plays until the reveal phase with honest answers; `liar` (optional) always answers miss. */
function battle(s: SeaState, fleets: Fleet[], liar = -1): SeaState {
  let guard = 0;
  const next = [0, 0];
  while (s.phase === 'battle' && guard++ < 500) {
    const shooter = s.turn;
    const target = 1 - shooter;
    let cell = next[shooter];
    while (s.marks[target][cell]) cell++;
    next[shooter] = cell + 1;
    s = must(s, shooter, { t: 'shoot', cell });
    const ans = target === liar ? { hit: false, sunk: null } : answerFor(fleets[target], s.marks[target], cell);
    s = must(s, target, { t: 'answer', shotNo: s.shotNo, ...ans });
  }
  return s;
}

describe('Deniz Savaşı', () => {
  const fleets = [randomFleet(createRng(11)), randomFleet(createRng(22))];

  it('generates valid fleets and rejects bad ones', () => {
    for (let i = 0; i < 50; i++) expect(validFleet(randomFleet(createRng(i)))).toBe(true);
    expect(validFleet([[0, 1, 2, 3], [20, 21, 22], [40, 41, 42], [60, 61], [55, 63]])).toBe(true);
    expect(validFleet([[0, 1, 2, 3], [11, 12, 13], [40, 41, 42], [60, 61], [55, 63]])).toBe(false); // touching
    expect(validFleet([[0, 1, 2], [5, 6, 7], [16, 17, 18], [40, 48], [60, 61]])).toBe(false); // wrong size
    expect(validFleet([[0, 1, 2, 9], [20, 21, 22], [40, 41, 42], [60, 61], [63, 55]])).toBe(false); // bent
  });

  it('enforces turn order, the pending answer and only the defender answering', () => {
    let s = setup(fleets);
    expect(act(s, 'b', { t: 'shoot', cell: 0 })).toBeNull();
    s = must(s, 0, { t: 'shoot', cell: 0 });
    expect(act(s, 'a', { t: 'shoot', cell: 1 })).toBeNull(); // waiting for answer
    expect(act(s, 'a', { t: 'answer', shotNo: s.shotNo, hit: false, sunk: null })).toBeNull(); // shooter can't answer
    expect(act(s, 'b', { t: 'answer', shotNo: s.shotNo - 1, hit: false, sunk: null })).toBeNull(); // stale
    const hit = fleets[1].flat().includes(0);
    s = must(s, 1, { t: 'answer', shotNo: s.shotNo, hit, sunk: null });
    expect(s.turn).toBe(hit ? 0 : 1);
    expect(act(s, ids[s.turn], { t: 'shoot', cell: N * N })).toBeNull();
  });

  it('plays an honest game to a verified win', () => {
    let s = battle(setup(fleets), fleets);
    expect(s.phase).toBe('reveal');
    const loser = s.sunkSeat;
    expect(Object.values(s.marks[loser]).filter((m) => m === 'hit')).toHaveLength(SHIP_CELLS);
    s = must(s, 0, { t: 'reveal', fleet: fleets[0], salt: 's0' });
    s = must(s, 1, { t: 'reveal', fleet: fleets[1], salt: 's1' });
    expect(s.phase).toBe('over');
    expect(s.cheaters).toEqual([]);
    expect(result(s)!.ranking).toEqual([[ids[1 - loser]], [ids[loser]]]);
  });

  it('catches a player who denied hits', () => {
    let s = battle(setup(fleets), fleets, 1);
    // b's fleet can never sink (b lies), so a's fleet sinks first.
    expect(s.sunkSeat).toBe(0);
    s = must(s, 0, { t: 'reveal', fleet: fleets[0], salt: 's0' });
    s = must(s, 1, { t: 'reveal', fleet: fleets[1], salt: 's1' });
    expect(s.cheaters).toEqual([1]);
    expect(result(s)!.ranking).toEqual([['a'], ['b']]);
  });

  it('catches a reveal that does not match the commitment', () => {
    let s = battle(setup(fleets), fleets);
    const other = randomFleet(createRng(99));
    s = must(s, 0, { t: 'reveal', fleet: fleets[0], salt: 's0' });
    s = must(s, 1, { t: 'reveal', fleet: other, salt: 's1' });
    expect(s.cheaters).toContain(1);
  });
});
