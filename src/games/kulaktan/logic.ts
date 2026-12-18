import { shuffle, type Rng } from '../../core/rng';
import { rankByScore } from '../../core/ranking';
import { cleanText } from '../../core/text';
import type { GameResult, PlayerId } from '../../core/types';

/**
 * Kulaktan Kulağa Çizim: everyone writes a sentence. The next player draws it,
 * the next describes the drawing in words, the next draws that... Each chain
 * passes through every player. At the end the chains are shown one by one
 * and players hand out likes to the funniest steps.
 *
 * Chains live on the host only (`chains`); each player gets just the previous
 * step of the chain they work on through `privateView`. Only the chain being
 * shown is in the shared state, so broadcasts stay small.
 */

export const MIN_PLAYERS = 3;
/** Drawing board: 0..SW by 0..SH. */
export const SW = 400;
export const SH = 300;
export const COLORS = ['#1b1b1f', '#e53935', '#fb8c00', '#fdd835', '#43a047', '#1e88e5', '#8e24aa', '#6d4c41', '#ffffff'];
export const SIZES = [3, 7, 16];
export const MAX_POINTS = 8000;
export const MAX_STROKES = 300;
export const MAX_TEXT = 80;
export const SHOW_BASE_MS = 6_000;
export const SHOW_STEP_MS = 5_000;

export const LEVELS = [
  { maxSteps: 5, writeMs: 50_000, drawMs: 90_000 },
  { maxSteps: 8, writeMs: 40_000, drawMs: 75_000 },
  { maxSteps: 8, writeMs: 30_000, drawMs: 55_000 },
];

export const PROMPTS = [
  'Uzaylı bir kedi pazarda domates satıyor',
  'Dedem paraşütle düğüne iniyor',
  'Penguenler plajda voleybol oynuyor',
  'Bir dinozor dolmuşa binmeye çalışıyor',
  'Robot aşçı börek yakıyor',
  'Balina otobüs durağında bekliyor',
  'Kardan adam saunada terliyor',
  'Tavuk astronot ayda yumurtluyor',
];

export interface Stroke {
  c: number;
  w: number;
  p: number[];
}

export interface Entry {
  by: PlayerId;
  kind: 'text' | 'draw';
  text?: string;
  strokes?: Stroke[];
}

export type Phase = 'step' | 'show' | 'over';

export interface KulaktanState {
  level: number;
  order: PlayerId[];
  gone: PlayerId[];
  steps: number;
  step: number;
  phase: Phase;
  phaseEnd: number;
  /** Host-only chains. Null in the public copy. */
  chains: Entry[][] | null;
  /** Players who finished the current step. */
  done: PlayerId[];
  /** Chain being shown (shared during the show). */
  showIndex: number;
  show: Entry[] | null;
  /** Likes on the shown chain: entry index -> players. */
  likes: Record<number, PlayerId[]>;
  scores: Record<PlayerId, number>;
}

export type KulaktanAction = { t: 'text'; text: string } | { t: 'draw'; strokes: Stroke[] } | { t: 'done' } | { t: 'like'; i: number };

const levelOf = (l: number) => LEVELS[l] ?? LEVELS[1];
export const active = (s: KulaktanState) => s.order.filter((p) => !s.gone.includes(p));
export const kindOf = (step: number): 'text' | 'draw' => (step % 2 === 0 ? 'text' : 'draw');
/** Which chain a seat works on at a step. */
export const chainFor = (n: number, seat: number, step: number) => (((seat - step) % n) + n) % n;
const stepMs = (s: KulaktanState) => (kindOf(s.step) === 'text' ? levelOf(s.level).writeMs : levelOf(s.level).drawMs);

export function init(players: PlayerId[], rng: Rng, level: number, now = 0): KulaktanState {
  const lvl = Math.max(0, Math.min(2, level | 0));
  const order = shuffle(rng, players);
  const steps = Math.max(3, Math.min(order.length, levelOf(lvl).maxSteps));
  const s: KulaktanState = {
    level: lvl,
    order,
    gone: [],
    steps,
    step: 0,
    phase: 'step',
    phaseEnd: 0,
    chains: order.map(() => []),
    done: [],
    showIndex: -1,
    show: null,
    likes: {},
    scores: Object.fromEntries(players.map((p) => [p, 0])),
  };
  return { ...s, phaseEnd: now ? now + stepMs(s) : 0 };
}

/** Accepts a drawing within the limits, rounding points onto the board. */
export function cleanStrokes(input: unknown): Stroke[] | null {
  if (!Array.isArray(input) || input.length > MAX_STROKES) return null;
  let total = 0;
  const out: Stroke[] = [];
  for (const st of input) {
    if (!st || !Array.isArray(st.p) || st.p.length < 2 || st.p.length % 2) return null;
    const c = Number(st.c);
    const w = Number(st.w);
    if (!Number.isInteger(c) || c < 0 || c >= COLORS.length || !Number.isInteger(w) || w < 0 || w >= SIZES.length) return null;
    total += st.p.length;
    if (total > MAX_POINTS) return null;
    const p = st.p.map((v: unknown, i: number) => Math.max(0, Math.min(i % 2 ? SH : SW, Math.round(Number(v) || 0))));
    out.push({ c, w, p });
  }
  return out;
}

/** The entry `id` is writing at the current step (creating an empty one). */
function slot(s: KulaktanState, id: PlayerId): { chain: number; entry: Entry | undefined } {
  const n = s.order.length;
  const chain = chainFor(n, s.order.indexOf(id), s.step);
  return { chain, entry: s.chains?.[chain]?.[s.step] };
}

function put(s: KulaktanState, id: PlayerId, entry: Entry): KulaktanState {
  const { chain } = slot(s, id);
  const chains = s.chains!.map((c) => c.slice());
  chains[chain][s.step] = entry;
  return { ...s, chains };
}

function finishStep(s: KulaktanState, now: number): KulaktanState {
  // Fill in empty steps so every chain has an entry at this step.
  const chains = (s.chains ?? s.order.map(() => [])).map((c) => c.slice());
  s.order.forEach((id, seat) => {
    const chain = chainFor(s.order.length, seat, s.step);
    if (!chains[chain][s.step]) chains[chain][s.step] = { by: id, kind: kindOf(s.step), ...(kindOf(s.step) === 'text' ? { text: '' } : { strokes: [] }) };
  });
  const next = { ...s, chains, done: [] };
  if (s.step + 1 < s.steps) {
    const ns = { ...next, step: s.step + 1 };
    return { ...ns, phaseEnd: now + stepMs(ns) };
  }
  return startShow(next, 0, now);
}

function startShow(s: KulaktanState, index: number, now: number): KulaktanState {
  if (!s.chains || index >= s.chains.length) return { ...s, phase: 'over', phaseEnd: 0, show: null };
  const show = s.chains[index];
  return { ...s, phase: 'show', showIndex: index, show, likes: {}, phaseEnd: now + SHOW_BASE_MS + SHOW_STEP_MS * show.length };
}

function settleLikes(s: KulaktanState): Record<PlayerId, number> {
  const scores = { ...s.scores };
  for (const [i, who] of Object.entries(s.likes)) {
    const by = s.show?.[Number(i)]?.by;
    if (by && scores[by] !== undefined) scores[by] += who.length;
  }
  return scores;
}

export function act(s: KulaktanState, by: PlayerId, a: KulaktanAction, now = 0): KulaktanState | null {
  if (!a || !active(s).includes(by)) return null;
  if (a.t === 'like') {
    if (s.phase !== 'show' || !s.show) return null;
    const i = a.i;
    const e = s.show[i];
    if (!Number.isInteger(i) || !e || e.by === by) return null;
    // One like per player per chain: moving it is fine.
    const likes: Record<number, PlayerId[]> = {};
    for (const [k, who] of Object.entries(s.likes)) likes[Number(k)] = who.filter((p) => p !== by);
    likes[i] = [...(likes[i] ?? []), by];
    return { ...s, likes };
  }
  if (s.phase !== 'step' || !s.chains) return null;
  const kind = kindOf(s.step);
  if (a.t === 'text') {
    if (kind !== 'text') return null;
    const text = cleanText(a.text, MAX_TEXT);
    if (!text) return null;
    const next = put(s, by, { by, kind, text });
    const done = s.done.includes(by) ? s.done : [...s.done, by];
    return active(s).every((p) => done.includes(p)) ? finishStep({ ...next, done }, now) : { ...next, done };
  }
  if (a.t === 'draw') {
    if (kind !== 'draw' || s.done.includes(by)) return null;
    const strokes = cleanStrokes(a.strokes);
    return strokes ? put(s, by, { by, kind, strokes }) : null;
  }
  if (a.t === 'done') {
    if (kind !== 'draw' || s.done.includes(by)) return null;
    const done = [...s.done, by];
    const next = slot(s, by).entry ? s : put(s, by, { by, kind, strokes: [] });
    return active(s).every((p) => done.includes(p)) ? finishStep({ ...next, done }, now) : { ...next, done };
  }
  return null;
}

export function tick(s: KulaktanState, now: number): KulaktanState {
  if (s.phase === 'over') return s;
  if (s.phaseEnd === 0) return { ...s, phaseEnd: now + (s.phase === 'step' ? stepMs(s) : SHOW_BASE_MS + SHOW_STEP_MS * (s.show?.length ?? 0)) };
  if (now < s.phaseEnd) return s;
  if (s.phase === 'step') return finishStep(s, now);
  return startShow({ ...s, scores: settleLikes(s) }, s.showIndex + 1, now);
}

export function drop(s: KulaktanState, id: PlayerId, now: number): KulaktanState {
  if (s.gone.includes(id) || !s.order.includes(id)) return s;
  const next: KulaktanState = { ...s, gone: [...s.gone, id], done: s.done.filter((p) => p !== id) };
  if (next.phase === 'over') return next;
  if (active(next).length < 2) return { ...next, phase: 'over', phaseEnd: 0, scores: next.phase === 'show' ? settleLikes(next) : next.scores };
  if (next.phase === 'step' && active(next).every((p) => next.done.includes(p))) return finishStep(next, now);
  return next;
}

export function result(s: KulaktanState): GameResult | null {
  if (s.phase !== 'over') return null;
  return rankByScore(active(s), s.scores, s.gone, 'En çok beğeni toplayan kazandı');
}

export interface KulaktanPrivate {
  kind: 'text' | 'draw';
  /** What to draw or describe (null on the first step). */
  prev: Entry | null;
  /** Your own entry so far, so a reload keeps it. */
  mine: Entry | null;
  prompt: string;
}

export function publicView(s: KulaktanState): KulaktanState {
  return { ...s, chains: null };
}

export function privateView(s: KulaktanState, id: PlayerId): KulaktanPrivate | null {
  if (s.phase !== 'step' || !s.chains || !s.order.includes(id)) return null;
  const seat = s.order.indexOf(id);
  const chain = chainFor(s.order.length, seat, s.step);
  return {
    kind: kindOf(s.step),
    prev: s.step > 0 ? (s.chains[chain][s.step - 1] ?? null) : null,
    mine: s.chains[chain][s.step] ?? null,
    prompt: PROMPTS[(seat * 3 + s.order.length + s.level) % PROMPTS.length],
  };
}

/**
 * The chains left with the old host. While writing and drawing the chains
 * start over from the first sentence; during the show the game ends with the
 * likes so far.
 */
export function restore(pub: KulaktanState): KulaktanState {
  if (pub.chains !== null) return pub;
  if (pub.phase === 'show') return { ...pub, chains: [], phase: 'over', phaseEnd: 0, scores: settleLikes(pub) };
  if (pub.phase === 'over') return { ...pub, chains: [] };
  return { ...pub, chains: pub.order.map(() => []), step: 0, done: [], phaseEnd: 0 };
}
