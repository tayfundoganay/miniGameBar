import { createRng } from '../../core/rng';

/**
 * Zindan: nine cards, one hero. Every step moves the hero onto a neighbouring
 * card and plays it. The cards behind slide along and a new one is dealt, so
 * where you step also decides what comes next. One life, monsters keep growing.
 */

export const SIDE = 3;
export const DURATION = 180;
export const LEVELS = [
  { hp: 14, grow: 13 },
  { hp: 12, grow: 10 },
  { hp: 10, grow: 8 },
];
const rules = (level: number) => LEVELS[level] ?? LEVELS[1];
/** Every this many cards a boss is dealt. */
export const BOSS_EVERY = 25;
export const FUSE = 3;

export type Kind = 'monster' | 'boss' | 'sword' | 'potion' | 'gold' | 'bomb';
export interface Card {
  /** Number in the deck. */
  id: number;
  kind: Kind;
  v: number;
  /** Bombs: steps until it blows up. */
  fuse?: number;
}

export interface Dungeon {
  /** Nine places; null is where the hero stands. */
  cards: (Card | null)[];
  hero: number;
  hp: number;
  max: number;
  sword: number;
  gold: number;
  steps: number;
  /** Cards dealt so far. */
  dealt: number;
  dead: boolean;
  /** What the last step did, for effects. */
  log: { text: string; good: boolean } | null;
  /** Places hit by a bomb in the last step. */
  blast: number[];
}

/** The i-th card of the deck; the same for everyone. */
export function cardAt(seed: number, i: number, level: number): Card {
  const rng = createRng((seed ^ Math.imul(i + 1, 0x9e3779b1)) >>> 0);
  const depth = Math.floor(i / rules(level).grow);
  const upTo = (n: number) => 1 + Math.floor(rng() * n);
  if (i > 0 && i % BOSS_EVERY === 0) return { id: i, kind: 'boss', v: 7 + depth * 2 };
  const roll = rng();
  if (roll < 0.47) return { id: i, kind: 'monster', v: 1 + Math.floor(depth * 0.7) + upTo(3) };
  if (roll < 0.64) return { id: i, kind: 'sword', v: 2 + Math.floor(depth * 0.7) + upTo(3) };
  if (roll < 0.77) return { id: i, kind: 'potion', v: 1 + upTo(4) };
  if (roll < 0.91) return { id: i, kind: 'gold', v: upTo(4) + Math.floor(depth / 2) };
  return { id: i, kind: 'bomb', v: 4 + depth, fuse: FUSE };
}

export function init(seed: number, level: number): Dungeon {
  const hp = rules(level).hp;
  const hero = 4;
  let k = 0;
  const cards = Array.from({ length: SIDE * SIDE }, (_, i) => (i === hero ? null : cardAt(seed, k++, level)));
  return { cards, hero, hp, max: hp, sword: 0, gold: 0, steps: 0, dealt: k, dead: false, log: null, blast: [] };
}

const xy = (i: number): [number, number] => [i % SIDE, Math.floor(i / SIDE)];
/** Neighbour of `i` in a direction, or -1 outside the board. */
export function beside(i: number, dx: number, dy: number): number {
  const [x, y] = xy(i);
  const nx = x + dx;
  const ny = y + dy;
  return nx < 0 || ny < 0 || nx >= SIDE || ny >= SIDE ? -1 : ny * SIDE + nx;
}
export const near = (i: number) => [beside(i, 0, -1), beside(i, 0, 1), beside(i, -1, 0), beside(i, 1, 0)].filter((j) => j >= 0);

/** Gold a beaten monster leaves. */
export const loot = (c: Card) => (c.kind === 'boss' ? c.v * 2 : c.v);

/** Health lost by stepping onto a card right now. */
export const harm = (d: Pick<Dungeon, 'sword'>, c: Card) => (c.kind === 'monster' || c.kind === 'boss' ? Math.max(0, c.v - d.sword) : c.kind === 'bomb' ? c.v : 0);

/** Moves the hero to the neighbouring place `to`; null when that is not a neighbour. */
export function step(d: Dungeon, to: number, seed: number, level: number): Dungeon | null {
  const c = d.cards[to];
  if (d.dead || !c || !near(d.hero).includes(to)) return null;
  const n: Dungeon = { ...d, cards: d.cards.slice(), steps: d.steps + 1, blast: [], log: null };
  const hurt = harm(d, c);
  n.hp -= hurt;
  if (c.kind === 'monster' || c.kind === 'boss') {
    n.sword = Math.max(0, d.sword - c.v);
    n.gold += loot(c);
    n.log = { text: hurt ? `−${hurt} can · +${loot(c)} altın` : `+${loot(c)} altın`, good: !hurt };
  } else if (c.kind === 'sword') {
    n.sword = Math.max(d.sword, c.v);
    n.log = { text: c.v > d.sword ? `Kılıç ${c.v}` : 'Elindeki kılıç daha iyi', good: c.v > d.sword };
  } else if (c.kind === 'potion') {
    n.hp = Math.min(n.max, d.hp + c.v);
    n.log = { text: `+${n.hp - d.hp} can`, good: true };
  } else if (c.kind === 'gold') {
    n.gold += c.v;
    n.log = { text: `+${c.v} altın`, good: true };
  } else n.log = { text: `Bombaya bastın! −${hurt} can`, good: false };

  // The cards behind the hero slide along; the new one comes in at the end of the line.
  const [fx, fy] = xy(d.hero);
  const [tx, ty] = xy(to);
  n.cards[to] = null;
  n.hero = to;
  let hole = d.hero;
  for (;;) {
    const back = beside(hole, fx - tx, fy - ty);
    if (back < 0) break;
    n.cards[hole] = n.cards[back];
    hole = back;
  }
  const fresh = n.dealt;
  n.cards[hole] = cardAt(seed, fresh, level);
  n.dealt++;

  // Fuses burn; the card dealt just now waits a step.
  const boom: number[] = [];
  n.cards = n.cards.map((x, i) => {
    if (x?.kind !== 'bomb' || x.id === fresh) return x;
    if (x.fuse! <= 1) boom.push(i);
    return { ...x, fuse: x.fuse! - 1 };
  });
  for (const b of boom) {
    const v = n.cards[b]?.v ?? 0;
    n.blast.push(b);
    for (const j of near(b)) {
      n.blast.push(j);
      if (j === n.hero) {
        n.hp -= v;
        n.log = { text: `Patlama! −${v} can`, good: false };
        continue;
      }
      const x = n.cards[j];
      if (x?.kind !== 'monster' && x?.kind !== 'boss') continue;
      if (x.v > v) n.cards[j] = { ...x, v: x.v - v };
      else {
        // What a bomb kills turns into its gold.
        n.cards[j] = { id: x.id, kind: 'gold', v: loot(x) };
      }
    }
    n.cards[b] = cardAt(seed, n.dealt, level);
    n.dealt++;
  }
  if (n.hp <= 0) {
    n.hp = 0;
    n.dead = true;
  }
  return n;
}
