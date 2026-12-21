/** Hand-made mini golf holes on a 100 × 140 field. Rectangles are [x, y, width, height]. */
export type Rect = [number, number, number, number];

export interface Course {
  name: string;
  /** Strokes a good player needs. */
  par: number;
  start: [number, number];
  hole: [number, number];
  walls?: Rect[];
  /** Round posts that bounce the ball: [x, y, radius]. */
  bumps?: [number, number, number][];
  sand?: Rect[];
  water?: Rect[];
  /** Speed strips: rectangle plus the direction they push. */
  boost?: { r: Rect; d: [number, number] }[];
}

export const W = 100;
export const H = 140;

/** Friendly holes. */
export const EASY: Course[] = [
  { name: 'Köşeden Dolan', par: 2, start: [50, 125], hole: [50, 20], walls: [[30, 62, 40, 6]] },
  { name: 'Kumsal', par: 2, start: [50, 125], hole: [50, 25], sand: [[22, 48, 56, 26]] },
  { name: 'Kapı', par: 2, start: [22, 125], hole: [75, 20], walls: [[0, 72, 38, 6], [62, 72, 38, 6]] },
  { name: 'Gölet', par: 2, start: [50, 125], hole: [50, 25], water: [[28, 55, 44, 24]] },
  { name: 'Langırt', par: 2, start: [50, 125], hole: [50, 18], bumps: [[28, 82, 6], [50, 66, 7], [72, 82, 6], [34, 42, 5], [66, 42, 5]] },
  { name: 'Hızlı Şerit', par: 2, start: [80, 125], hole: [20, 20], walls: [[48, 40, 5, 100]], boost: [{ r: [66, 60, 20, 26], d: [0, -1] }] },
];

/** Trickier holes. */
export const HARD: Course[] = [
  { name: 'Zikzak', par: 3, start: [20, 126], hole: [80, 16], walls: [[0, 92, 66, 6], [34, 48, 66, 6]] },
  { name: 'Kale', par: 3, start: [50, 125], hole: [50, 42], walls: [[30, 26, 5, 36], [65, 26, 5, 36], [30, 57, 40, 5]] },
  { name: 'Köprü', par: 3, start: [50, 125], hole: [50, 32], water: [[0, 56, 42, 24], [58, 56, 42, 24]], sand: [[30, 38, 40, 8]] },
  { name: 'Uzun Viraj', par: 3, start: [86, 125], hole: [14, 122], walls: [[26, 34, 48, 106]], bumps: [[50, 17, 5]] },
  { name: 'Ada', par: 3, start: [18, 125], hole: [52, 42], water: [[24, 22, 20, 52], [60, 22, 20, 52], [44, 22, 16, 10]], sand: [[44, 74, 16, 8]] },
  { name: 'Salyangoz', par: 3, start: [50, 128], hole: [50, 66], walls: [[20, 34, 60, 5], [20, 34, 5, 72], [20, 101, 60, 5], [75, 58, 5, 48]] },
  { name: 'Akıntı', par: 3, start: [50, 125], hole: [50, 20], boost: [{ r: [16, 66, 66, 20], d: [1, 0] }], water: [[84, 40, 16, 26]], bumps: [[50, 42, 6]] },
  { name: 'Tampon Ormanı', par: 3, start: [14, 126], hole: [86, 16], bumps: [[30, 100, 6], [56, 104, 6], [82, 98, 6], [18, 74, 6], [44, 78, 6], [70, 72, 6], [32, 50, 6], [58, 52, 6], [84, 46, 6], [66, 24, 6]] },
];

/** Every hole, in a fixed order: the state stores indexes into this list. */
export const COURSES: Course[] = [...EASY, ...HARD];
