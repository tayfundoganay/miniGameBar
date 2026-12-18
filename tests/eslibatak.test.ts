import { describe, expect, it } from 'vitest';
import { createRng } from '../src/core/rng';
import { PARTNER_MIN_BID, act, autoAction, drop, initTeams, result, tick } from '../src/games/batak/logic';

const T = 1_000_000;

describe('eşli batak', () => {
  it('partners sit across and bid for the team', () => {
    const s = initTeams([['a', 'b'], ['c', 'd']], createRng(1), 1, T, 7);
    expect(s.order).toEqual(['a', 'c', 'b', 'd']);
    expect(act(s, s.turn!, { t: 'bid', n: PARTNER_MIN_BID - 1 }, T)).toBeNull();
    expect(act(s, s.turn!, { t: 'bid', n: PARTNER_MIN_BID }, T)).not.toBeNull();
  });

  it('plays out automatically with equal scores for partners', () => {
    let s = initTeams([['a', 'b'], ['c', 'd']], createRng(1), 0, T, 7);
    let t = T;
    for (let i = 0; i < 2000 && s.phase !== 'over'; i++) {
      if (s.turn) {
        const a = autoAction(s, s.turn)!;
        s = act(s, s.turn, a, (t += 10)) ?? s;
      } else s = tick(s, (t += 20_000));
    }
    expect(s.phase).toBe('over');
    expect(s.scores.a).toBe(s.scores.b);
    expect(s.scores.c).toBe(s.scores.d);
    const deal = s.history[0];
    const tricks = (p: string[]) => p.reduce((n, x) => n + deal.tricks[x], 0);
    expect(tricks(['a', 'b']) + tricks(['c', 'd'])).toBe(13);
    const r = result(s)!;
    if (s.scores.a !== s.scores.c) expect(r.ranking[0].sort()).toEqual(s.scores.a > s.scores.c ? ['a', 'b'] : ['c', 'd']);
  });

  it('a whole team leaving ends the game', () => {
    let s = initTeams([['a', 'b'], ['c', 'd']], createRng(1), 1, T, 7);
    s = drop(s, 'a', T);
    expect(s.phase).not.toBe('over');
    s = drop(s, 'b', T);
    expect(s.phase).toBe('over');
    expect(result(s)!.ranking[0].sort()).toEqual(['c', 'd']);
  });
});
