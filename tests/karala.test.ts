import { describe, expect, it } from 'vitest';
import { createRng } from '../src/core/rng';
import {
  CHOOSE_MS,
  DRAW_MS,
  REVEAL_MS,
  act,
  checkGuess,
  drop,
  init,
  maskOf,
  privateView,
  publicView,
  restore,
  result,
  tick,
  totalTurns,
  type KaralaState,
} from '../src/games/karala/logic';
import { EASY, HARD, MEDIUM } from '../src/games/karala/words';

const T0 = 1_000_000;
const start = (players = ['a', 'b', 'c'], level = 1) => init(players, createRng(1), level, T0);
const must = (s: KaralaState | null): KaralaState => {
  expect(s).not.toBeNull();
  return s!;
};
/** Drawer picks the first word at time `now`. */
const pick = (s: KaralaState, now = T0 + 1000) => must(act(s, s.drawer, { t: 'pick', i: 0 }, now));
const others = (s: KaralaState) => s.order.filter((p) => p !== s.drawer && !s.gone.includes(p));

describe('karala words', () => {
  it('has unique, lower case words', () => {
    const all = [...EASY, ...MEDIUM, ...HARD];
    expect(new Set(all).size).toBe(all.length);
    for (const w of all) expect(w).toBe(w.toLocaleLowerCase('tr').trim());
  });
});

describe('karala guesses', () => {
  it('accepts case, spacing and missing Turkish letters', () => {
    expect(checkGuess('KÖPEK', 'köpek')).toBe('hit');
    expect(checkGuess(' kopek! ', 'köpek')).toBe('hit');
    expect(checkGuess('Kar Tanesi', 'kar tanesi')).toBe('hit');
    expect(checkGuess('kartanesi', 'kar tanesi')).toBe('hit');
    expect(checkGuess('IŞIK', 'ışık')).toBe('hit');
  });
  it('flags near misses without revealing them', () => {
    expect(checkGuess('köpke', 'köpek')).toBe('miss');
    expect(checkGuess('köpe', 'köpek')).toBe('close');
    expect(checkGuess('bu bir köpek mi', 'köpek')).toBe('close');
    expect(checkGuess('kedi', 'köpek')).toBe('miss');
    expect(checkGuess('ay', 'at')).toBe('miss');
  });
  it('masks letters but keeps spaces', () => {
    expect(maskOf('kar tanesi')).toBe('___ ______');
    expect(maskOf('kedi', [0, 3])).toBe('k__i');
  });
});

describe('karala game', () => {
  it('deals three secret choices to the drawer only', () => {
    const s = start();
    expect(s.phase).toBe('choose');
    expect(s.phaseEnd).toBe(T0 + CHOOSE_MS);
    expect(s.secret!.choices).toHaveLength(3);
    expect(new Set(s.secret!.choices).size).toBe(3);
    expect(publicView(s).secret).toBeNull();
    expect(privateView(s, s.drawer)).toEqual({ choices: s.secret!.choices });
    for (const p of others(s)) expect(privateView(s, p)).toBeNull();
    expect(totalTurns(s)).toBe(9); // 3 players draw 3 times each
  });

  it('only the drawer picks, draws, undoes and clears', () => {
    let s = start();
    const [g] = others(s);
    expect(act(s, g, { t: 'pick', i: 0 }, T0)).toBeNull();
    s = pick(s);
    expect(s.phase).toBe('draw');
    expect(privateView(s, s.drawer)).toEqual({ word: s.secret!.word });
    expect(s.mask).toBe(maskOf(s.secret!.word!));
    expect(act(s, g, { t: 'draw', id: 1, c: 0, w: 0, p: [1, 2] }, T0)).toBeNull();
    s = must(act(s, s.drawer, { t: 'draw', id: 1, c: 0, w: 1, p: [10, 10, 20, 20] }, T0));
    s = must(act(s, s.drawer, { t: 'draw', id: 1, c: 0, w: 1, p: [30, 30] }, T0));
    expect(s.strokes).toEqual([{ id: 1, c: 0, w: 1, p: [10, 10, 20, 20, 30, 30] }]);
    s = must(act(s, s.drawer, { t: 'draw', id: 2, c: 3, w: 2, p: [5000, -4] }, T0));
    expect(s.strokes[1].p).toEqual([1000, 0]);
    expect(act(s, s.drawer, { t: 'draw', id: 1, c: 0, w: 0, p: [1, 1] }, T0)).toBeNull(); // old stroke
    expect(act(s, s.drawer, { t: 'draw', id: 3, c: 99, w: 0, p: [1, 1] }, T0)).toBeNull();
    expect(act(s, s.drawer, { t: 'draw', id: 3, c: 0, w: 0, p: [1] }, T0)).toBeNull();
    s = must(act(s, s.drawer, { t: 'undo' }, T0));
    expect(s.strokes).toHaveLength(1);
    s = must(act(s, s.drawer, { t: 'clear' }, T0));
    expect(s.strokes).toHaveLength(0);
  });

  it('scores guesses by speed and order, and ends the turn when everyone knows', () => {
    let s = pick(start(['a', 'b', 'c']), T0);
    const word = s.secret!.word!;
    const [g1, g2] = others(s);
    s = must(act(s, g1, { t: 'say', text: 'yanlış tahmin' }, T0 + 1000));
    expect(s.chat.at(-1)).toMatchObject({ by: g1, text: 'yanlış tahmin', kind: 'guess' });
    s = must(act(s, g1, { t: 'say', text: word.toUpperCase() }, T0 + 1000));
    expect(s.chat.at(-1)).toMatchObject({ by: g1, text: '', kind: 'hit' });
    expect(s.guessed).toEqual([g1]);
    const p1 = s.gains[g1];
    expect(p1).toBeGreaterThan(150);
    // A player who already guessed cannot keep writing during the turn.
    expect(act(s, g1, { t: 'say', text: 'selam' }, T0 + 2000)).toBeNull();
    // The drawer cannot guess or chat while drawing.
    expect(act(s, s.drawer, { t: 'say', text: word }, T0 + 2000)).toBeNull();
    s = must(act(s, g2, { t: 'say', text: word }, T0 + DRAW_MS[1] - 1000));
    expect(s.gains[g2]).toBeLessThan(p1);
    expect(s.phase).toBe('reveal');
    expect(s.lastWord).toBe(word);
    expect(s.scores[g1]).toBe(p1);
    expect(s.scores[s.drawer]).toBe(Math.round(p1 / 2) + Math.round(s.gains[g2] / 2));
    expect(s.used).toEqual([word]);
  });

  it('runs on the host clock: auto pick, hints, timeout, next drawer', () => {
    let s = start(['a', 'b', 'c'], 0);
    expect(tick(s, T0 + 1000)).toBe(s);
    s = tick(s, T0 + CHOOSE_MS);
    expect(s.phase).toBe('draw');
    expect(s.secret!.word).toBe(s.secret!.choices[0]);
    const t = T0 + CHOOSE_MS;
    const letters = s.secret!.word!.replace(/ /g, '').length;
    const opened = (st: KaralaState) => [...st.mask].filter((c) => c !== '_' && c !== ' ').length;
    expect(opened(s)).toBe(0);
    s = tick(s, t + DRAW_MS[0] * 0.36);
    expect(opened(s)).toBe(Math.min(1, Math.floor(letters / 2)));
    s = tick(s, t + DRAW_MS[0] * 0.9);
    s = tick(s, t + DRAW_MS[0] * 0.9);
    s = tick(s, t + DRAW_MS[0] * 0.9);
    expect(opened(s)).toBe(Math.min(3, Math.floor(letters / 2)));
    const firstDrawer = s.drawer;
    s = tick(s, t + DRAW_MS[0]);
    expect(s.phase).toBe('reveal');
    expect(s.chat.at(-1)!.text).toContain('Kimse bilemedi');
    s = tick(s, t + DRAW_MS[0] + REVEAL_MS);
    expect(s.phase).toBe('choose');
    expect(s.turn).toBe(1);
    expect(s.drawer).not.toBe(firstDrawer);
    expect(s.strokes).toEqual([]);
  });

  it('plays every turn to the end and ranks by score', () => {
    let s = start(['a', 'b'], 1);
    let now = T0;
    for (let i = 0; i < totalTurns(s); i++) {
      s = pick(s, now);
      const [g] = others(s);
      if (s.drawer === 'a') s = must(act(s, g, { t: 'say', text: s.secret!.word! }, now + 5000));
      else s = tick(s, (now = s.phaseEnd));
      expect(s.phase).toBe('reveal');
      now = s.phaseEnd;
      s = tick(s, now);
    }
    expect(s.phase).toBe('over');
    const r = result(s)!;
    // b guessed every one of a's drawings, a guessed none: both earn, b more.
    expect(r.ranking).toEqual([['b'], ['a']]);
  });

  it('keeps going when a guesser leaves and skips a drawer who left', () => {
    let s = pick(start(['a', 'b', 'c', 'd']));
    const [g1, g2, g3] = others(s);
    s = must(act(s, g1, { t: 'say', text: s.secret!.word! }, T0 + 2000));
    s = must(act(s, g2, { t: 'say', text: s.secret!.word! }, T0 + 2000));
    s = drop(s, g3, T0 + 3000);
    expect(s.phase).toBe('reveal'); // everyone still here has guessed
    expect(result(s)).toBeNull();
    const drawer = s.drawer;
    s = drop(s, s.order[(s.turn + 1) % 4], T0 + 3000);
    s = tick(s, s.phaseEnd);
    expect(s.phase).toBe('choose');
    expect(s.turn).toBe(2);
    expect(s.drawer).not.toBe(drawer);
  });

  it('ends when fewer than two players remain', () => {
    let s = pick(start(['a', 'b', 'c']));
    s = drop(s, others(s)[0], T0);
    s = drop(s, s.drawer, T0);
    expect(s.phase).toBe('over');
    const r = result(s)!;
    expect(r.ranking.at(-1)!.length).toBe(2);
  });

  it('restarts the current drawing with new words after a host change', () => {
    let s = pick(start());
    s = must(act(s, s.drawer, { t: 'draw', id: 1, c: 0, w: 0, p: [1, 1] }, T0));
    s = must(act(s, others(s)[0], { t: 'say', text: s.secret!.word! }, T0 + 1000));
    const pub = publicView(s);
    const r = restore(pub);
    expect(r.phase).toBe('choose');
    expect(r.epoch).toBe(s.epoch + 1);
    expect(r.turn).toBe(s.turn);
    expect(r.drawer).toBe(s.drawer);
    expect(r.strokes).toEqual([]);
    expect(r.gains).toEqual({});
    expect(r.secret!.choices).toHaveLength(3);
    expect(r.phaseEnd).toBe(0);
    expect(tick(r, T0 + 50).phaseEnd).toBe(T0 + 50 + CHOOSE_MS);
  });

  it('rejects oversized or malformed input', () => {
    let s = pick(start());
    expect(act(s, s.drawer, { t: 'draw', id: 1, c: 0, w: 0, p: new Array(402).fill(1) }, T0)).toBeNull();
    expect(act(s, s.drawer, { t: 'draw', id: 1, c: 0, w: 0, p: [NaN, 1] }, T0)).toBeNull();
    expect(act(s, others(s)[0], { t: 'say', text: '   ' }, T0)).toBeNull();
    expect(act(s, others(s)[0], { t: 'say', text: 5 as any }, T0)).toBeNull();
    expect(act(s, 'x', { t: 'say', text: 'merhaba' }, T0)).toBeNull();
    s = must(act(s, others(s)[0], { t: 'say', text: 'a'.repeat(200) }, T0));
    expect(s.chat.at(-1)!.text.length).toBe(60);
  });
});
