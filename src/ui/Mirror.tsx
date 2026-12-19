import { h, type VNode } from 'preact';
import type { MirrorNode } from '../core/mirror';

function draw(n: MirrorNode, key: number): VNode | string {
  if (typeof n === 'string') return n;
  const props: Record<string, unknown> = { key };
  if (n.c) props.class = n.c;
  if (n.s) props.style = n.s;
  if (n.d) props.disabled = true;
  if (n.t === 'button') props.type = 'button';
  return h(n.t, props, ...(n.k ?? []).map(draw));
}

/** Draws a cleaned frame (see `core/mirror.ts`); it cannot be clicked or focused. */
export function Mirror({ frame }: { frame: MirrorNode[] }) {
  return (
    <div class="mirror-view" inert aria-hidden="true">
      {frame.map(draw)}
    </div>
  );
}
