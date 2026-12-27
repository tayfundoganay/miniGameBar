import { describe, expect, it } from 'vitest';
import { createRng } from '../src/core/rng';
import { EXTRA } from '../src/games/kelime/extra';
import {
  FIRST_READY_MS,
  LEVELS,
  MAX_H,
  MAX_W,
  REVEAL_MS,
  act,
  cellsOf,
  commonWords,
  drop,
  fitsLetters,
  init,
  isWord,
  makeCrossword,
  openWord,
  pointsFor,
  publicView,
  restore,
  result,
  tick,
  unpack,
  type Crossword,
  type KelimeState,
} from '../src/games/kelime/logic';

const LETTERS = /^[abcçdefgğhıijklmnoöprsştuüvyz]{3,7}$/;
const start = (level = 1, players = ['a', 'b']) => tick(init(players, createRng(1), level, 1000, 7), 1000 + FIRST_READY_MS);
const now = (s: KelimeState) => s.phaseEnd - 30_000;
const say = (s: KelimeState, by: string, w: string) => act(s, by, { t: 'word', w }, now(s))!;

describe('kelime havuzu', () => {
  const extra = unpack(EXTRA);

  it('is large, clean and without repeats', () => {
    expect(commonWords.length).toBeGreaterThan(4500);
    expect(extra.length).toBeGreaterThan(11_000);
    const all = [...commonWords, ...extra];
    expect(all.filter((w) => !LETTERS.test(w))).toEqual([]);
    expect(new Set(all).size).toBe(all.length);
  });

  it('knows dictionary forms and -ma/-me nouns, not other endings', () => {
    for (const w of ['elma', 'kitap', 'gelmek', 'gelme', 'yapma', 'ığrıp']) expect([w, isWord(w)]).toEqual([w, true]);
    for (const w of ['elmalar', 'geldi', 'xyz', '', 'ma', 'me']) expect([w, isWord(w)]).toEqual([w, false]);
  });

  it('counts repeated letters', () => {
    expect(fitsLetters('baba', 'abab')).toBe(true);
    expect(fitsLetters('baba', 'abcd')).toBe(false);
  });
});

/** Every run of two or more letters must be one of the words, and every word must cross another. */
function check(c: Crossword) {
  const grid = new Map<number, string>();
  c.slots.forEach((s, i) => {
    expect(s.x + (s.dir ? 1 : s.len)).toBeLessThanOrEqual(c.w);
    expect(s.y + (s.dir ? s.len : 1)).toBeLessThanOrEqual(c.h);
    cellsOf(s, c.w).forEach((cell, k) => {
      expect(grid.get(cell) ?? c.words[i][k]).toBe(c.words[i][k]);
      grid.set(cell, c.words[i][k]);
    });
  });
  const runs: string[] = [];
  const scan = (outer: number, inner: number, at: (o: number, i: number) => number) => {
    for (let o = 0; o < outer; o++) {
      let run = '';
      for (let i = 0; i <= inner; i++) {
        const ch = i < inner ? grid.get(at(o, i)) : undefined;
        if (ch) run += ch;
        else {
          if (run.length > 1) runs.push(run);
          run = '';
        }
      }
    }
  };
  scan(c.h, c.w, (y, x) => y * c.w + x);
  scan(c.w, c.h, (x, y) => y * c.w + x);
  expect(runs.sort()).toEqual(c.words.slice().sort());
  const total = c.words.reduce((n, w) => n + w.length, 0);
  expect(total - grid.size).toBeGreaterThanOrEqual(c.words.length - 1);
}

describe('bulmaca kurma', () => {
  it.each([0, 1, 2])('level %i: every crossword is valid, big enough and fits a phone', (level) => {
    const spec = LEVELS[level];
    for (const size of new Set(spec.rings)) {
      for (let seed = 1; seed <= 40; seed++) {
        const c = makeCrossword(createRng(seed), size, spec.shortest);
        check(c);
        expect(c.w).toBeLessThanOrEqual(MAX_W);
        expect(c.h).toBeLessThanOrEqual(MAX_H);
        expect(c.letters).toHaveLength(size);
        expect(c.words).not.toContain(c.letters);
        expect(c.words.length).toBeGreaterThanOrEqual(size === 5 ? 5 : 6);
        for (const w of c.words) {
          expect(fitsLetters(w, c.letters)).toBe(true);
          expect(w.length).toBeGreaterThanOrEqual(spec.shortest);
        }
      }
    }
  });
});

describe('oyun', () => {
  it('gives a crossword word to the first finder only', () => {
    const s = start();
    const [base, second] = s.secret!.words;
    const t = say(s, 'a', base);
    expect(t.owner[0]).toBe('a');
    expect(t.scores.a).toBe(base.length + 3);
    expect(openWord(t, 0)).toBe(base);
    const late = say(t, 'b', base);
    expect(late.scores.b).toBe(0);
    expect(late.reply.b.kind).toBe('taken');
    expect(say(late, 'b', second).scores.b).toBe(pointsFor(second, true, s.letters));
  });

  it('pays a little for other real words, once', () => {
    const s = start();
    const other = [...commonWords, ...unpack(EXTRA)].find((w) => w.length <= 4 && fitsLetters(w, s.letters) && !s.secret!.words.includes(w))!;
    const t = say(s, 'b', other);
    expect(t.scores.b).toBe(1);
    expect(t.bonus).toEqual([{ word: other, by: 'b' }]);
    expect(say(t, 'a', other).scores.a).toBe(0);
  });

  it('refuses letters that are not on the ring, strangers and bad input', () => {
    const s = start();
    const n = now(s);
    for (const w of ['zzz', 'ab', '', 'a'.repeat(50), 5, null] as string[]) expect(act(s, 'a', { t: 'word', w }, n)).toBeNull();
    expect(act(s, 'x', { t: 'word', w: s.secret!.words[0] }, n)).toBeNull();
    expect(act(s, 'a', { t: 'word', w: s.secret!.words[0] }, s.phaseEnd)).toBeNull();
    expect(act(s, 'a', null as never, n)).toBeNull();
  });

  it('opens hints, but never completes a word with one', () => {
    let s = start(0);
    for (let t = 1000 + FIRST_READY_MS; t < s.phaseEnd; t += 1000) s = tick(s, t);
    expect(s.hints.length).toBeGreaterThan(3);
    s.slots.forEach((_, i) => expect(openWord(s, i)).toBeNull());
  });

  it('shows the missed words, then goes on to the next crossword and ends', () => {
    let s = start(2);
    const used: string[] = [];
    for (let r = 0; r < 3; r++) {
      expect([s.round, s.phase]).toEqual([r, 'play']);
      used.push(s.secret!.words[0]);
      if (r === 0) for (const w of s.secret!.words) s = say(s, 'a', w);
      else if (r === 1) for (const p of ['a', 'b']) s = act(s, p, { t: 'skip' }, now(s))!;
      else s = tick(s, s.phaseEnd);
      expect(s.phase).toBe('reveal');
      s.slots.forEach((_, i) => expect(openWord(s, i)).toBe(s.secret!.words[i]));
      const end = s.phaseEnd;
      expect(tick(s, end - REVEAL_MS + 1)).toBe(s);
      s = tick(s, end);
      if (r < 2) s = tick(s, s.phaseEnd);
    }
    expect(new Set(used).size).toBe(3);
    expect(s.phase).toBe('over');
    expect(result(s)!.ranking).toEqual([['a'], ['b']]);
  });

  it('hides the words; a new host deals a new crossword and keeps the points', () => {
    const s = say(start(), 'a', start().secret!.words[0]);
    const pub = publicView(s);
    expect(pub.secret).toBeNull();
    expect(Object.keys(pub.cells)).toHaveLength(s.letters.length);
    const again = tick(restore(pub), 50_000);
    expect(again.phase).toBe('ready');
    expect(again.secret!.words.length).toBeGreaterThan(4);
    expect(again.scores).toEqual(s.scores);
  });

  it('goes on without a player who left, and ends when one is left', () => {
    const s = act(start(1, ['a', 'b', 'c']), 'a', { t: 'skip' }, 5000)!;
    const two = drop(act(s, 'b', { t: 'skip' }, 5000)!, 'c', 5000);
    expect(two.phase).toBe('reveal');
    const one = drop(drop(s, 'b', 5000), 'c', 5000);
    expect(result(one)!.ranking).toEqual([['a'], ['b', 'c']]);
  });
});
