import { H, W, type Rect } from '../minigolf/courses';

export { H, W, type Rect };
export type Point = [number, number];

export type ThemeId = 'bahce' | 'col' | 'buz' | 'lav' | 'uzay';

/** Turning arms around a hub. A negative period turns the other way. */
export interface Mill {
  x: number;
  y: number;
  len: number;
  arms: number;
  /** Seconds per full turn. */
  period: number;
  /** Start angle in turns (0-1). */
  phase?: number;
}

/** Block that slides from `r` to `r + d` and back. */
export interface Slider {
  r: Rect;
  d: Point;
  /** Seconds there and back. */
  period: number;
}

/** Hand-made holes on a 100 × 140 field, start at the bottom. */
export interface DeluxeCourse {
  name: string;
  theme: ThemeId;
  /** Strokes a good player needs. */
  par: number;
  start: Point;
  hole: Point;
  /** The hole itself drifts to `hole + d` and back. */
  roam?: { d: Point; period: number };
  walls?: Rect[];
  bumps?: [number, number, number][];
  sand?: Rect[];
  /** Water, lava or empty space: back to the old spot plus a penalty stroke. */
  water?: Rect[];
  ice?: Rect[];
  boost?: { r: Rect; d: Point }[];
  /** Ramps throw a fast enough ball into the air, in direction `d`. */
  ramps?: { r: Rect; d: Point }[];
  mills?: Mill[];
  sliders?: Slider[];
  /** Pairs of linked portals; the ball leaves the other one with the same speed. */
  portals?: [Point, Point][];
  /** Black holes: [x, y, reach]. They bend the path and swallow what comes too close. */
  wells?: [number, number, number][];
  gems: Point[];
  boxes: Point[];
}

/** Friendly holes. */
export const EASY: DeluxeCourse[] = [
  {
    name: 'Yel Değirmeni', theme: 'bahce', par: 2, start: [50, 126], hole: [50, 20],
    walls: [[0, 68, 25, 6], [75, 68, 25, 6]],
    mills: [{ x: 50, y: 71, len: 19, arms: 3, period: 6 }],
    gems: [[33, 50], [67, 50], [50, 40]], boxes: [[16, 88], [84, 88]],
  },
  {
    name: 'Işınlanma', theme: 'uzay', par: 2, start: [50, 126], hole: [50, 18],
    walls: [[0, 68, 100, 6]],
    portals: [[[22, 92], [78, 48]], [[78, 92], [22, 48]]],
    gems: [[22, 106], [66, 36], [34, 36]], boxes: [[50, 88], [50, 52]],
  },
  {
    name: 'Sürgülü Kapı', theme: 'col', par: 2, start: [50, 126], hole: [50, 20],
    walls: [[0, 64, 22, 6], [78, 64, 22, 6]],
    sliders: [{ r: [30, 64, 20, 6], d: [20, 0], period: 4 }],
    sand: [[10, 26, 22, 22], [68, 26, 22, 22]],
    gems: [[50, 82], [36, 48], [64, 48]], boxes: [[14, 82], [86, 82]],
  },
  {
    name: 'Büyük Atlayış', theme: 'lav', par: 2, start: [50, 128], hole: [50, 20],
    water: [[0, 54, 40, 22], [60, 54, 40, 22]],
    sliders: [{ r: [41, 62, 7, 5], d: [11, 0], period: 4 }],
    ramps: [{ r: [12, 82, 20, 9], d: [0, -1] }, { r: [68, 82, 20, 9], d: [0, -1] }],
    gems: [[22, 65], [78, 65], [50, 48]], boxes: [[22, 104], [78, 104]],
  },
  {
    name: 'Buz Pisti', theme: 'buz', par: 2, start: [50, 128], hole: [50, 22],
    ice: [[8, 40, 84, 68]],
    walls: [[36, 34, 28, 5]],
    bumps: [[26, 72, 6], [74, 72, 6], [50, 90, 5]],
    gems: [[50, 72], [14, 50], [86, 50]], boxes: [[12, 96], [88, 96]],
  },
];

/** Trickier holes. */
export const HARD: DeluxeCourse[] = [
  {
    name: 'Kara Delik', theme: 'uzay', par: 3, start: [50, 128], hole: [50, 16],
    wells: [[50, 72, 36]],
    walls: [[30, 34, 40, 5]],
    gems: [[22, 72], [78, 72], [50, 46]], boxes: [[10, 96], [90, 96]],
  },
  {
    name: 'Kaçak Delik', theme: 'bahce', par: 3, start: [50, 128], hole: [18, 24], roam: { d: [64, 0], period: 9 },
    walls: [[36, 84, 28, 6]],
    bumps: [[20, 62, 6], [50, 56, 7], [80, 62, 6]],
    gems: [[35, 58], [65, 58], [50, 38]], boxes: [[12, 92], [88, 92]],
  },
  {
    name: 'Lav Köprüsü', theme: 'lav', par: 3, start: [50, 126], hole: [50, 20],
    water: [[0, 50, 37, 36], [63, 50, 37, 36]],
    sliders: [{ r: [38, 74, 9, 4], d: [15, 0], period: 4 }, { r: [53, 56, 9, 4], d: [-15, 0], period: 5 }],
    walls: [[43, 34, 14, 4]],
    gems: [[50, 82], [50, 67], [14, 20]], boxes: [[84, 104], [86, 20]],
  },
  {
    name: 'Çifte Değirmen', theme: 'col', par: 3, start: [16, 128], hole: [84, 16],
    walls: [[0, 96, 8, 5], [49, 96, 51, 5], [0, 46, 51, 5], [92, 46, 8, 5]],
    mills: [{ x: 28, y: 98.5, len: 14.5, arms: 3, period: 5 }, { x: 72, y: 48.5, len: 14.5, arms: 3, period: -5 }],
    sand: [[62, 70, 30, 12]],
    gems: [[28, 74], [52, 72], [72, 26]], boxes: [[84, 118], [14, 24]],
  },
  {
    name: 'Portal Odaları', theme: 'uzay', par: 3, start: [50, 128], hole: [84, 16],
    walls: [[0, 90, 100, 5], [0, 44, 100, 5]],
    portals: [[[16, 108], [84, 78]], [[84, 108], [50, 78]], [[16, 66], [16, 28]]],
    bumps: [[50, 58, 5]],
    gems: [[84, 62], [34, 66], [50, 24]], boxes: [[50, 104], [34, 16]],
  },
  {
    name: 'Buzul Geçidi', theme: 'buz', par: 3, start: [18, 128], hole: [82, 16],
    ice: [[0, 34, 100, 74]],
    walls: [[0, 96, 58, 5], [42, 52, 58, 5]],
    water: [[88, 62, 12, 32], [0, 36, 12, 36]],
    gems: [[74, 90], [50, 76], [26, 48]], boxes: [[86, 122], [14, 18]],
  },
  {
    name: 'Yanardağ Adası', theme: 'lav', par: 3, start: [50, 130], hole: [50, 46],
    water: [[16, 20, 14, 62], [70, 20, 14, 62], [30, 68, 40, 14], [30, 20, 15, 11], [55, 20, 15, 11]],
    ramps: [{ r: [40, 90, 20, 9], d: [0, -1] }],
    bumps: [[7.5, 10, 4], [92.5, 10, 4]],
    gems: [[50, 75], [36, 40], [64, 40]], boxes: [[8, 60], [92, 60]],
  },
  {
    name: 'Dev Çark', theme: 'col', par: 3, start: [50, 130], hole: [50, 18],
    mills: [{ x: 50, y: 74, len: 32, arms: 2, period: 7 }],
    walls: [[28, 30, 44, 5], [28, 10, 5, 20]],
    boost: [{ r: [2, 58, 9, 32], d: [0, -1] }, { r: [89, 58, 9, 32], d: [0, -1] }],
    gems: [[30, 58], [70, 58], [86, 20]], boxes: [[14, 112], [86, 112]],
  },
  {
    name: 'Samanyolu', theme: 'uzay', par: 3, start: [14, 128], hole: [30, 18], roam: { d: [40, 0], period: 8 },
    wells: [[32, 82, 24], [70, 58, 24]],
    portals: [[[88, 118], [14, 42]]],
    bumps: [[50, 34, 5]],
    gems: [[52, 70], [14, 62], [88, 36]], boxes: [[60, 104], [90, 84]],
  },
];

/** Every hole, in a fixed order: the state stores indexes into this list. */
export const COURSES: DeluxeCourse[] = [...EASY, ...HARD];
