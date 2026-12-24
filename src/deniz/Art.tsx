import type { PartId } from './rules';
import type { MapNode, Trip } from './engine';
import { STOPS } from './texts';

/** The player's ship: every part changes how it looks. */
export function Ship({ parts }: { parts: Record<PartId, number> }) {
  const { govde, yelken, ambar, durbun } = parts;
  const w = 62 + govde * 13;
  const cx = 160;
  return (
    <g class="dz-ship">
      {yelken >= 2 && (
        <>
          <rect x={cx - 34} y={34} width={3} height={62} fill="#6b4226" />
          <path d={`M${cx - 36} 40 Q${cx - 62} 62 ${cx - 36} 84 Z`} fill="#ffd9c2" />
          <path d={`M${cx - 29} 42 Q${cx - 8} 62 ${cx - 29} 82 Z`} fill="#fff4e2" />
        </>
      )}
      <rect x={cx} y={yelken ? 14 : 34} width={3.5} height={yelken ? 84 : 64} fill="#7a4c2b" />
      {yelken ? (
        <>
          <path d={`M${cx + 5} 22 Q${cx + 50} 54 ${cx + 5} 84 Z`} fill="#fff4e2" />
          <path d={`M${cx - 2} 30 Q${cx - 24} 56 ${cx - 2} 82 Z`} fill="#ffe3cf" />
        </>
      ) : (
        <path d={`M${cx + 5} 40 Q${cx + 34} 62 ${cx + 5} 84 Z`} fill="#e9dcc4" />
      )}
      <path d={`M${cx + 3} ${yelken ? 14 : 34} l14 5 l-14 5 Z`} fill="var(--accent)" />
      {durbun >= 1 && <rect x={cx - 6} y={yelken ? 24 : 42} width={15} height={7} rx={2} fill="#5a3820" />}
      {durbun >= 2 && <circle cx={cx + 1.5} cy={yelken ? 20 : 38} r={durbun >= 3 ? 6 : 4} fill="#ffe28a" class="dz-lantern" />}
      {yelken >= 3 && <path d={`M${cx + 5} 44 Q${cx + 32} 54 ${cx + 5} 64 Z`} fill="var(--accent)" />}
      {Array.from({ length: ambar * 2 }, (_, i) => (
        <rect key={i} x={cx - 28 + (i % 2) * 11} y={87 - Math.floor(i / 2) * 10} width={10} height={10} rx={1.5} fill="#c98a4b" stroke="#7a4c2b" />
      ))}
      <path d={`M${cx - w} 96 H${cx + w} L${cx + w - 16} 122 Q${cx} 130 ${cx - w + 18} 122 Z`} fill={['#a5623a', '#a5623a', '#8c3f3a', '#3f4f7a'][govde]} />
      <path d={`M${cx - w} 96 H${cx + w} l-3 6 H${cx - w + 4} Z`} fill={govde ? 'var(--accent2)' : '#c98a4b'} />
      {Array.from({ length: 1 + govde }, (_, i) => (
        <circle key={i} cx={cx - 22 + i * 22} cy={111} r={4} fill="#2a1a12" stroke="#ffc93c" />
      ))}
    </g>
  );
}

export function Harbour({ parts, children }: { parts: Record<PartId, number>; children?: preact.ComponentChildren }) {
  return (
    <div class="dz-scene">
      <svg viewBox="-90 0 540 170" preserveAspectRatio="xMidYMax slice" role="img" aria-label="Limandaki gemin">
        <defs>
          <linearGradient id="dz-sky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stop-color="#1b2a5a" />
            <stop offset="0.6" stop-color="#5a4a8c" />
            <stop offset="1" stop-color="#e08b84" />
          </linearGradient>
          <linearGradient id="dz-sea" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stop-color="#2d6f96" />
            <stop offset="1" stop-color="#0c2447" />
          </linearGradient>
        </defs>
        <rect x="-90" width="540" height="170" fill="url(#dz-sky)" />
        <circle cx="286" cy="44" r="17" fill="#ffe9c0" />
        {[-70, -34, 20, 62, 110, 222, 250, 345, 400, 436].map((x, i) => (
          <circle key={x} cx={x} cy={14 + ((i * 17) % 40)} r="1.1" fill="#fff" opacity="0.8" />
        ))}
        <path d="M205 118 Q250 76 300 100 T372 92 T450 104 V130 H205 Z M-90 104 Q-50 84 -10 104 T50 118 V130 H-90 Z" fill="#33305c" />
        <rect x="318" y="58" width="11" height="42" fill="#f3e6d2" />
        <rect x="318" y="70" width="11" height="8" fill="#e0525f" />
        <rect x="316" y="51" width="15" height="8" rx="2" fill="#ffe28a" class="dz-lantern" />
        <rect x="-90" y="112" width="540" height="58" fill="url(#dz-sea)" />
        <g class="dz-bob">
          <Ship parts={parts} />
        </g>
        <path class="dz-wave" d="M-130 128 q20 -9 40 0 t40 0 t40 0 t40 0 t40 0 t40 0 t40 0 t40 0 t40 0 t40 0 t40 0 t40 0 t40 0 t40 0 t40 0 V170 H-130 Z" fill="#17406b" opacity="0.85" />
        <path class="dz-wave slow" d="M-130 142 q20 -8 40 0 t40 0 t40 0 t40 0 t40 0 t40 0 t40 0 t40 0 t40 0 t40 0 t40 0 t40 0 t40 0 t40 0 t40 0 V170 H-130 Z" fill="#0f2d55" />
        <path d="M256 122 H450 V130 H256 Z M268 130 h6 v40 h-6 Z M300 130 h6 v40 h-6 Z M334 130 h6 v40 h-6 Z M380 130 h6 v40 h-6 Z M424 130 h6 v40 h-6 Z" fill="#5a3b26" />
        <ellipse cx="60" cy="116" rx="90" ry="9" fill="#ffffff1f" class="dz-mist" />
        <ellipse cx="280" cy="108" rx="110" ry="8" fill="#ffffff1a" class="dz-mist slow" />
      </svg>
      {children}
    </div>
  );
}

const COL = 56;
const nodeX = (step: number) => 54 + step * COL;
const nodeY = (i: number, n: number) => 105 + (i - (n - 1) / 2) * 62;
const reward = (m: number) => (m >= 170 ? '💎' : m >= 130 ? '💰' : m <= 80 ? '🪙' : '');

/** The voyage: six steps, the ones ahead in the fog. */
export function TripMap({ trip, chosen, onPick }: { trip: Trip; chosen: number | null; onPick: (i: number) => void }) {
  // The path taken is not kept; done steps sit on the middle line.
  const at = trip.step - 1;
  return (
    <svg class="dz-map" viewBox="0 0 360 210" role="group" aria-label={`Sefer haritası, ${trip.step + 1}. durak`}>
      <rect width="360" height="210" rx="14" fill="url(#dz-map-sea)" />
      <defs>
        <radialGradient id="dz-map-sea" cx="0.2" cy="0.5" r="1">
          <stop offset="0" stop-color="#256a8f" />
          <stop offset="1" stop-color="#0d2348" />
        </radialGradient>
        <filter id="dz-blur" x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="7" />
        </filter>
      </defs>
      {trip.map.map((nodes, s) => {
        const from = s === 0 ? [[12, 105]] : s <= trip.step ? [[nodeX(s - 1), 105]] : trip.map[s - 1].map((_, i, a) => [nodeX(s - 1), nodeY(i, a.length)]);
        const to = s < trip.step ? [[nodeX(s), 105]] : nodes.map((_, i) => [nodeX(s), nodeY(i, nodes.length)]);
        return from.flatMap((a) =>
          to.map((b, i) => (
            <line key={`${s}-${a[1]}-${b[1]}`} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} class={`dz-road ${s < trip.step ? 'done' : s === trip.step ? 'next' : ''} ${s === trip.step && chosen === i ? 'on' : ''}`} />
          )),
        );
      })}
      {trip.map.map((nodes, s) => {
        if (s < trip.step) {
          const l = trip.log[s];
          return (
            <g key={s} transform={`translate(${nodeX(s)} 105)`} class="dz-node done">
              <circle r="15" />
              <text y="1">{STOPS[l.k].icon}</text>
              <text y="27" class="dz-node-stars">{l.s >= 0 ? '★'.repeat(l.s) + '☆'.repeat(3 - l.s) : ''}</text>
            </g>
          );
        }
        return nodes.map((n: MapNode, i) => {
          const now = s === trip.step;
          const stop = STOPS[n.k];
          return (
            <g
              key={`${s}-${i}`}
              transform={`translate(${nodeX(s)} ${nodeY(i, nodes.length)})`}
              class={`dz-node ${now ? 'now' : 'later'} ${now && chosen === i ? 'on' : ''}`}
              {...(now
                ? {
                    role: 'button',
                    tabIndex: 0,
                    'aria-label': stop.name + (n.w ? (n.w > 0 ? ', rüzgâr arkadan' : ', rüzgâr karşıdan') : ''),
                    'aria-pressed': chosen === i,
                    onClick: () => onPick(i),
                    onKeyDown: (e: KeyboardEvent) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onPick(i)),
                  }
                : {})}
            >
              {now && <circle r="25" class="dz-hit" />}
              <circle r={now ? 20 : 14} />
              <text y="1">{stop.icon}</text>
              {n.m !== undefined && reward(n.m) && (
                <text x={now ? 17 : 12} y={now ? -14 : -10} class="dz-node-reward">
                  {reward(n.m)}
                </text>
              )}
              {n.w && (
                <g class={`dz-wind ${n.w > 0 ? 'tail' : 'head'}`} transform={`translate(${now ? -17 : -12} ${now ? -14 : -10})`}>
                  <circle r={now ? 8 : 6} />
                  <text y="0.5">{n.w > 0 ? '»' : '«'}</text>
                </g>
              )}
            </g>
          );
        });
      })}
      {trip.step < 5 && (
        <g class="dz-fog" filter="url(#dz-blur)">
          {Array.from({ length: 5 - trip.step }, (_, k) => {
            const x = nodeX(trip.step + 1 + k);
            return <ellipse key={k} cx={x + 6} cy={k % 2 ? 70 : 140} rx="40" ry="46" opacity={0.18 + k * 0.05} />;
          })}
        </g>
      )}
      <text x={at < 0 ? 14 : nodeX(at)} y={at < 0 ? 105 : 78} class="dz-map-ship">
        ⛵
      </text>
    </svg>
  );
}
