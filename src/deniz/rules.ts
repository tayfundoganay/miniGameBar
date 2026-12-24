/**
 * Sis Denizi: the account-based voyage game. This file holds the numbers.
 *
 * The server decides everything that lasts (gold, ship, wind), so the same
 * numbers also live in `supabase/deniz.sql` as one JSON literal. After a
 * change here, copy `JSON.stringify(RULES)` there; `tests/deniz.test.ts`
 * fails while the two differ.
 */

export type PartId = 'govde' | 'yelken' | 'ambar' | 'durbun';
export type SkillKind = 'firtina' | 'sandik' | 'mayin' | 'ambar' | 'top' | 'magara' | 'balik' | 'ikiz';
export type StopKind = SkillKind | 'pazar' | 'karsilasma';

export interface Target {
  /** Seconds on the clock. */
  sec: number;
  /** Scores for one, two and three stars. */
  at: [number, number, number];
  /** Highest believable score. */
  cap: number;
}

/** One possible outcome: chance in percent, loot (tenths of a star's gold), hull. */
export type Outcome = [chance: number, loot: number, hull: number];

export const RULES = {
  windPerDay: 5,
  windMax: 10,
  hull: 2,
  steps: 6,
  /** Percent added to the reward for every stop already behind you. */
  depth: 15,
  /** Percent of the load you bring home after all six stops. */
  full: 120,
  /** Percent of the load saved when the ship sinks, and what each Ambar level adds. */
  saved: 50,
  savedPerHold: 10,
  /** Reward multipliers (percent) hiding in the fog. */
  mult: [80, 100, 100, 130, 170],
  /** Highest ship level in this version. */
  maxPart: 3,
  /**
   * Wind in windy regions (percent of the gold). Head wind pays more, but
   * below two stars it costs `hurt` hull; with the wind behind you a stop never does, and
   * the third Yelken level adds to the gold.
   */
  wind: { head: 150, tail: 100, tailSail: 125, hurt: 2 },
  /** From this Dürbün level on, poor stops turn into good ones. */
  richSpy: 3,
  /** Boss reward, in stars' worth of gold. */
  bossGold: 20,
  /** Günün Seferi: everyone sails this ship. */
  daily: { govde: 1, yelken: 1, ambar: 1, durbun: 1 },
  regions: [
    { base: 10, cost: 220, windy: false, kinds: ['firtina', 'sandik', 'mayin', 'ambar', 'top', 'balik'] },
    { base: 15, cost: 650, windy: false, kinds: ['firtina', 'sandik', 'mayin', 'ambar', 'top', 'balik', 'magara'] },
    { base: 22, cost: 1300, windy: true, kinds: ['firtina', 'sandik', 'mayin', 'ambar', 'top', 'balik', 'magara', 'ikiz'] },
  ],
  games: {
    firtina: ['girdap', 'kanat'],
    sandik: ['sifre', 'hafizazinciri'],
    mayin: ['mayin'],
    ambar: ['depo', 'blok'],
    top: ['hedef', 'refleks'],
    magara: ['zindan'],
    balik: ['balik'],
    ikiz: ['direksiyon'],
  },
  /** Per game, one entry per region. */
  targets: {
    girdap: [
      { sec: 60, at: [10, 22, 38], cap: 300 },
      { sec: 60, at: [10, 20, 34], cap: 300 },
      { sec: 60, at: [9, 18, 30], cap: 300 },
    ],
    kanat: [
      { sec: 45, at: [5, 11, 18], cap: 60 },
      { sec: 45, at: [5, 12, 20], cap: 70 },
      { sec: 45, at: [4, 10, 18], cap: 80 },
    ],
    sifre: [
      { sec: 90, at: [4, 8, 14], cap: 200 },
      { sec: 120, at: [3, 7, 12], cap: 200 },
      { sec: 120, at: [4, 9, 15], cap: 200 },
    ],
    hafizazinciri: [
      { sec: 60, at: [7, 15, 25], cap: 150 },
      { sec: 60, at: [9, 18, 30], cap: 150 },
      { sec: 60, at: [9, 18, 30], cap: 200 },
    ],
    mayin: [
      { sec: 90, at: [12, 28, 45], cap: 400 },
      { sec: 100, at: [15, 35, 60], cap: 600 },
      { sec: 100, at: [18, 42, 70], cap: 800 },
    ],
    depo: [
      { sec: 120, at: [8, 12, 20], cap: 200 },
      { sec: 150, at: [8, 12, 20], cap: 200 },
      { sec: 130, at: [8, 12, 20], cap: 200 },
    ],
    blok: [
      { sec: 75, at: [40, 85, 140], cap: 3000 },
      { sec: 75, at: [40, 85, 140], cap: 3000 },
      { sec: 75, at: [35, 75, 125], cap: 3000 },
    ],
    hedef: [
      { sec: 30, at: [40, 65, 90], cap: 450 },
      { sec: 30, at: [35, 58, 80], cap: 450 },
      { sec: 30, at: [30, 50, 70], cap: 450 },
    ],
    refleks: [
      { sec: 40, at: [1500, 2500, 3200], cap: 4800 },
      { sec: 40, at: [900, 1600, 2150], cap: 3600 },
      { sec: 40, at: [400, 800, 1150], cap: 2400 },
    ],
    zindan: [
      { sec: 120, at: [25, 55, 95], cap: 1500 },
      { sec: 120, at: [25, 55, 95], cap: 1500 },
      { sec: 120, at: [30, 60, 105], cap: 1500 },
    ],
    balik: [
      { sec: 45, at: [3, 6, 10], cap: 40 },
      { sec: 45, at: [2, 5, 8], cap: 40 },
      { sec: 45, at: [2, 5, 8], cap: 40 },
    ],
    direksiyon: [
      { sec: 45, at: [10, 28, 60], cap: 700 },
      { sec: 45, at: [10, 28, 60], cap: 900 },
      { sec: 45, at: [10, 28, 60], cap: 900 },
    ],
  } as Record<string, Target[]>,
  /** Yüzen pazar: worth on buying, change per later stop, change per bad stop (0-1 stars). */
  goods: [
    { id: 'tuz', worth: 15, grow: 0, crack: 0 },
    { id: 'ipek', worth: 2, grow: 7, crack: 0 },
    { id: 'cam', worth: 32, grow: 0, crack: -14 },
  ],
  /** Karşılaşma: per meeting, per choice, the possible outcomes. Texts are in `texts.ts`. */
  meets: {
    kazazede: [[[70, 14, 0], [30, -10, 0]], [[100, 4, 0]]],
    hayalet: [[[55, 38, 0], [45, 0, -1]], [[100, 3, 0]]],
    kumarbaz: [[[45, 34, 0], [55, -18, 0]], [[50, 14, 0], [50, -5, 0]], [[100, 0, 0]]],
    tersane: [[[100, -8, 1]], [[80, 10, 0], [20, 0, 0]]],
    gecit: [[[65, 28, 0], [35, 0, -1]], [[100, 4, 0]]],
    denizkizi: [[[50, 30, 0], [50, -10, 0]], [[100, 6, 0]]],
    korsan: [[[50, 34, 0], [50, 0, -1]], [[100, -8, 0]], [[60, 0, 0], [40, -16, 0]]],
    marti: [[[60, 18, 0], [40, 0, 0]], [[100, 7, 0]]],
  } as Record<string, Outcome[][]>,
  /** Fish per region, common to rare: chance weight and first-catch bonus (tenths of a star's gold). */
  fish: [
    [
      { id: 'hamsi', w: 50, bonus: 20 },
      { id: 'istavrit', w: 30, bonus: 30 },
      { id: 'kalamar', w: 15, bonus: 60 },
      { id: 'kopekbaligi', w: 5, bonus: 150 },
    ],
    [
      { id: 'karides', w: 50, bonus: 20 },
      { id: 'balon', w: 30, bonus: 30 },
      { id: 'istakoz', w: 15, bonus: 60 },
      { id: 'balina', w: 5, bonus: 150 },
    ],
    [
      { id: 'istiridye', w: 50, bonus: 20 },
      { id: 'yengec', w: 30, bonus: 30 },
      { id: 'ahtapot', w: 15, bonus: 60 },
      { id: 'firtinabalinasi', w: 5, bonus: 150 },
    ],
  ],
};

export const PARTS: PartId[] = ['govde', 'yelken', 'ambar', 'durbun'];
export const REGION_COUNT = RULES.regions.length;
export const targetOf = (game: string, region: number): Target => RULES.targets[game][region - 1];
/** Puzzles that would take too long for a stop at their hardest level. */
const TOP_LEVEL: Record<string, number> = { zindan: 0, depo: 1, sifre: 1, direksiyon: 1 };
/** Level (0-2) a site game is played at in a region. */
export const gameLevel = (game: string, region: number) => Math.min(TOP_LEVEL[game] ?? 2, region - 1);
export const starsFor = (score: number, at: readonly number[]) => at.filter((x) => score >= x).length;
