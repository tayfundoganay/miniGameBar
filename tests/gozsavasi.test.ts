import { describe, expect, it } from 'vitest';
import { createRng } from '../src/core/rng';
import { answer, isDraw } from '../src/games/gozkarari/logic';
import {
  AIM_MS,
  BONUS,
  READY_MS,
  REVEAL_MS,
  act,
  currentTask,
  drop,
  initTeams,
  mvp,
  publicView,
  restore,
  result,
  tick,
  type GozSavasState,
} from '../src/games/gozsavasi/logic';

const T = 1_000_000;
const go = T + READY_MS;
const ring = Array.from({ length: 60 }, (_, i) => ({ x: 50 + Math.cos((i / 60) * Math.PI * 2) * 20, y: 37 + Math.sin((i / 60) * Math.PI * 2) * 20 }));

/** Answers the current task for `id`: perfect, or `off` board units to the right. */
function shoot(s: GozSavasState, id: string, off = 0, at = go + 2000): GozSavasState | null {
  const t = currentTask(s);
  if (isDraw(t.kind)) {
    const stroke = t.kind !== 'straight' ? ring : [t.a, { x: (t.a.x + t.b.x) / 2, y: (t.a.y + t.b.y) / 2 }, t.b, t.b];
    return act(s, id, { t: 'draw', i: s.index, s: off ? stroke.map((p, i) => ({ x: p.x + (i % 2 ? off : -off), y: p.y })) : stroke }, at);
  }
  const p = answer(t)!;
  return act(s, id, { t: 'tap', i: s.index, p: { x: p.x + off, y: p.y } }, at);
}

/** Skips to the first tap task. */
function toTap(s: GozSavasState): GozSavasState {
  let t = go;
  while (isDraw(currentTask(s).kind) || currentTask(s).kind === 'flash') {
    s = tick(tick(s, (t += AIM_MS[s.level])), (t += REVEAL_MS));
  }
  return { ...s, phaseStart: go, phaseEnd: go + AIM_MS[s.level] };
}

describe('Göz Kararı Takım Savaşı', () => {
  it('keeps answers secret until everyone answered, then reveals together', () => {
    let s = toTap(initTeams([['a', 'b'], ['c', 'd']], createRng(1), 1, T));
    expect(act(s, 'a', { t: 'tap', i: s.index, p: { x: 1, y: 1 } }, T)).toBeNull(); // before start
    s = shoot(s, 'a')!;
    expect(shoot(s, 'a')).toBeNull(); // only once
    expect(publicView(s).picks).toBeNull();
    expect(s.answered).toEqual(['a']);
    s = shoot(shoot(shoot(s, 'b')!, 'c')!, 'd', 30)!;
    expect(s.phase).toBe('reveal');
    expect(s.last!.picks.a.tap).toBeTruthy();
    expect(s.last!.teamPts[0]).toBe(100);
    expect(s.last!.teamPts[1]).toBeLessThan(100);
    expect(s.score[0]).toBe(100 + BONUS);
  });

  it('scores the average of the team taps: opposite errors cancel out', () => {
    let s = toTap(initTeams([['a', 'b'], ['c', 'd']], createRng(2), 1, T));
    s = shoot(shoot(shoot(shoot(s, 'a', 6)!, 'b', -6)!, 'c', 6)!, 'd', 6)!;
    const r = s.last!;
    expect(r.teamPts[0]).toBeGreaterThanOrEqual(98);
    expect(r.teamPts[1]).toBeLessThan(r.teamPts[0]);
  });

  it('a member who does not answer counts as a miss', () => {
    let s = toTap(initTeams([['a', 'b'], ['c', 'd']], createRng(3), 1, T));
    s = shoot(shoot(shoot(s, 'a')!, 'c')!, 'd')!;
    s = tick(s, go + AIM_MS[1] + 1);
    expect(s.phase).toBe('reveal');
    expect(s.last!.teamPts).toEqual([50, 100]);
  });

  it('plays through every task to a team result with an MVP', () => {
    let s = initTeams([['a', 'b'], ['c', 'd', 'e']], createRng(4), 0, T);
    let t = go;
    while (s.phase !== 'over') {
      t += 1600;
      if (s.phase === 'aim' && t >= s.phaseStart) {
        for (const id of ['a', 'b', 'c', 'd', 'e']) s = shoot(s, id, id === 'a' ? 0 : 4, t) ?? s;
      }
      s = tick(s, (t += REVEAL_MS));
    }
    expect(s.history).toHaveLength(8);
    const r = result(s)!;
    expect(r.ranking[0]).toEqual(['a', 'b']);
    expect(mvp(s)).toBe('a');
    expect(r.summary).toContain('MVP');
  });

  it('a team that leaves loses; a new host replays the task', () => {
    let s = toTap(initTeams([['a', 'b'], ['c', 'd']], createRng(5), 1, T));
    s = shoot(s, 'a')!;
    const r = restore(publicView(s));
    expect(r.answered).toEqual([]);
    expect(r.phaseEnd).toBe(0);
    expect(tick(r, go + 50).phaseEnd).toBe(go + 50 + AIM_MS[1]);
    s = drop(drop(s, 'c', go), 'd', go);
    expect(s.phase).toBe('over');
    expect(result(s)!.ranking[0]).toEqual(['a', 'b']);
  });

  it('refuses junk actions', () => {
    const s = toTap(initTeams([['a', 'b'], ['c', 'd']], createRng(6), 1, T));
    expect(act(s, 'a', { t: 'tap', i: s.index, p: { x: NaN, y: 1 } }, go + 1)).toBeNull();
    expect(act(s, 'a', { t: 'draw', i: s.index, s: ring }, go + 1)).toBeNull();
    expect(act(s, 'a', { t: 'tap', i: s.index + 1, p: { x: 1, y: 1 } }, go + 1)).toBeNull();
    expect(act(s, 'z', { t: 'tap', i: s.index, p: { x: 1, y: 1 } }, go + 1)).toBeNull();
  });
});
