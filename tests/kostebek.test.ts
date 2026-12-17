import { describe, expect, it } from 'vitest';
import { createRng } from '../src/core/rng';
import {
  CLUE_MS,
  DISCUSS_MS,
  GUESS_MS,
  PTS,
  REVEAL_MS,
  VOTE_MS,
  act,
  clueDue,
  drop,
  init,
  privateView,
  publicView,
  restore,
  result,
  tally,
  tick,
  type KostebekState,
} from '../src/games/kostebek/logic';
import { CATEGORIES } from '../src/games/kostebek/words';

const T = 1_000_000;
const P = ['a', 'b', 'c', 'd'];
const start = (level = 1, players = P) => init(players, createRng(1), level, T);
const must = (s: KostebekState | null) => {
  expect(s).not.toBeNull();
  return s!;
};
const mole = (s: KostebekState) => s.secret!.mole;
const crew = (s: KostebekState) => s.order.filter((p) => p !== mole(s) && !s.gone.includes(p));

/** Everyone gives a harmless clue until the discussion starts. */
function giveClues(s: KostebekState): KostebekState {
  while (s.phase === 'clue') s = must(act(s, clueDue(s)!, { t: 'clue', text: `ipucu${s.clueTurn}` }, T));
  return s;
}
function toVote(s: KostebekState): KostebekState {
  s = giveClues(s);
  for (const p of s.order) if (s.phase === 'discuss') s = must(act(s, p, { t: 'ready' }, T));
  expect(s.phase).toBe('vote');
  return s;
}
function voteAll(s: KostebekState, target: (voter: string) => string): KostebekState {
  for (const p of s.order) s = must(act(s, p, { t: 'vote', who: target(p) }, T));
  return s;
}

describe('köstebek words', () => {
  it('has 12 distinct words per category, none repeated within a category', () => {
    expect(CATEGORIES.length).toBeGreaterThanOrEqual(12);
    for (const c of CATEGORIES) {
      expect(c.words).toHaveLength(12);
      expect(new Set(c.words).size).toBe(12);
    }
  });
});

describe('köstebek', () => {
  it('tells each player only their own card', () => {
    const s = start(1);
    expect(publicView(s).secret).toBeNull();
    expect(publicView(s).seed).toBe(0); // the seed would reveal the secret draws
    expect(s.category).toBeNull(); // only public at Çaylak
    const m = mole(s);
    expect(privateView(s, m)).toEqual({ word: null, mole: true, category: null });
    for (const p of crew(s)) expect(privateView(s, p)).toMatchObject({ word: s.secret!.word, mole: false });
    expect(privateView(s, 'spectator')).toBeNull();
    expect(start(0).category).not.toBeNull();
  });

  it('at Efsane the mole sees a different word and is not told', () => {
    const s = start(2);
    const card = privateView(s, mole(s))!;
    expect(card.mole).toBe(false);
    expect(card.word).toBe(s.secret!.decoy);
    expect(card.word).not.toBe(s.secret!.word);
  });

  it('takes clues in turn, twice around, and rejects the word itself', () => {
    let s = start(1);
    const first = clueDue(s)!;
    expect(act(s, s.order.find((p) => p !== first)!, { t: 'clue', text: 'x' }, T)).toBeNull();
    if (first !== mole(s)) {
      expect(act(s, first, { t: 'clue', text: `bence ${s.secret!.word.toUpperCase()}` }, T)).toBeNull();
    }
    s = giveClues(s);
    expect(s.clues).toHaveLength(8);
    expect(s.phase).toBe('discuss');
    expect(s.phaseEnd).toBe(T + DISCUSS_MS);
  });

  it('a silent player passes when the clue clock runs out', () => {
    let s = start(1);
    const who = clueDue(s)!;
    s = tick(s, T + CLUE_MS);
    expect(s.clues[0]).toEqual({ by: who, text: '' });
    expect(s.clueTurn).toBe(1);
  });

  it('mole escapes on a wrong accusation', () => {
    let s = toVote(start());
    const innocent = crew(s)[0];
    s = voteAll(s, (v) => (v === innocent ? crew(s)[1] : innocent));
    expect(s.phase).toBe('reveal');
    expect(s.outcome).toMatchObject({ kind: 'escape', accused: innocent });
    expect(s.scores[mole(s)]).toBe(PTS.escape);
  });

  it('a tie lets the mole escape', () => {
    expect(tally({ a: 'b', b: 'a' })).toBeNull();
    expect(tally({ a: 'b', b: 'c', c: 'b' })).toBe('b');
    expect(tally({})).toBeNull();
  });

  it('caught mole gets a last guess: wrong word pays the crew', () => {
    let s = toVote(start());
    const m = mole(s);
    s = voteAll(s, (v) => (v === m ? crew(s)[0] : m));
    expect(s.phase).toBe('guess');
    expect(s.options).toHaveLength(12);
    expect(privateView(s, m)!.mole).toBe(true);
    expect(act(s, crew(s)[0], { t: 'guess', word: s.options[0] }, T)).toBeNull();
    const wrong = s.options.find((w) => w !== s.secret!.word)!;
    s = must(act(s, m, { t: 'guess', word: wrong }, T));
    expect(s.outcome!.kind).toBe('caught');
    for (const p of crew(s)) expect(s.scores[p]).toBe(PTS.caught + PTS.sharp);
    expect(s.scores[m]).toBe(0);
  });

  it('caught mole who names the word still scores', () => {
    let s = toVote(start());
    const m = mole(s);
    s = voteAll(s, (v) => (v === m ? crew(s)[0] : m));
    s = must(act(s, m, { t: 'guess', word: s.secret!.word }, T));
    expect(s.outcome!.kind).toBe('steal');
    expect(s.scores[m]).toBe(PTS.steal);
    for (const p of crew(s)) expect(s.scores[p]).toBe(PTS.sharp);
  });

  it('runs on the clock through every phase and hand to the end', () => {
    let s = start(1, ['a', 'b', 'c']);
    let now = T;
    let guard = 0;
    while (s.phase !== 'over' && guard++ < 200) {
      now = Math.max(now, s.phaseEnd);
      s = tick(s, now);
    }
    expect(s.phase).toBe('over');
    expect(s.hand).toBe(4);
    expect(new Set(s.usedCats).size).toBe(4);
    // Nobody voted each hand: every mole escaped.
    expect(Object.values(s.scores).reduce((a, b) => a + b, 0)).toBe(4 * PTS.escape);
    expect(result(s)).not.toBeNull();
  });

  it('times out the guess', () => {
    let s = toVote(start());
    const m = mole(s);
    s = voteAll(s, (v) => (v === m ? crew(s)[0] : m));
    s = tick(s, T + GUESS_MS);
    expect(s.outcome).toMatchObject({ kind: 'caught', guess: null });
    s = tick(s, T + GUESS_MS + REVEAL_MS);
    expect(s.hand).toBe(1);
    expect(s.phase).toBe('clue');
  });

  it('voids the hand when the mole leaves and goes on', () => {
    let s = giveClues(start());
    s = drop(s, mole(s), T);
    expect(s.outcome!.kind).toBe('void');
    expect(Object.keys(s.outcome!.gains)).toHaveLength(0);
    s = tick(s, s.phaseEnd);
    expect(s.phase).toBe('clue');
    expect(s.clueOrder).toHaveLength(6);
  });

  it('skips a leaving clue giver and ends below three players', () => {
    let s = start();
    const due = clueDue(s)!;
    const first = due !== mole(s) ? due : crew(s)[0];
    s = drop(s, first, T);
    expect(s.phase).toBe('clue');
    expect(clueDue(s)).not.toBe(first);
    s = drop(s, crew(s)[0], T);
    expect(s.phase).toBe('reveal');
    expect(s.outcome!.kind).toBe('void');
    s = tick(s, s.phaseEnd);
    expect(s.phase).toBe('over');
  });

  it('a vote waits for players who stay, not for those who left', () => {
    let s = toVote(start());
    const [x, y, z] = crew(s);
    s = must(act(s, x, { t: 'vote', who: mole(s) }, T));
    s = must(act(s, mole(s), { t: 'vote', who: x }, T));
    expect(act(s, x, { t: 'vote', who: y }, T)).toBeNull(); // one vote each
    expect(act(s, y, { t: 'vote', who: y }, T)).toBeNull(); // not yourself
    s = must(act(s, y, { t: 'vote', who: mole(s) }, T));
    s = drop(s, z, T);
    expect(s.phase).toBe('guess');
    expect(tick(s, T + VOTE_MS - 1).phase).toBe('guess');
  });

  it('re-deals the hand after a host change, keeping scores', () => {
    let s = toVote(start());
    s = voteAll(s, (v) => (v === crew(s)[0] ? crew(s)[1] : crew(s)[0]));
    s = tick(s, s.phaseEnd);
    s = giveClues(s);
    const scores = s.scores;
    const r = restore(publicView(s));
    expect(r.phase).toBe('clue');
    expect(r.hand).toBe(1);
    expect(r.clues).toEqual([]);
    expect(r.scores).toEqual(scores);
    expect(r.secret).not.toBeNull();
    expect(r.usedCats).toHaveLength(2);
    expect(tick(r, T).phaseEnd).toBe(T + CLUE_MS);
  });
});
