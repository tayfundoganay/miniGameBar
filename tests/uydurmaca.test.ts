import { describe, expect, it } from 'vitest';
import { createRng } from '../src/core/rng';
import {
  PTS,
  ROUNDS,
  VOTE_MS,
  WRITE_MS,
  act,
  drop,
  init,
  poolFor,
  privateView,
  publicView,
  restore,
  result,
  tick,
  type UydurmacaState,
} from '../src/games/uydurmaca/logic';
import { ENTRIES } from '../src/games/uydurmaca/words';

const T = 1_000_000;
const P = ['a', 'b', 'c'];
const start = (level = 1, players = P) => init(players, createRng(3), level, T);
const must = (s: UydurmacaState | null) => {
  expect(s).not.toBeNull();
  return s!;
};
const realIndex = (s: UydurmacaState) => s.secret!.options.findIndex((o) => o.real);
const optionOf = (s: UydurmacaState, id: string) => s.secret!.options.findIndex((o) => o.by.includes(id));

function writeAll(s: UydurmacaState, texts: Record<string, string> = {}) {
  for (const p of s.order) s = must(act(s, p, { t: 'write', text: texts[p] ?? `uydurma ${p}` }, T));
  return s;
}

describe('uydurmaca words', () => {
  it('has unique words and enough for every level', () => {
    expect(new Set(ENTRIES.map((e) => e.word)).size).toBe(ENTRIES.length);
    for (let l = 0; l < 3; l++) expect(poolFor(l).length).toBeGreaterThanOrEqual(ROUNDS[l] * 2);
  });
});

describe('uydurmaca', () => {
  it('keeps fakes secret until the vote and authors secret until the reveal', () => {
    let s = start();
    expect(s.word).toBe(ENTRIES[s.entry].word);
    s = must(act(s, 'a', { t: 'write', text: 'Bir tür  kuş ' }, T));
    expect(publicView(s).secret).toBeNull();
    expect(publicView(s).seed).toBe(0); // the seed would reveal the secret draws
    expect(s.written).toEqual(['a']);
    expect(privateView(s, 'a')).toEqual({ fake: 'Bir tür kuş', own: null, vote: null });
    // Rewrite before everyone is done.
    s = must(act(s, 'a', { t: 'write', text: 'Bir tür balık' }, T));
    expect(s.written).toEqual(['a']);
    s = must(act(s, 'b', { t: 'write', text: 'Eski bir oyun' }, T));
    s = must(act(s, 'c', { t: 'write', text: 'Kırmızı bir taş' }, T));
    expect(s.phase).toBe('vote');
    expect(s.phaseEnd).toBe(T + VOTE_MS);
    expect(s.choices).toHaveLength(4);
    expect(s.choices).toContain(ENTRIES[s.entry].meaning);
    expect(s.choices).toContain('Bir tür balık');
    expect(privateView(s, 'b')!.own).toBe(optionOf(s, 'b'));
    expect(JSON.stringify(publicView(s))).not.toContain('"by"');
  });

  it('scores truth and fooled players', () => {
    let s = writeAll(start());
    const real = realIndex(s);
    const aFake = optionOf(s, 'a');
    expect(act(s, 'a', { t: 'vote', i: aFake }, T)).toBeNull(); // own fake
    s = must(act(s, 'a', { t: 'vote', i: real }, T));
    expect(act(s, 'a', { t: 'vote', i: real }, T)).toBeNull(); // once
    s = must(act(s, 'b', { t: 'vote', i: aFake }, T));
    s = must(act(s, 'c', { t: 'vote', i: aFake }, T));
    expect(s.phase).toBe('reveal');
    expect(s.gains).toEqual({ a: PTS.truth + 2 * PTS.fooled });
    expect(s.revealed![aFake]).toMatchObject({ by: ['a'], votes: ['b', 'c'], real: false });
    expect(s.revealed![real].real).toBe(true);
  });

  it('merges identical fakes and pays both authors', () => {
    let s = writeAll(start(1, ['a', 'b', 'c', 'd']), { a: 'Bir çeşit peynir', b: 'bir çeşit PEYNİR!' });
    expect(s.choices).toHaveLength(4);
    const shared = optionOf(s, 'a');
    expect(optionOf(s, 'b')).toBe(shared);
    s = must(act(s, 'c', { t: 'vote', i: shared }, T));
    s = must(act(s, 'd', { t: 'vote', i: shared }, T));
    s = must(act(s, 'a', { t: 'vote', i: realIndex(s) }, T));
    s = must(act(s, 'b', { t: 'vote', i: realIndex(s) }, T));
    expect(s.gains).toEqual({ a: 2 + PTS.truth, b: 2 + PTS.truth });
  });

  it('moves on when the clock runs out, even if nobody writes', () => {
    let s = start();
    s = tick(s, T + WRITE_MS);
    expect(s.phase).toBe('reveal');
    expect(s.revealed).toHaveLength(1);
    s = tick(s, s.phaseEnd);
    expect(s.phase).toBe('write');
    expect(s.round).toBe(1);
    expect(s.used).toHaveLength(2);
    expect(new Set(s.used).size).toBe(2);
  });

  it('plays all rounds to the end', () => {
    let s = start(0);
    let guard = 0;
    while (s.phase !== 'over' && guard++ < 100) {
      if (s.phase === 'write') s = writeAll(s);
      else if (s.phase === 'vote') {
        const real = realIndex(s);
        for (const p of s.order) s = must(act(s, p, { t: 'vote', i: p === 'a' ? real : optionOf(s, 'a') }, T));
      } else s = tick(s, s.phaseEnd);
    }
    expect(s.phase).toBe('over');
    expect(s.round).toBe(ROUNDS[0]);
    const r = result(s)!;
    expect(r.ranking[0]).toEqual(['a']);
    expect(s.scores.a).toBe(ROUNDS[0] * (PTS.truth + 2 * PTS.fooled));
  });

  it('does not wait for a player who left', () => {
    let s = start(1, ['a', 'b', 'c', 'd']);
    for (const p of ['a', 'b', 'c']) s = must(act(s, p, { t: 'write', text: `x${p}` }, T));
    s = drop(s, 'd', T);
    expect(s.phase).toBe('vote');
    s = drop(s, 'c', T);
    expect(s.phase).toBe('over');
    expect(result(s)!.ranking.at(-1)!.sort()).toEqual(['c', 'd']);
  });

  it('closes the vote at the deadline', () => {
    let s = writeAll(start());
    s = must(act(s, 'a', { t: 'vote', i: realIndex(s) }, T));
    s = tick(s, T + VOTE_MS);
    expect(s.phase).toBe('reveal');
    expect(s.gains).toEqual({ a: PTS.truth });
  });

  it('restarts the round after a host change', () => {
    let s = writeAll(start());
    const r = restore(publicView(s));
    expect(r.phase).toBe('write');
    expect(r.round).toBe(0);
    expect(r.written).toEqual([]);
    expect(r.secret).not.toBeNull();
    expect(tick(r, T).phaseEnd).toBe(T + WRITE_MS);
  });
});
