import { afterEach, describe, expect, it } from 'vitest';
import { createRng } from '../src/core/rng';
import { setRecentStore } from '../src/core/recent';
import { findGame } from '../src/games/registry';
import { maxPlausible } from '../src/core/records';
import * as Buz from '../src/games/buztokusu/logic';
import * as Golf from '../src/games/minigolf/logic';
import { COURSES, EASY, H, W } from '../src/games/minigolf/courses';
import * as Kim from '../src/games/aramizda/logic';
import { FUNNY, KIND, SPICY } from '../src/games/aramizda/questions';
import * as Cakmak from '../src/games/cakmak/logic';
import { FIRE, HOT, WARM } from '../src/games/cakmak/questions';
import * as Meyve from '../src/games/meyve/logic';
import * as Sal from '../src/games/salincak/logic';
import * as Blok from '../src/games/blok/logic';

const T0 = 1_000_000;
const json = <T,>(x: T): T => JSON.parse(JSON.stringify(x));

describe('Buz Tokuşu', () => {
  const start = (n = 2, level = 0) => Buz.init(['a', 'b', 'c', 'd', 'e', 'f'].slice(0, n), createRng(3), level, T0);
  const piece = (id: number, by: string, x: number, y: number) => ({ id, by, x, y });

  it('starts everyone with the same number of penguins, none overlapping or off the ice', () => {
    for (let n = 2; n <= 6; n++)
      for (const level of [0, 1, 2]) {
        const s = start(n, level);
        for (const p of s.order) expect(s.pieces.filter((x) => x.by === p)).toHaveLength(Buz.perPlayer(n));
        for (const p of s.pieces) {
          expect(Math.hypot(p.x, p.y)).toBeLessThan(Buz.nextRadius(s));
          for (const q of s.pieces) if (q.id !== p.id) expect(Math.hypot(p.x - q.x, p.y - q.y)).toBeGreaterThan(2 * Buz.PIECE_R);
          for (const b of s.bumpers) expect(Math.hypot(p.x - b.x, p.y - b.y)).toBeGreaterThan(b.r + Buz.PIECE_R);
        }
      }
  });
  it('slides as far as the arrow shows, and the same after a trip over the network', () => {
    const pieces = [piece(0, 'a', -50, 0), piece(1, 'b', 40, 3)];
    const alone = Buz.simulate([pieces[0]], { 0: [80, 0] }, 100, 92, []);
    // Within one unit: the slide moves in 1/60 s steps.
    expect(Math.abs(alone.end[0].x - (-50 + Buz.reach(80)))).toBeLessThan(1);
    const shots: Buz.Shots = { 0: [131.123456789, 4.2], 1: [-20.7, 1 / 3] };
    expect(Buz.simulate(json(pieces), json(shots), 100, 92, [])).toEqual(Buz.simulate(pieces, shots, 100, 92, []));
  });
  it('credits whoever knocked a penguin out, also when the rim melts', () => {
    const hit = Buz.simulate([piece(0, 'a', 40, 0), piece(1, 'b', 80, 0)], { 0: [130, 0] }, 100, 92, []);
    expect(hit.falls).toEqual([expect.objectContaining({ id: 1, by: 'a', melted: false })]);
    const melt = Buz.simulate([piece(0, 'a', 0, 0), piece(1, 'b', 95, 0)], {}, 100, 92, []);
    expect(melt.falls).toEqual([expect.objectContaining({ id: 1, by: null, melted: true })]);
  });
  it('keeps aims secret, launches when all are ready and ends with a winner', () => {
    let s = start(2);
    const mine = s.pieces.find((p) => p.by === 'a')!;
    expect(Buz.act(s, 'b', { t: 'aim', n: 1, p: mine.id, v: [1, 1] }, T0)).toBeNull();
    s = Buz.act(s, 'a', { t: 'aim', n: 1, p: mine.id, v: [9999, 0] }, T0)!;
    expect(s.shots![mine.id][0]).toBe(Buz.MAX_V);
    expect(Buz.publicView(s).shots).toBeNull();
    expect(Buz.privateView(s, 'a')).toEqual({ [mine.id]: [Buz.MAX_V, 0] });
    expect(Buz.privateView(s, 'b')).toBeNull();
    s = Buz.act(s, 'a', { t: 'ready', n: 1 }, T0)!;
    expect(s.phase).toBe('aim');
    s = Buz.act(s, 'b', { t: 'ready', n: 1 }, T0)!;
    expect(s.phase).toBe('move');
    expect(Buz.publicView(s).shots).not.toBeNull();
    for (let i = 0; i < 60 && s.phase !== 'over'; i++) s = Buz.tick(s, s.phaseEnd);
    expect(s.phase).toBe('over');
    expect(Buz.result(s)!.ranking.flat().sort()).toEqual(['a', 'b']);
  });
  it('plays on without a player who leaves, and ranks them last', () => {
    let s = Buz.drop(start(3), 'b', T0);
    expect(s.phase).toBe('aim');
    expect(s.pieces.some((p) => p.by === 'b')).toBe(false);
    s = Buz.drop(s, 'c', T0);
    expect(Buz.result(s)!.ranking).toEqual([['a'], ['b', 'c']]);
    // Leaving mid-slide also ends the game once everything stopped.
    let m = Buz.tick(start(2), T0 + 60_000);
    m = Buz.drop(m, 'b', T0);
    expect(Buz.result(Buz.tick(m, m.phaseEnd))!.ranking[0]).toEqual(['a']);
  });
});

describe('Mini Golf', () => {
  /** One way to finish each hole within par, found by search. */
  const SOLUTIONS: [number, number][][] = [
    [[126, -122]],
    [[163, 63], [145, -98]],
    [[63, -163]],
    [[-132, -115]],
    [[93, 18], [-98, -145]],
    [[121, 59], [145, -98]],
    [[35, 1], [160, -71], [-163, -63]],
    [[98, 120], [103, -142]],
    [[3, -155]],
    [[132, 115], [102, -117], [-103, 142]],
    [[35, 1], [37, -130]],
    [[102, 89], [-132, -115]],
    [[-42, -170]],
    [[35, 1], [77, -157]],
  ];
  it('every hole can be finished within par, also mirrored', () => {
    expect(SOLUTIONS).toHaveLength(COURSES.length);
    COURSES.forEach((c, i) => {
      expect(SOLUTIONS[i].length).toBeLessThanOrEqual(c.par);
      let at = c.start;
      let path!: Golf.Path;
      for (const v of SOLUTIONS[i]) {
        path = Golf.simulate(c, at, v);
        at = path.frames[path.frames.length - 1];
      }
      expect(path.in, c.name).toBe(true);
      const m = Golf.courseAt({ i, flip: true });
      expect(m.start[0]).toBeCloseTo(W - c.start[0]);
    });
  });
  it('balls always come to rest inside the field', () => {
    const rng = createRng(5);
    for (const c of COURSES)
      for (let k = 0; k < 60; k++) {
        const a = rng() * Math.PI * 2;
        const v = 20 + rng() * (Golf.MAX_V - 20);
        const p = Golf.simulate(c, c.start, [Math.cos(a) * v, Math.sin(a) * v]);
        const [x, y] = p.frames[p.frames.length - 1];
        expect(x >= 0 && x <= W && y >= 0 && y <= H).toBe(true);
        expect(p.frames.length).toBeLessThan(Golf.FPS * 7);
      }
  });
  const only = (i: number) => ({ ...Golf.init(['a', 'b'], createRng(1), 0, T0), courses: [{ i, flip: false }, { i: 0, flip: false }] });
  const placed = (i: number) => {
    const s = only(i);
    const [x, y] = COURSES[i].start;
    for (const p of ['a', 'b']) s.balls[p] = { ...s.balls[p], x, y, from: [x, y] };
    return s;
  };
  it('counts strokes, charges for water and refuses shots while the ball rolls', () => {
    const lake = COURSES.findIndex((c) => c.name === 'Gölet');
    expect(lake).toBeLessThan(EASY.length);
    let s = Golf.act(placed(lake), 'a', { t: 'shot', h: 0, n: 1, v: [0, -100] }, T0)!;
    expect(s.balls.a).toMatchObject({ strokes: 2, x: 50, y: 125, in: false });
    expect(Golf.act(s, 'a', { t: 'shot', h: 0, n: 2, v: [0, -50] }, T0 + 50)).toBeNull();
    s = Golf.act(s, 'a', { t: 'shot', h: 0, n: 2, v: [-132, -115] }, s.balls.a.restAt)!;
    expect(s.balls.a).toMatchObject({ strokes: 3, in: true });
    expect(Golf.act(s, 'a', { t: 'shot', h: 0, n: 3, v: [0, -50] }, T0 + 60_000)).toBeNull();
    expect(Golf.act(s, 'b', { t: 'shot', h: 0, n: 1, v: [NaN, 1] }, T0)).toBeNull();
  });
  it('scores a hole when time is up, moves on and ends after the last one', () => {
    let s = Golf.act(placed(0), 'a', { t: 'shot', h: 0, n: 1, v: [126, -122] }, T0)!;
    s = Golf.tick(s, T0 + 30_000);
    expect(s.phase).toBe('play');
    s = Golf.tick(s, s.phaseEnd);
    expect(s).toMatchObject({ phase: 'score', first: 'a', points: { a: Golf.POINTS[0] + Golf.FIRST_BONUS, b: 0 }, cards: { a: [1], b: [0] } });
    s = Golf.tick(s, s.phaseEnd);
    expect(s).toMatchObject({ phase: 'play', hole: 1 });
    s = Golf.tick(s, s.phaseEnd);
    expect(Golf.result(s)!.ranking).toEqual([['a'], ['b']]);
  });
});

describe('Aramızda Kim', () => {
  afterEach(() => setRecentStore(undefined));
  const v = (p: string, bet = false) => ({ p, bet });

  it('has plenty of different questions that all read as questions', () => {
    const all = [...KIND, ...FUNNY, ...SPICY];
    expect(new Set(all).size).toBe(all.length);
    expect(all.length).toBeGreaterThan(90);
    for (const q of all) expect(q.endsWith('?')).toBe(true);
  });
  it('pays for matching the group and for a right bet', () => {
    expect(Kim.count({ a: v('c'), b: v('c'), c: v('a', true), d: v('b') })).toMatchObject({ top: ['c'], gained: { a: 2, b: 2, c: 3, d: 0 } });
    expect(Kim.count({ a: v('c', true), b: v('c'), c: v('c') })).toMatchObject({ top: ['c'], gained: { a: 2, b: 3, c: 3 } });
    expect(Kim.count({ a: v('b'), b: v('c'), c: v('a') }).top).toEqual([]);
    expect(Kim.count({ a: v('b'), b: v('b'), c: v('a'), d: v('a') }).top.sort()).toEqual(['a', 'b']);
  });
  it('hides votes and coming questions, reveals when all voted', () => {
    let s = Kim.init(['a', 'b', 'c'], createRng(1), 1, T0);
    expect(new Set(s.questions).size).toBe(8);
    s = Kim.act(s, 'a', { t: 'vote', r: 0, p: 'b', bet: false }, T0)!;
    const pub = Kim.publicView(s);
    expect(pub.votes).toBeNull();
    expect(pub.questions.slice(1).every((q) => q === '')).toBe(true);
    expect(Kim.privateView(s, 'a')).toEqual({ p: 'b', bet: false });
    const back = Kim.restore(json(pub));
    expect(back.votes).toEqual({});
    expect(new Set(back.questions).size).toBe(back.questions.length);
    s = Kim.act(s, 'b', { t: 'vote', r: 0, p: 'b', bet: true }, T0)!;
    s = Kim.act(s, 'c', { t: 'vote', r: 0, p: 'a', bet: false }, T0)!;
    expect(s).toMatchObject({ phase: 'reveal', scores: { a: 2, b: 5, c: 0 } });
    for (const p of ['a', 'b', 'c']) s = Kim.act(s, p, { t: 'next', r: 0 }, T0)!;
    expect(s).toMatchObject({ phase: 'vote', round: 1 });
  });
  it('asks again when the person you chose leaves', () => {
    let s = Kim.init(['a', 'b', 'c', 'd'], createRng(1), 0, T0);
    s = Kim.act(s, 'a', { t: 'vote', r: 0, p: 'd', bet: false }, T0)!;
    s = Kim.drop(s, 'd', T0);
    expect(s.voted).toEqual([]);
    expect(Kim.act(s, 'a', { t: 'vote', r: 0, p: 'd', bet: false }, T0)).toBeNull();
  });
});

describe('Çakmak', () => {
  it('has its own questions, none shared with Aramızda Kim', () => {
    const all = [...WARM, ...HOT, ...FIRE];
    expect(new Set([...all, ...KIND, ...FUNNY, ...SPICY]).size).toBe(all.length + KIND.length + FUNNY.length + SPICY.length);
    expect(all.length).toBeGreaterThan(90);
    for (const q of all) expect(q.endsWith('?')).toBe(true);
  });
  it('gets hotter from the first question to the last', () => {
    const { questions } = Cakmak.init(['a', 'b', 'c'], createRng(1), 1, T0);
    expect(new Set(questions).size).toBe(10);
    expect(questions.map((q) => (WARM.includes(q) ? 1 : HOT.includes(q) ? 2 : 3))).toEqual([1, 1, 1, 2, 2, 2, 2, 3, 3, 3]);
  });
  it('keeps its own questions and heat when the host changes', () => {
    const back = Cakmak.restore(json(Kim.publicView(Cakmak.init(['a', 'b', 'c'], createRng(2), 1, T0))));
    expect(new Set(back.questions).size).toBe(10);
    expect(back.questions.map((q) => (WARM.includes(q) ? 1 : HOT.includes(q) ? 2 : FIRE.includes(q) ? 3 : 0))).toEqual([1, 1, 1, 2, 2, 2, 2, 3, 3, 3]);
  });
  it('has no level choice, like Aramızda Kim', () => {
    expect(findGame('cakmak')!.levels).toBeUndefined();
    expect(findGame('aramizda')!.levels).toBeUndefined();
  });
});

describe('Meyve Kasası', () => {
  /** Drops a fruit every `every` seconds at the x chosen by `where`. */
  function play(seed: number, level: number, every: number, where: (c: Meyve.Crate, k: number, i: number) => number) {
    const c = Meyve.init(level);
    let i = 0;
    for (let t = 0; t < 100 && !c.dead; t += Meyve.DT) {
      if (t >= i * every) {
        const k = Meyve.fruitAt(seed, i);
        Meyve.dropFruit(c, k, where(c, k, i++));
      }
      Meyve.step(c);
    }
    return c;
  }
  it('merges two equal fruits into the next one', () => {
    const c = Meyve.init(1);
    Meyve.dropFruit(c, 0, 40);
    for (let i = 0; i < 60; i++) Meyve.step(c);
    Meyve.dropFruit(c, 0, 40);
    for (let i = 0; i < 90; i++) Meyve.step(c);
    expect(c.fruits.map((f) => f.k)).toEqual([1]);
    expect(c.score).toBe(1);
  });
  it('ends when everything goes on one pile, and piles stay calm and inside', () => {
    const c = play(2, 2, 0.5, (cr) => cr.w / 2);
    for (const f of c.fruits) {
      expect(f.x).toBeGreaterThan(0);
      expect(f.x).toBeLessThan(c.w);
      expect(f.y).toBeLessThanOrEqual(Meyve.H);
    }
    expect(c.score).toBeGreaterThan(0);
    const calm = Meyve.init(0);
    for (let i = 0; i < 6; i++) Meyve.dropFruit(calm, i, 8 + i * 14);
    for (let i = 0; i < 400; i++) Meyve.step(calm);
    for (const f of calm.fruits) expect(Math.hypot(f.vx, f.vy)).toBeLessThan(4);
  });
  it('scores stay far below the record cap', () => {
    const rng = createRng(8);
    for (const level of [0, 1, 2]) expect(play(level + 1, level, 0.5, (c) => rng() * c.w).score).toBeLessThan(maxPlausible(findGame('meyve')!, level) * 0.8);
  });
});

describe('Salıncak', () => {
  /** Swings by a fixed plan: let go at `angle`, grab again when falling. */
  function play(seed: number, level: number, angle: number) {
    let m = Sal.init();
    let hold = true;
    let wait = 0;
    for (let t = 0; t < 60 && !m.dead; t += Sal.STEP) {
      if (m.hook >= 0) {
        const [hx, hy] = Sal.hookAt(seed, m.hook, level);
        if (m.vx > 0 && Math.atan2(m.x - hx, m.y - hy) > angle) {
          hold = false;
          wait = 0.12;
        }
      } else {
        wait -= Sal.STEP;
        if (wait <= 0) hold = m.held >= 0 && (m.vy > -20 || !m.started) && Sal.targetHook(m, seed, level) >= 0;
      }
      m = Sal.step(m, seed, level, hold);
    }
    return m;
  }
  it('waits for the first press and then falls without a hook', () => {
    expect(Sal.step(Sal.init(), 1, 1, false)).toEqual(Sal.init());
    let m = Sal.step(Sal.init(), 1, 1, true);
    expect(m.hook).toBe(0);
    for (let i = 0; i < 3000 && !m.dead; i++) m = Sal.step(m, 1, 1, false);
    expect(m).toMatchObject({ dead: true, lives: 0 });
  });
  it('every level can be played to the end by careful swinging, within the record cap', () => {
    for (const level of [0, 1, 2])
      for (const seed of [1, 2, 3, 4]) {
        const m = play(seed, level, 0.7);
        expect(m.dead).toBe(false);
        expect(Sal.scoreOf(m)).toBeGreaterThan(200);
        expect(Sal.scoreOf(m)).toBeLessThanOrEqual(maxPlausible(findGame('salincak')!, level));
      }
  });
  it('Efsane ropes snap when held too long', () => {
    let m = Sal.init();
    for (let i = 0; i < 2 / Sal.STEP && m.lives === 3; i++) m = Sal.step(m, 1, 2, true);
    expect(m.hook).toBe(-1);
  });
});

describe('Blok Patlat', () => {
  it('deals the same pieces to everyone, all inside the board', () => {
    for (const level of [0, 1, 2])
      for (let i = 0; i < 80; i++) {
        const p = Blok.pieceAt(4, i, level);
        expect(p).toEqual(Blok.pieceAt(4, i, level));
        expect(Blok.fits(Array(64).fill(0), p.shape, 0, 0)).toBe(true);
      }
  });
  it('clears a row and a column at once and raises the combo', () => {
    const b = Array(64).fill(0);
    for (let i = 1; i < 8; i++) b[i] = b[i * 8] = 1;
    b[63] = 2;
    const r = Blok.place(b, { shape: [[0, 0]], color: 3 }, 0, 0, 1)!;
    expect(r).toMatchObject({ lines: 2, combo: 2, points: 1 + 30 * 2 });
    expect(r.board.filter(Boolean)).toEqual([2]);
    expect(Blok.place(b, { shape: [[0, 0]], color: 3 }, 1, 0, 0)).toBeNull();
    expect(Blok.place(b, { shape: [[0, 0]], color: 3 }, 2, 2, 4)!.combo).toBe(0);
  });
  it('notices when nothing fits', () => {
    const b = Array.from({ length: 64 }, (_, i) => ((i + (i >> 3)) % 2 ? 1 : 0));
    expect(Blok.fitsAnywhere(b, [[0, 0], [1, 0]])).toBe(false);
    expect(Blok.fitsAnywhere(b, [[0, 0]])).toBe(true);
  });
  it('ends the round when stuck only on Efsane, and never before the first move', () => {
    expect([0, 1, 2].map(Blok.endsWhenStuck)).toEqual([false, false, true]);
    for (let seed = 1; seed <= 500; seed++) {
      const b = Blok.startBoard(seed, 2);
      expect([0, 1, 2].some((i) => Blok.fitsAnywhere(b, Blok.pieceAt(seed, i, 2).shape))).toBe(true);
    }
  });
});
