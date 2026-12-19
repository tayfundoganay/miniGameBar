import { H, W, type Pt, type Task } from './logic';

/** Shared drawing of a Göz Kararı task (also used by Göz Kararı Takım Savaşı). */

function arcPath(t: Extract<Task, { kind: 'center' }>): string {
  const a0 = (t.from * Math.PI) / 180;
  const a1 = ((t.from + t.sweep) * Math.PI) / 180;
  const p0 = { x: t.c.x + Math.cos(a0) * t.r, y: t.c.y + Math.sin(a0) * t.r };
  const p1 = { x: t.c.x + Math.cos(a1) * t.r, y: t.c.y + Math.sin(a1) * t.r };
  return `M ${p0.x} ${p0.y} A ${t.r} ${t.r} 0 ${t.sweep > 180 ? 1 : 0} 1 ${p1.x} ${p1.y}`;
}

export const strokePath = (s: Pt[]) => s.map((p, i) => `${i ? 'L' : 'M'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');

const Seg = ({ a, b }: { a: Pt; b: Pt }) => (
  <g>
    <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} class="gk-ink" />
    <circle cx={a.x} cy={a.y} r={0.9} class="gk-dot" />
    <circle cx={b.x} cy={b.y} r={0.9} class="gk-dot" />
  </g>
);

/** `flashOn`: the flashed dot of a memory task is still visible. */
export function Figure({ t, flashOn = false }: { t: Task; flashOn?: boolean }) {
  switch (t.kind) {
    case 'half':
    case 'third':
    case 'square':
      return <Seg a={t.a} b={t.b} />;
    case 'frac':
      return (
        <g>
          <Seg a={t.a} b={t.b} />
          <text x={t.a.x} y={t.a.y - 4} class="gk-label big" text-anchor="middle">
            {t.num}/{t.den}
          </text>
        </g>
      );
    case 'center':
      return <path d={arcPath(t)} class="gk-ink" fill="none" />;
    case 'angle': {
      const b = (t.base * Math.PI) / 180;
      return (
        <g>
          <line x1={t.o.x} y1={t.o.y} x2={t.o.x + Math.cos(b) * 30} y2={t.o.y + Math.sin(b) * 30} class="gk-ink" />
          <circle cx={t.o.x} cy={t.o.y} r={1} class="gk-dot" />
          <text x={t.o.x} y={t.o.y + 8} class="gk-label" text-anchor="middle">
            {t.deg}°
          </text>
        </g>
      );
    }
    case 'copy':
      return (
        <g>
          <line x1={t.a.x} y1={t.a.y} x2={t.b.x} y2={t.b.y} class="gk-ink" />
          <line
            x1={t.start.x}
            y1={t.start.y}
            x2={t.vertical ? t.start.x : W - 2}
            y2={t.vertical ? H - 2 : t.start.y}
            class="gk-guide"
          />
          <circle cx={t.start.x} cy={t.start.y} r={1} class="gk-dot" />
        </g>
      );
    case 'centroid':
      return <polygon points={t.p.map((p) => `${p.x},${p.y}`).join(' ')} class="gk-ink" fill="#1d17300d" stroke-linejoin="round" />;
    case 'mirror': {
      const u = { x: Math.cos((t.ang * Math.PI) / 180), y: Math.sin((t.ang * Math.PI) / 180) };
      return (
        <g>
          <line x1={t.m.x - u.x * 120} y1={t.m.y - u.y * 120} x2={t.m.x + u.x * 120} y2={t.m.y + u.y * 120} class="gk-mirror" />
          <circle cx={t.p.x} cy={t.p.y} r={1.3} class="gk-dot" />
        </g>
      );
    }
    case 'flash':
      return flashOn ? <circle cx={t.p.x} cy={t.p.y} r={1.6} class="gk-flash" /> : null;
    case 'straight':
      return (
        <g>
          <circle cx={t.a.x} cy={t.a.y} r={1.3} class="gk-dot" />
          <circle cx={t.b.x} cy={t.b.y} r={1.3} class="gk-dot" />
        </g>
      );
    default:
      return null;
  }
}
