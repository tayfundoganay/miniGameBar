import { describe, expect, it } from 'vitest';
import { createRng } from '../src/core/rng';
import * as tm from '../src/games/termometre/logic';
import * as ef from '../src/games/emojifilm/logic';
import * as mh from '../src/games/mahkeme/logic';
import * as kk from '../src/games/kulaktan/logic';

const rng = () => createRng(11);

describe('Termometre', () => {
  it('deals distinct numbers and scores ordered neighbours', () => {
    const d = tm.deal(['a', 'b', 'c', 'd'], 5);
    expect(new Set(Object.values(d)).size).toBe(4);
    const r = tm.score(['a', 'b', 'c'], { a: 10, b: 50, c: 30 });
    expect(r.pairs).toBe(1);
    expect(r.points).toEqual({ a: 2, b: 1, c: 1 });
  });
  it('keeps numbers private, resets locks on changes and reveals when all lock', () => {
    let s = tm.init(['a', 'b', 'c'], rng(), 1, 1);
    expect(tm.publicView(s).numbers).toBeNull();
    expect(tm.privateView(s, 'a')!.number).toBe(s.numbers!.a);
    expect(tm.act(s, 'a', { t: 'lock', on: true })).toBeNull(); // needs a clue first
    for (const p of ['a', 'b', 'c']) s = tm.act(s, p, { t: 'clue', text: `ipucu ${p} 42` })!;
    expect(s.clues.a).toBe('ipucu a');
    s = tm.act(s, 'a', { t: 'lock', on: true })!;
    const last = s.order[2];
    s = tm.act(s, 'b', { t: 'move', id: last, to: 0 })!;
    expect(s.locked).toEqual([]);
    for (const p of ['a', 'b', 'c']) s = tm.act(s, p, { t: 'lock', on: true }, 2)!;
    expect(s.phase).toBe('reveal');
    expect(s.history[0].order[0]).toBe(last);
  });
  it('limits clues to three words at Efsane', () => {
    expect(tm.cleanClue('bir iki üç dört', 2)).toBe('bir iki üç');
  });
});

describe('Emoji Film', () => {
  it('accepts only emojis from the storyteller', () => {
    expect(ef.cleanEmoji('🐶')).toBe('🐶');
    expect(ef.cleanEmoji('👨‍👩‍👧')).toBe('👨‍👩‍👧');
    expect(ef.cleanEmoji('3️⃣')).toBe('3️⃣');
    expect(ef.cleanEmoji('a')).toBeNull();
    expect(ef.cleanEmoji('🐶x')).toBeNull();
  });
  it('matches guesses loosely', () => {
    expect(ef.checkGuess('buz devri', 'Buz Devri')).toBe('hit');
    expect(ef.checkGuess('charlienin cikolata fabrikasi', "Charlie'nin Çikolata Fabrikası")).toBe('hit');
    expect(ef.checkGuess('titnik', 'Titanik')).toBe('hit');
    expect(ef.checkGuess('matrx', 'Matrix')).toBe('hit');
    expect(ef.checkGuess('ttnik', 'Titanik')).toBe('close');
    expect(ef.checkGuess('shrek', 'Batman')).toBe('miss');
  });
  it('plays a turn: pick, emojis, guesses and points', () => {
    let s = ef.init(['a', 'b', 'c'], rng(), 0, 1);
    const teller = s.teller;
    const [g1, g2] = s.order.filter((p) => p !== teller);
    expect(ef.privateView(s, teller)!.choices).toHaveLength(3);
    expect(ef.privateView(s, g1)).toBeNull();
    s = ef.act(s, teller, { t: 'pick', i: 1 }, 2)!;
    const title = ef.privateView(s, teller)!.title!;
    expect(ef.publicView(s).secret).toBeNull();
    expect(ef.act(s, teller, { t: 'emoji', e: 'abc' })).toBeNull();
    s = ef.act(s, teller, { t: 'emoji', e: '🧊' })!;
    expect(ef.act(s, teller, { t: 'say', text: title })).toBeNull();
    s = ef.act(s, g1, { t: 'say', text: title }, 3)!;
    s = ef.act(s, g2, { t: 'say', text: title }, 4)!;
    expect(s.phase).toBe('reveal');
    expect(s.scores[g1]).toBe(4);
    expect(s.scores[g2]).toBe(3);
    expect(s.scores[teller]).toBe(4);
  });
});

describe('Mahkeme', () => {
  it('pays defendant, prosecutor and the majority', () => {
    const v = mh.judge({ x: 'sucsuz', y: 'sucsuz', z: 'suclu' }, 'd', 'p');
    expect(v.outcome).toBe('sucsuz');
    expect(v.points).toEqual({ d: 4, p: 2, x: 1, y: 1 });
    expect(mh.judge({ x: 'suclu', y: 'sucsuz' }, 'd', 'p').outcome).toBe('asili');
  });
  it('a case is worth the same before a big jury', () => {
    const votes = Object.fromEntries(['1', '2', '3', '4', '5', '6', '7', '8'].map((p, i) => [p, i < 6 ? 'sucsuz' : 'suclu'])) as Record<string, mh.Vote>;
    const v = mh.judge(votes, 'd', 'p');
    expect(v.points.d + v.points.p).toBe(mh.CASE_POINTS);
    expect(v.points.d).toBe(5);
    expect(mh.judge({}, 'd', 'p').points).toEqual({ d: 0, p: 0 });
  });
  it('shares the prosecutor and defendant roles out evenly', () => {
    for (const level of [0, 1, 2]) {
      for (let n = 3; n <= 10; n++) {
        const s = mh.init(Array.from({ length: n }, (_, i) => `p${i}`), rng(), level, 1);
        const roles: Record<string, number> = Object.fromEntries(s.order.map((p) => [p, 0]));
        for (let t = 0; t < s.rounds; t++) {
          const p = mh.prosecutorFor(s, t);
          expect(p).not.toBe(s.order[t]);
          roles[p]++;
          roles[s.order[t]]++;
        }
        const counts = Object.values(roles);
        expect(Math.max(...counts) - Math.min(...counts)).toBeLessThanOrEqual(1);
      }
    }
  });
  it('only jurors vote, votes stay sealed', () => {
    let s = mh.init(['a', 'b', 'c', 'd'], rng(), 1, 1);
    s = mh.tick(s, s.phaseEnd);
    expect(s.phase).toBe('vote');
    expect(mh.act(s, s.defendant, { t: 'vote', v: 'sucsuz' })).toBeNull();
    const [j1, j2] = mh.jurors(s);
    s = mh.act(s, j1, { t: 'vote', v: 'suclu' })!;
    expect(mh.publicView(s).votes).toBeNull();
    s = mh.act(s, j2, { t: 'vote', v: 'suclu' }, 5)!;
    expect(s.phase).toBe('verdict');
    expect(s.verdict!.outcome).toBe('suclu');
  });
});

describe('Kulaktan Kulağa Çizim', () => {
  it('passes every chain through each player and alternates text and drawing', () => {
    let s = kk.init(['a', 'b', 'c'], rng(), 1, 1);
    expect(s.steps).toBe(3);
    for (const p of s.order) s = kk.act(s, p, { t: 'text', text: `cümle ${p}` }, 2)!;
    expect(s.step).toBe(1);
    const first = s.order[0];
    const pv = kk.privateView(s, first)!;
    expect(pv.kind).toBe('draw');
    expect(pv.prev!.by).not.toBe(first);
    s = kk.act(s, first, { t: 'draw', strokes: [{ c: 0, w: 1, p: [10, 10, 50, 900] }] })!;
    for (const p of s.order) s = kk.act(s, p, { t: 'done' }, 3)!;
    expect(s.step).toBe(2);
    expect(kk.publicView(s).chains).toBeNull();
    s = kk.tick(s, s.phaseEnd);
    expect(s.phase).toBe('show');
    expect(s.show).toHaveLength(3);
    expect(new Set(s.show!.map((e) => e.by)).size).toBe(3);
    const drawing = s.chains!.flat().find((e) => e.strokes?.length);
    expect(drawing!.strokes![0].p[3]).toBe(kk.SH);
  });
  it('counts one like per player per chain, never for yourself', () => {
    let s = kk.init(['a', 'b', 'c'], rng(), 0, 1);
    while (s.phase === 'step') s = kk.tick(s, s.phaseEnd);
    const own = s.show!.findIndex((e) => e.by === 'a');
    expect(kk.act(s, 'a', { t: 'like', i: own })).toBeNull();
    const other = s.show!.findIndex((e) => e.by !== 'a');
    s = kk.act(s, 'a', { t: 'like', i: other })!;
    s = kk.act(s, 'a', { t: 'like', i: other })!;
    expect(s.likes[other]).toEqual(['a']);
    const by = s.show![other].by;
    s = kk.tick(s, s.phaseEnd);
    expect(s.scores[by]).toBe(1);
  });
  it('rejects oversized drawings', () => {
    expect(kk.cleanStrokes([{ c: 0, w: 0, p: Array(kk.MAX_POINTS + 2).fill(1) }])).toBeNull();
    expect(kk.cleanStrokes([{ c: 99, w: 0, p: [1, 1] }])).toBeNull();
  });
});

describe('birlikte oynanan oyunların başarısı', () => {
  it('Termometre reports the share of neighbours in the right order', () => {
    let s = tm.init(['a', 'b', 'c'], rng(), 0, 1);
    s = { ...s, order: s.order.slice().sort((x, y) => s.numbers![x] - s.numbers![y]) };
    for (const p of ['a', 'b', 'c']) s = tm.act(s, p, { t: 'clue', text: 'ipucu' })!;
    for (const p of ['a', 'b', 'c']) s = tm.act(s, p, { t: 'lock', on: true }, 2)!;
    expect(s.history[0].pairs).toBe(2);
    expect(tm.result({ ...s, phase: 'over' })!.coop).toBe(1);
    expect(tm.result({ ...s, phase: 'over', history: [{ ...s.history[0], pairs: 1 }] })!.coop).toBe(0.5);
  });
});
