import { describe, expect, it } from 'vitest';
import { createRng } from '../src/core/rng';
import {
  ASK_MS,
  BET_MS,
  COUNT,
  GRACE_MS,
  STAKES,
  act,
  drop,
  init,
  isFinal,
  makePlan,
  points,
  privateView,
  publicView,
  restore,
  result,
  tick,
  type BilgiState,
} from '../src/games/bilgiligi/logic';
import { QUESTIONS } from '../src/games/bilgiligi/questions';

const T = 1_000_000;
const start = (level = 1, players = ['a', 'b']) => init(players, createRng(1), level, T);
const must = (s: BilgiState | null) => {
  expect(s).not.toBeNull();
  return s!;
};
const right = (s: BilgiState) => s.secret!.right;
const wrong = (s: BilgiState) => (s.secret!.right + 1) % 4;

describe('bilgi ligi questions', () => {
  it('are unique with four distinct options', () => {
    expect(new Set(QUESTIONS.map((q) => q.q)).size).toBe(QUESTIONS.length);
    for (const q of QUESTIONS) expect(new Set(q.a).size).toBe(4);
  });
  it('plans enough questions for every level, spreading categories', () => {
    for (let l = 0; l < 3; l++) {
      const plan = makePlan(l, createRng(l + 7));
      expect(plan).toHaveLength(COUNT[l]);
      expect(new Set(plan).size).toBe(plan.length);
      if (l === 0) expect(plan.every((i) => QUESTIONS[i].tier === 1)).toBe(true);
      if (l === 2) expect(plan.every((i) => QUESTIONS[i].tier === 2)).toBe(true);
      for (let i = 1; i < 6; i++) expect(QUESTIONS[plan[i]].c).not.toBe(QUESTIONS[plan[i - 1]].c);
    }
  });
});

describe('bilgi ligi', () => {
  it('hides stakes, the right option and answers', () => {
    let s = start();
    expect(s.phase).toBe('bet');
    expect(s.question).toBeNull();
    s = must(act(s, 'a', { t: 'bet', v: 3 }, T));
    expect(s.bets).toEqual({});
    expect(publicView(s).secret).toBeNull();
    expect(publicView(s).seed).toBe(0);
    expect(privateView(s, 'a')).toEqual({ bet: 3, answer: null });
    expect(act(s, 'a', { t: 'bet', v: 4 }, T)).toBeNull(); // the top stake is for the final only
    s = must(act(s, 'b', { t: 'bet', v: 1 }, T));
    expect(s.phase).toBe('ask');
    expect(s.bets).toEqual({ a: 3, b: 1 });
    expect(s.options).toHaveLength(4);
    expect(s.options[right(s)]).toBe(QUESTIONS[s.plan[0]].a[0]);
    s = must(act(s, 'a', { t: 'answer', i: right(s) }, T + 1000));
    expect(act(s, 'a', { t: 'answer', i: right(s) }, T + 1000)).toBeNull(); // same answer again
    expect(privateView(s, 'a')!.answer).toBe(right(s));
    expect(JSON.stringify(publicView(s))).not.toContain('"answers"');
  });

  it('scores stake, speed and penalties, and can go below zero', () => {
    expect(points(true, 3, 1)).toBe(250);
    expect(points(true, 1, 0)).toBe(100);
    expect(points(false, 1, 1)).toBe(0);
    expect(points(false, 3, 1)).toBe(-125);
    let s = start();
    s = must(act(s, 'a', { t: 'bet', v: 2 }, T));
    s = must(act(s, 'b', { t: 'bet', v: 3 }, T));
    const t0 = s.askStart;
    s = must(act(s, 'a', { t: 'answer', i: right(s) }, t0 + ASK_MS / 2));
    s = must(act(s, 'b', { t: 'answer', i: wrong(s) }, t0 + 1000));
    s = tick(s, s.phaseEnd);
    expect(s.phase).toBe('reveal');
    expect(s.reveal!.gains).toEqual({ a: 175, b: -125 });
    expect(s.scores).toEqual({ a: 175, b: -125 });
    expect(s.rights).toEqual({ a: 1, b: 0 });
  });

  it('raises the penalty faster than the win, and stays under 300', () => {
    for (let i = 1; i < STAKES.length; i++) {
      expect(STAKES[i].win - STAKES[i - 1].win).toBe(50);
      expect(STAKES[i].lose).toBeGreaterThan(STAKES[i - 1].lose);
    }
    for (const k of STAKES) expect(Math.max(k.win, k.lose)).toBeLessThan(300);
    expect(STAKES[0].lose).toBe(0);
  });

  it('lets answers change until the question closes; the last pick and its time count', () => {
    let s = tick(start(), T + BET_MS);
    const t0 = s.askStart;
    s = must(act(s, 'a', { t: 'answer', i: wrong(s) }, t0));
    s = must(act(s, 'a', { t: 'answer', i: right(s) }, t0 + ASK_MS / 2));
    expect(s.answered).toEqual(['a']);
    expect(s.phaseEnd).toBe(t0 + ASK_MS);
    // Everyone has answered: a short last chance, which changing does not extend.
    s = must(act(s, 'b', { t: 'answer', i: right(s) }, t0 + 12_000));
    expect(s.phase).toBe('ask');
    expect(s.phaseEnd).toBe(t0 + 12_000 + GRACE_MS);
    s = must(act(s, 'b', { t: 'answer', i: wrong(s) }, t0 + 13_000));
    expect(s.phaseEnd).toBe(t0 + 12_000 + GRACE_MS);
    expect(tick(s, s.phaseEnd - 1).phase).toBe('ask');
    const w = wrong(s);
    s = tick(s, s.phaseEnd);
    expect(s.reveal!.answers).toEqual({ a: s.reveal!.right, b: w });
    expect(s.reveal!.gains).toEqual({ a: 125, b: 0 });
    expect(act(s, 'b', { t: 'answer', i: 0 }, s.phaseEnd)).toBeNull();
  });

  it('never keeps a question open past its time in the last chance', () => {
    let s = tick(start(), T + BET_MS);
    const end = s.phaseEnd;
    s = must(act(s, 'a', { t: 'answer', i: 0 }, end - 1000));
    s = must(act(s, 'b', { t: 'answer', i: 0 }, end - 500));
    expect(s.phaseEnd).toBe(end);
  });

  it('gives the last chance too when the only one still thinking leaves', () => {
    let s = tick(start(1, ['a', 'b', 'c']), T + BET_MS);
    const t0 = s.askStart;
    s = must(act(s, 'a', { t: 'answer', i: 0 }, t0));
    s = must(act(s, 'b', { t: 'answer', i: 0 }, t0));
    s = drop(s, 'c', t0 + 5000);
    expect(s.phase).toBe('ask');
    expect(s.phaseEnd).toBe(t0 + 5000 + GRACE_MS);
  });

  it('runs on the clock: default stake, unanswered counts as wrong', () => {
    let s = start();
    s = tick(s, T + BET_MS);
    expect(s.phase).toBe('ask');
    expect(s.bets).toEqual({ a: 1, b: 1 });
    s = tick(s, s.phaseEnd);
    expect(s.phase).toBe('reveal');
    expect(s.reveal!.gains).toEqual({ a: 0, b: 0 });
    s = tick(s, s.phaseEnd);
    expect(s.phase).toBe('bet');
    expect(s.n).toBe(1);
  });

  it('skips the reveal wait once everyone presses next', () => {
    let s = start(1, ['a', 'b', 'c']);
    s = tick(s, T + BET_MS);
    s = tick(s, s.phaseEnd);
    expect(s.phase).toBe('reveal');
    expect(act(s, 'a', { t: 'bet', v: 1 }, T)).toBeNull();
    s = must(act(s, 'a', { t: 'next' }, T));
    expect(act(s, 'a', { t: 'next' }, T)).toBeNull();
    s = must(act(s, 'b', { t: 'next' }, T));
    expect(s.phase).toBe('reveal');
    s = drop(s, 'c', T + 5);
    expect(s.phase).toBe('bet');
    expect(s.n).toBe(1);
    expect(s.ready).toEqual([]);
    expect(s.phaseEnd).toBe(T + 5 + BET_MS);
  });

  it('opens the top stake on the final and ends with a ranking', () => {
    let s = start(0);
    while (!isFinal(s)) {
      s = tick(s, s.phaseEnd);
      s = tick(s, s.phaseEnd);
      s = tick(s, s.phaseEnd);
    }
    expect(s.n).toBe(COUNT[0] - 1);
    s = must(act(s, 'a', { t: 'bet', v: 4 }, T));
    s = must(act(s, 'b', { t: 'bet', v: 1 }, T));
    s = must(act(s, 'a', { t: 'answer', i: right(s) }, s.phaseEnd));
    s = must(act(s, 'b', { t: 'answer', i: right(s) }, s.phaseEnd));
    s = tick(s, s.phaseEnd);
    expect(s.reveal!.gains).toEqual({ a: 250, b: 100 });
    s = tick(s, s.phaseEnd);
    expect(s.phase).toBe('over');
    expect(result(s)!.ranking).toEqual([['a'], ['b']]);
  });

  it('goes on without a player who left and stops below two', () => {
    let s = start(1, ['a', 'b', 'c']);
    s = must(act(s, 'a', { t: 'bet', v: 1 }, T));
    s = must(act(s, 'b', { t: 'bet', v: 1 }, T));
    s = drop(s, 'c', T);
    expect(s.phase).toBe('ask');
    s = drop(s, 'b', T);
    expect(s.phase).toBe('over');
    expect(result(s)!.ranking).toEqual([['a'], ['c', 'b']]);
  });

  it('restarts the question from the stake after a host change', () => {
    let s = start();
    s = must(act(s, 'a', { t: 'bet', v: 2 }, T));
    s = must(act(s, 'b', { t: 'bet', v: 2 }, T));
    s = must(act(s, 'a', { t: 'answer', i: 0 }, T));
    const r = restore(publicView(s));
    expect(r.phase).toBe('bet');
    expect(r.n).toBe(0);
    expect(r.answered).toEqual([]);
    expect(r.seed).not.toBe(0);
    expect(tick(r, T).phaseEnd).toBe(T + BET_MS);
  });
});
