/**
 * Small JSON deltas between two versions of the room state.
 *
 * The host used to broadcast the whole room state on every change. In a
 * drawing round that is the whole drawing again for every new line piece, and
 * in fast games it is the full board several times a second. Instead the host
 * now sends only what changed since its previous broadcast.
 *
 * States are immutable and share unchanged parts, so comparing references is
 * enough to skip untouched branches. Arrays that only grew at the end (drawing
 * strokes, chat lines, history) become an "append" operation.
 */

export type Path = (string | number)[];

/** set a value / delete an object key / append items to an array. */
export type DeltaOp = [path: Path, op: 's', value: unknown] | [path: Path, op: 'd'] | [path: Path, op: 'a', items: unknown[]];

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** JSON turns `undefined` inside arrays into null; do the same so both sides agree. */
const wire = (v: unknown) => (v === undefined ? null : v);

function diffInto(a: unknown, b: unknown, path: Path, ops: DeltaOp[]): void {
  if (a === b) return;
  if (Array.isArray(a) && Array.isArray(b)) {
    if (b.length < a.length) {
      ops.push([path, 's', b]);
      return;
    }
    let changed = 0;
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) changed++;
    // Mostly rewritten (e.g. a reshuffled list): one set is shorter than many small ops.
    if (changed > 8 && changed > a.length / 2) {
      ops.push([path, 's', b]);
      return;
    }
    for (let i = 0; i < a.length; i++) {
      if (a[i] !== b[i]) diffInto(a[i], b[i], [...path, i], ops);
    }
    if (b.length > a.length) ops.push([path, 'a', b.slice(a.length).map(wire)]);
    return;
  }
  if (isObj(a) && isObj(b)) {
    for (const k of Object.keys(b)) {
      const bv = b[k];
      if (bv === undefined) {
        if (a[k] !== undefined) ops.push([[...path, k], 'd']);
      } else if (a[k] !== bv) {
        diffInto(a[k], bv, [...path, k], ops);
      }
    }
    for (const k of Object.keys(a)) {
      if (a[k] !== undefined && !(k in b)) ops.push([[...path, k], 'd']);
    }
    return;
  }
  if (b === undefined) {
    ops.push([path, 'd']);
    return;
  }
  // Primitives, or the type changed (object <-> array <-> primitive).
  ops.push([path, 's', b]);
}

/** Operations that turn `a` into `b`. Empty when nothing changed. */
export function diff(a: unknown, b: unknown): DeltaOp[] {
  const ops: DeltaOp[] = [];
  diffInto(a, b, [], ops);
  return ops;
}

/** Copy-on-write update of `root` at `path`; untouched branches keep their identity. */
function update(root: unknown, path: Path, i: number, fn: (v: unknown) => unknown): unknown {
  if (i === path.length) return fn(root);
  const key = path[i];
  if (Array.isArray(root)) {
    const copy = root.slice();
    copy[key as number] = update(root[key as number], path, i + 1, fn);
    return copy;
  }
  const obj = isObj(root) ? root : {};
  return { ...obj, [key]: update(obj[key as string], path, i + 1, fn) };
}

function removeKey(root: unknown, path: Path): unknown {
  if (!path.length) return undefined;
  const parent = path.slice(0, -1);
  const key = path[path.length - 1];
  return update(root, parent, 0, (p) => {
    if (Array.isArray(p)) {
      const copy = p.slice();
      copy[key as number] = null;
      return copy;
    }
    if (!isObj(p)) return p;
    const { [key as string]: _drop, ...rest } = p;
    return rest;
  });
}

/** Applies `ops` (from `diff`) to `base` without changing it. Throws on malformed input. */
export function patch<T>(base: T, ops: DeltaOp[]): T {
  let out: unknown = base;
  for (const op of ops) {
    if (!Array.isArray(op) || !Array.isArray(op[0])) throw new Error('bad delta');
    const [path, kind] = op;
    if (kind === 's') out = update(out, path, 0, () => op[2]);
    else if (kind === 'd') out = removeKey(out, path);
    else if (kind === 'a') {
      const items = op[2];
      if (!Array.isArray(items)) throw new Error('bad delta');
      out = update(out, path, 0, (arr) => {
        if (!Array.isArray(arr)) throw new Error('bad delta');
        return [...arr, ...items];
      });
    } else throw new Error('bad delta');
  }
  return out as T;
}
