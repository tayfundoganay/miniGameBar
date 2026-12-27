import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRng } from '../src/core/rng';
import * as vk from '../src/games/vampir/logic';
import { idleRound } from './helpers/oda';

const P = ['v', 'd', 'g', 's', 'k', 'l'];
const ROLES: Record<string, vk.Role> = { v: 'vampir', d: 'doktor', g: 'gozcu', s: 'soytari', k: 'koylu', l: 'koylu' };
/** A game with known roles, on its first night. */
const night = (level = 1): vk.VampirState => {
  const s = { ...vk.init(P, createRng(1), level, 1000), roles: { ...ROLES } };
  return vk.tick(s, s.phaseEnd);
};
const picks = (s: vk.VampirState, m: Record<string, string>) => {
  for (const [p, t] of Object.entries(m)) s = vk.act(s, p, { t: 'pick', p: t, d: s.day }, 1)!;
  return s;
};
const go = (s: vk.VampirState) => vk.tick(s, s.phaseEnd);

describe('Vampir Köylü', () => {
  it('deals the right roles for every table', () => {
    for (let n = 5; n <= 12; n++)
      for (const level of [0, 1, 2]) {
        const r = vk.rolesFor(n, level);
        expect(r).toHaveLength(n);
        expect(r.filter((x) => x === 'vampir').length).toBeLessThan(n / 2);
        expect(r.includes('soytari')).toBe(level > 0 && n >= 6);
      }
  });

  it('bites, tells the seer the truth and spreads gossip', () => {
    const s = picks(night(), { v: 'k', d: 'g', g: 'v', s: 'l', k: 'l', l: 's' });
    expect(s.phase).toBe('dawn');
    expect(s.morning).toEqual({ victim: 'k', saved: false, gossip: 'l' });
    expect(s.known).toEqual({ k: 'koylu' });
    expect(vk.privateView(s, 'g')!.seen).toEqual([{ p: 'v', vampir: true }]);
    expect(vk.privateView(s, 'd')!.seen).toEqual([]);
  });

  it('the doctor saves, but not the same person twice in a row', () => {
    let s = picks(night(), { v: 'k', d: 'k', g: 'v', s: 'l', k: 'l', l: 's' });
    expect(s.morning).toMatchObject({ victim: null, saved: true });
    s = go(go(go(go(s))));
    expect(s).toMatchObject({ phase: 'night', day: 2 });
    expect(vk.act(s, 'd', { t: 'pick', p: 'k', d: 2 }, 1)).toBeNull();
    expect(vk.act(s, 'd', { t: 'pick', p: 'd', d: 2 }, 1)).not.toBeNull();
  });

  it('voting out the last vampire wins for the whole village, the dead included', () => {
    let s = go(go(picks(night(), { v: 'k', d: 'g', g: 'v', s: 'l', k: 'l', l: 's' })));
    expect(s.phase).toBe('vote');
    expect(vk.act(s, 'k', { t: 'pick', p: 'v', d: 1 }, 1)).toBeNull();
    s = go(picks(s, { v: 'g', d: 'v', g: 'v', s: 'v', l: '' }));
    const r = vk.result(s)!;
    expect(r.ranking[0].sort()).toEqual(['d', 'g', 'k', 'l']);
    expect(r.ranking[1].sort()).toEqual(['s', 'v']);
  });

  it('a voted out jester wins alone, a tie sends nobody away', () => {
    const vote = go(go(picks(night(), { v: 'k', d: 'g', g: 'v', s: 'l', k: 'l', l: 's' })));
    expect(vk.result(go(picks(vote, { v: 's', d: 's', g: 'v', s: 'v', l: 's' })))!.ranking[0]).toEqual(['s']);
    expect(picks(vote, { v: 's', d: 's', g: 'v', s: 'v', l: '' }).verdict!.out).toBeNull();
    expect(picks(vote, { v: 's', d: 's', g: '', s: '', l: '' }).verdict!.out).toBeNull();
  });

  it('vampires win when they are as many as the others', () => {
    let s = night();
    s = { ...s, dead: ['s', 'k', 'l'].map((p) => ({ p, how: 'oy' as const, day: 1 })) };
    s = go(picks(s, { v: 'g', d: 'd', g: 'v' }));
    expect(s.winner).toBe('vampir');
  });

  it('keeps every secret out of the public copy', () => {
    const s = picks(night(), { v: 'k', g: 'v', d: 'g' });
    expect(vk.publicView(s)).toMatchObject({ roles: null, picks: null, seen: null, guarded: null, known: {} });
    expect(vk.privateView(s, 'k')).toMatchObject({ role: 'koylu', mates: [], seen: [], guarded: null, all: null });
    const hard = picks(night(2), { v: 'k', d: 'g', g: 'v', s: 'l', k: 'l', l: 's' });
    expect(hard.known).toEqual({});
  });

  it('a leaver is out, and the last vampire leaving ends the game', () => {
    const s = vk.drop(picks(night(), { l: 'k', d: 'l' }), 'k', 5);
    expect(s.picked).toEqual(['d']);
    expect(vk.drop(s, 'v', 6).winner).toBe('koy');
  });
});

describe('Vampir Köylü odada', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());
  it.each([0, 2])('survives the host leaving and keeps the roles secret (level %i)', async (level) => {
    await idleRound('vampir', { players: 8, level, secret: (g) => g.phase === 'over' || (g.roles === null && g.picks === null && g.seen === null) });
  }, 60_000);
});
