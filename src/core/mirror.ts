/**
 * Live screen mirroring for spectators: a player's page turns the DOM of a game
 * view into a small plain tree (`capture`), sends it to the room, and the
 * watchers draw it again (`ui/Mirror.tsx`). Frames come from other players, so
 * a received tree is rebuilt with `clean` before use: only plain layout tags,
 * class names and harmless inline styles survive (no HTML, links, images or
 * handlers), within size limits.
 */

/** A text node, or an element: tag, class, inline style, disabled, children. */
export type MirrorNode = string | { t: string; c?: string; s?: string; d?: 1; k?: MirrorNode[] };

/** Tags a frame may contain. Everything else (scripts, links, images, inputs, svg…) is left out. */
export const MIRROR_TAGS = new Set([
  'div', 'span', 'p', 'b', 'i', 'em', 'strong', 'small', 'kbd', 'button', 'ul', 'ol', 'li',
  'h1', 'h2', 'h3', 'h4', 'section', 'header', 'footer', 'label', 'br',
]);

export const MIRROR_MAX_NODES = 1_500;
export const MIRROR_MAX_DEPTH = 40;
export const MIRROR_MAX_TEXT = 300;
const MAX_CLASS = 300;
const MAX_STYLE = 500;

const CLASS_OK = /^[\w\- ]*$/;
/** Inline styles that could load something or run code are dropped. */
const STYLE_BAD = /url\s*\(|expression|@import|\\|javascript:|image-set|<|>/i;

const cleanClass = (v: unknown): string | undefined =>
  typeof v === 'string' && v && v.length <= MAX_CLASS && CLASS_OK.test(v) ? v.trim().replace(/\s+/g, ' ') || undefined : undefined;

const cleanStyle = (v: unknown): string | undefined =>
  typeof v === 'string' && v && v.length <= MAX_STYLE && !STYLE_BAD.test(v) ? v : undefined;

/** The part of a DOM node `capture` reads (so tests can pass a plain object). */
export interface DomLike {
  nodeType: number;
  textContent: string | null;
  tagName?: string;
  childNodes?: ArrayLike<DomLike>;
  getAttribute?(name: string): string | null;
  hasAttribute?(name: string): boolean;
}

/** Turns the children of a DOM element into a frame. */
export function capture(root: DomLike): MirrorNode[] {
  const budget = { left: MIRROR_MAX_NODES };
  return children(root, 0, budget, (n, depth) => captureNode(n, depth, budget));
}

function children<T>(parent: { childNodes?: ArrayLike<T> } | { k?: T[] }, depth: number, budget: { left: number }, one: (n: T, depth: number) => MirrorNode | null): MirrorNode[] {
  const list = 'childNodes' in parent ? parent.childNodes : 'k' in parent ? parent.k : undefined;
  const out: MirrorNode[] = [];
  if (!list || depth >= MIRROR_MAX_DEPTH) return out;
  for (let i = 0; i < list.length && budget.left > 0; i++) {
    const n = one(list[i], depth + 1);
    if (n !== null && n !== '') out.push(n);
  }
  return out;
}

function captureNode(n: DomLike, depth: number, budget: { left: number }): MirrorNode | null {
  if (n.nodeType === 3) {
    budget.left -= 1;
    return (n.textContent ?? '').slice(0, MIRROR_MAX_TEXT);
  }
  if (n.nodeType !== 1 || !n.tagName) return null;
  const t = n.tagName.toLowerCase();
  if (!MIRROR_TAGS.has(t)) return null;
  budget.left -= 1;
  const node: Exclude<MirrorNode, string> = { t };
  const c = cleanClass(n.getAttribute?.('class'));
  const s = cleanStyle(n.getAttribute?.('style'));
  if (c) node.c = c;
  if (s) node.s = s;
  if (n.hasAttribute?.('disabled')) node.d = 1;
  const k = children(n, depth, budget, (x, d) => captureNode(x, d, budget));
  if (k.length) node.k = k;
  return node;
}

/** Rebuilds a received frame with only allowed content; null if it is not a frame. */
export function clean(raw: unknown): MirrorNode[] | null {
  if (!Array.isArray(raw)) return null;
  const budget = { left: MIRROR_MAX_NODES };
  return children({ k: raw }, 0, budget, (n, depth) => cleanNode(n, depth, budget));
}

function cleanNode(n: unknown, depth: number, budget: { left: number }): MirrorNode | null {
  if (typeof n === 'string') {
    budget.left -= 1;
    return n.slice(0, MIRROR_MAX_TEXT);
  }
  if (!n || typeof n !== 'object' || Array.isArray(n)) return null;
  const o = n as Record<string, unknown>;
  if (typeof o.t !== 'string' || !MIRROR_TAGS.has(o.t)) return null;
  budget.left -= 1;
  const node: Exclude<MirrorNode, string> = { t: o.t };
  const c = cleanClass(o.c);
  const s = cleanStyle(o.s);
  if (c) node.c = c;
  if (s) node.s = s;
  if (o.d === 1) node.d = 1;
  if (Array.isArray(o.k)) {
    const k = children({ k: o.k as unknown[] }, depth, budget, (x, d) => cleanNode(x, d, budget));
    if (k.length) node.k = k;
  }
  return node;
}
