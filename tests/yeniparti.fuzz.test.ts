import { describe, expect, it } from 'vitest';
import { createRng, pick, randInt, type Rng } from '../src/core/rng';
import type { VersusGame } from '../src/core/types';
import { findGame } from '../src/games/registry';

/**
 * Random play for the table and party games: any mix of moves, timeouts,
 * leaving players and host changes must keep the game going to a full ranking.
 */

type Make = (s: any, p: string, ids: string[], rng: Rng, secret: any) => unknown;
const word = (rng: Rng) => pick(rng, ['limon', 'gece', 'uydu', 'kot', 'deniz', 'çilek', 'taş']);

const MOVES: Record<string, Make[]> = {
  dolmus: [(_s, _p, _i, rng, x) => ({ t: 'pick', card: pick(rng, x?.cards?.length ? x.cards : [1]) }), (_s, _p, _i, rng) => ({ t: 'bus', bus: randInt(rng, 0, 4) }), () => ({ t: 'ready' })],
  almayayim: [(s) => ({ t: 'pass', m: s.move }), (s) => ({ t: 'take', m: s.move }), () => ({ t: 'ready' })],
  vampir: [(s, _p, ids, rng) => ({ t: 'pick', p: pick(rng, ids), d: s.day }), (s) => ({ t: 'pick', p: '', d: s.day }), () => ({ t: 'ready' })],
  saray: [
    (s, _p, ids, rng) => ({ t: 'move', k: pick(rng, ['harclik', 'ihsan', 'vergi', 'yagma', 'suikast', 'degisim', 'darbe']), target: pick(rng, ids), s: s.step }),
    (s) => ({ t: 'pass', s: s.step }),
    (s) => ({ t: 'liar', s: s.step }),
    (s, _p, _i, rng) => ({ t: 'block', role: pick(rng, ['valide', 'korsan', 'elci', 'defterdar']), s: s.step }),
    (s) => ({ t: 'lose', i: 0, s: s.step }),
    (s, p) => ({ t: 'keep', i: Array.from({ length: s.count[p] }, (_, i) => i), s: s.step }),
  ],
  haritada: [(s, _p, _i, rng) => ({ t: 'pin', r: s.round, at: [26 + rng() * 18, 36 + rng() * 6] }), (s) => ({ t: 'ready', r: s.round })],
  renktarifi: [
    (_s, _p, _i, rng) => ({ t: 'clue', text: word(rng) }),
    (s, _p, _i, rng) => ({ t: 'mark', c: randInt(rng, 0, 100), n: s.turn * 4 + s.stage * 2 }),
    (s) => ({ t: 'ready', n: s.turn * 4 + s.stage * 2 + (s.phase === 'reveal' ? 1 : 0) }),
  ],
  laf: [
    (s, _p, _i, rng) => ({ t: 'write', r: s.round, i: randInt(rng, 0, s.count - 1), text: word(rng) }),
    (s, _p, _i, rng) => ({ t: 'vote', r: s.round, i: s.at, v: randInt(rng, 0, 1) }),
    (s) => ({ t: 'ready', r: s.round, i: s.at }),
  ],
  ikidogru: [() => ({ t: 'write', truths: ['bir', 'iki'], lie: 'üç' }), (s, _p, _i, rng) => ({ t: 'vote', v: randInt(rng, 0, 2), sure: rng() < 0.5, n: s.turn }), (s) => ({ t: 'ready', n: s.turn })],
  benkimim: [
    (s, _p, _i, rng) => ({ t: 'ask', text: word(rng), s: s.step }),
    (s, _p, _i, rng) => ({ t: 'guess', text: word(rng), s: s.step }),
    (s, _p, _i, rng) => ({ t: 'answer', a: pick(rng, ['evet', 'hayir', 'kismen']), s: s.step }),
    (s, _p, _i, rng) => (rng() < 0.05 ? { t: 'giveup', s: s.step } : null),
  ],
  sifremasasi: [(s, _p, _i, rng) => ({ t: 'clue', word: word(rng), n: randInt(rng, 1, 4), s: s.step }), (s, _p, _i, rng) => ({ t: 'point', i: randInt(rng, -1, 24), s: s.step })],
  ucluav: [(s, _p, _i, rng) => ({ t: 'claim', cards: [pick(rng, s.board), pick(rng, s.board), pick(rng, s.board)] })],
};

const json = <T>(v: T): T => JSON.parse(JSON.stringify(v));

describe.each(Object.keys(MOVES).filter((id) => findGame(id)))('%s: rastgele oyun', (id) => {
  const g = findGame(id) as VersusGame<any, any>;
  it('always ends with everybody ranked', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const rng = createRng(seed * 7919);
      const n = randInt(rng, g.minPlayers, g.maxPlayers);
      const ids = 'abcdefghijkl'.slice(0, n).split('');
      let now = 1_000_000;
      let s = g.init(ids, rng, seed % 3, now);
      const gone: string[] = [];
      let i = 0;
      for (; i < 60_000 && !g.result(s); i++) {
        const r = rng();
        if (r < 0.06) {
          now += 3_000 + rng() * 20_000;
          s = g.tick!(s, now);
        } else if (r < 0.0605 && gone.length < n) {
          const p = pick(rng, ids.filter((x) => !gone.includes(x)));
          gone.push(p);
          s = g.drop!(s, p, now);
        } else if (r < 0.0615 && g.hidden) {
          // A new host has only what travelled over the network.
          s = g.hidden.restore(json(g.hidden.publicView(s)));
          s = g.tick!(s, now);
        } else {
          const p = pick(rng, ids);
          const a = pick(rng, MOVES[id])(s, p, ids, rng, g.hidden?.privateView?.(s, p));
          s = (a && g.act(s, p, a, now)) || s;
          now += 40;
        }
        if (i % 50 === 0) expect(json(s)).toEqual(s);
      }
      const end = g.result(s);
      expect(end, `seed ${seed} stuck in ${s.phase}`).not.toBeNull();
      expect(end!.ranking.flat().sort()).toEqual(ids);
      expect(g.tick!(s, now + 1e6)).toBe(s);
      for (const v of Object.values(end!.scores ?? {})) expect(Number.isFinite(v) && v >= 0).toBe(true);
    }
  }, 30_000);
});
