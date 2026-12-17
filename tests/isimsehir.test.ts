import { describe, expect, it } from 'vitest';
import { LEVELS, PTS, REVIEW_MS, act, drop, init, privateView, publicView, restore, result, roundPoints, startsWith, tick, type IsimState } from '../src/games/isimsehir/logic';

const T = 1_000_000;
const P = ['a', 'b', 'c', 'd'];
const must = (s: IsimState | null) => {
  expect(s).not.toBeNull();
  return s!;
};
function withLetter(letter: string, level = 0): IsimState {
  return { ...init(P, null, level, T, 3), letter };
}

describe('isim şehir', () => {
  it('draws a letter of the level and hides answers while writing', () => {
    const s = init(P, null, 0, T, 3);
    expect(LEVELS[0].letters).toContain(s.letter);
    expect(s.cats).toEqual(['İsim', 'Şehir', 'Hayvan', 'Eşya']);
    const t = must(act(s, 'a', { t: 'answers', list: ['x', 'y'] }, T));
    expect(t.filled.a).toBe(2);
    expect(publicView(t).answers).toEqual({});
    expect(privateView(t, 'a')?.answers.slice(0, 2)).toEqual(['x', 'y']);
  });

  it('checks the first letter, lenient about Turkish letters', () => {
    expect(startsWith('Ankara', 'A')).toBe(true);
    expect(startsWith('istanbul', 'İ')).toBe(true);
    expect(startsWith('Cankırı', 'Ç')).toBe(true);
    expect(startsWith('A', 'A')).toBe(false);
    expect(startsWith('Bursa', 'A')).toBe(false);
  });

  it('"Dur!" needs every box and cuts the clock to 5 seconds', () => {
    let s = withLetter('A');
    s = must(act(s, 'a', { t: 'answers', list: ['Ali', 'Adana', ''] }, T));
    expect(act(s, 'a', { t: 'stop' }, T)).toBeNull();
    s = must(act(s, 'a', { t: 'answers', list: ['Ali', 'Adana', 'Arı', 'Ayna'] }, T));
    s = must(act(s, 'a', { t: 'stop' }, T + 1000));
    expect(s.phaseEnd).toBe(T + 6000);
    s = tick(s, T + 6000);
    expect(s.phase).toBe('review');
    expect(s.answers.b).toEqual(['', '', '', '']);
  });

  it('scores alone 20, unique 10, shared 5; majority objections cancel', () => {
    let s = withLetter('A');
    s = must(act(s, 'a', { t: 'answers', list: ['Ali', 'Adana', 'Arı', 'Ayna'] }, T));
    s = must(act(s, 'b', { t: 'answers', list: ['Ali', 'Ankara', '', 'Bardak'] }, T));
    s = must(act(s, 'c', { t: 'answers', list: ['Ayşe', 'Amasya', '', ''] }, T));
    s = tick(s, s.phaseEnd);
    let pts = roundPoints(s);
    expect(pts.a).toEqual([PTS.shared, PTS.unique, PTS.alone, PTS.alone]);
    expect(pts.b).toEqual([PTS.shared, PTS.unique, 0, 0]);
    // 3 other players: 2 objections are a majority.
    s = must(act(s, 'b', { t: 'veto', p: 'a', c: 3 }, T));
    pts = roundPoints(s);
    expect(pts.a[3]).toBe(PTS.alone);
    s = must(act(s, 'c', { t: 'veto', p: 'a', c: 3 }, T));
    expect(roundPoints(s).a[3]).toBe(0);
    // Cannot object to yourself or to an already invalid answer.
    expect(act(s, 'a', { t: 'veto', p: 'a', c: 0 }, T)).toBeNull();
    expect(act(s, 'a', { t: 'veto', p: 'b', c: 3 }, T)).toBeNull();
    s = tick(s, T + REVIEW_MS + 100_000);
    expect(s.phase).toBe('score');
    expect(s.scores.a).toBe(PTS.shared + PTS.unique + PTS.alone);
  });

  it('plays all rounds and ranks by score; leavers last', () => {
    let s = init(P, null, 0, T, 3);
    s = drop(s, 'd', T);
    for (let i = 0; i < 20 && s.phase !== 'over'; i++) s = tick(s, s.phaseEnd);
    expect(s.used).toHaveLength(3);
    expect(new Set(s.used).size).toBe(3);
    expect(result(s)!.ranking.at(-1)).toEqual(['d']);
  });

  it('a new host restarts the writing round', () => {
    const s = must(act(init(P, null, 1, T, 3), 'a', { t: 'answers', list: ['Ali'] }, T));
    const r = restore(publicView(s), 9);
    expect(r.phase).toBe('write');
    expect(r.answers).toEqual({});
    expect(r.used).toHaveLength(1);
  });
});
