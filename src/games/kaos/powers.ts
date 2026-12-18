/**
 * Power-ups shared by the arena games (Kaos Meydanı, Sıcak Bomba).
 * One appears on a free cell every POWER_EVERY_MS (at most MAX_POWERS on the
 * board); walking over it gives its effect at once.
 */
export type PowerKind = 'hiz' | 'kalkan' | 'ters';

export interface Power {
  x: number;
  y: number;
  k: PowerKind;
}

export const POWER_EVERY_MS = 9_000;
export const MAX_POWERS = 2;
export const POWER_MS: Record<PowerKind, number> = { hiz: 5_000, kalkan: 6_000, ters: 5_000 };
export const POWER_KINDS: PowerKind[] = ['hiz', 'kalkan', 'ters'];

export const POWER_INFO: Record<PowerKind, { icon: string; name: string; text: string }> = {
  hiz: { icon: '👟', name: 'Hız', text: '5 sn iki kat hızlı yürürsün' },
  kalkan: { icon: '🛡️', name: 'Kalkan', text: '6 sn şok ve ters sana işlemez' },
  ters: { icon: '🔀', name: 'Ters', text: '5 sn rakiplerin yön tuşları ters çalışır' },
};

/** Effect timers a character carries. */
export interface PowerTimers {
  speedUntil: number;
  shieldUntil: number;
  confusedUntil: number;
}

export const noPowers = (): PowerTimers => ({ speedUntil: 0, shieldUntil: 0, confusedUntil: 0 });

type Dir = 'u' | 'd' | 'l' | 'r';
const REVERSE: Record<Dir, Dir> = { u: 'd', d: 'u', l: 'r', r: 'l' };

/** A confused character's direction keys work the other way round. */
export function steer(d: Dir | null, t: PowerTimers, now: number): Dir | null {
  return d && now < t.confusedUntil ? REVERSE[d] : d;
}

/** A new power-up on a random free cell, or null when there is no room. */
export function spawnPower(rng: () => number, size: number, free: (x: number, y: number) => boolean): Power | null {
  const k = POWER_KINDS[Math.floor(rng() * POWER_KINDS.length)];
  for (let i = 0; i < 60; i++) {
    const x = Math.floor(rng() * size);
    const y = Math.floor(rng() * size);
    if (free(x, y)) return { x, y, k };
  }
  return null;
}

/** Gives `who` the effect of `kind`. "Ters" confuses everyone else who has no shield. */
export function applyPower<T extends PowerTimers>(chars: Record<string, T>, who: string, kind: PowerKind, now: number, live: string[]): Record<string, T> {
  const out = { ...chars };
  const until = now + POWER_MS[kind];
  if (kind === 'hiz') out[who] = { ...out[who], speedUntil: until };
  else if (kind === 'kalkan') out[who] = { ...out[who], shieldUntil: until };
  else for (const p of live) if (p !== who && now >= out[p].shieldUntil) out[p] = { ...out[p], confusedUntil: until };
  return out;
}
