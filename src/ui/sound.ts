import { useEffect, useState } from 'preact/hooks';

/**
 * Short notification sounds, made on the spot (no files to download). Phones
 * only allow sound after a touch, so the first tap anywhere wakes it up; on
 * iPhones the silent switch mutes it, and music keeps playing.
 */

/** Notes of each cue: frequency (Hz), start and length (seconds). */
const CUES = {
  join: [[660, 0, 0.12]],
  start: [[440, 0, 0.12], [587, 0.12, 0.2]],
  turn: [[784, 0, 0.1], [1047, 0.1, 0.22]],
  win: [[523, 0, 0.12], [659, 0.12, 0.12], [784, 0.24, 0.12], [1047, 0.36, 0.4]],
  end: [[523, 0, 0.14], [392, 0.14, 0.3]],
} satisfies Record<string, [number, number, number][]>;

export type Cue = keyof typeof CUES;

const KEY = 'mgb.sound';
const VOLUME = 0.12;
/** The audio sleeps when nothing played for this long, so it costs no battery. */
const SLEEP_MS = 2000;

let on = true;
try {
  on = localStorage.getItem(KEY) !== 'off';
} catch {
  /* storage blocked: sound is on for this visit */
}
const listeners = new Set<(on: boolean) => void>();

let audio: AudioContext | null = null;
let sleep: ReturnType<typeof setTimeout> | undefined;

const rest = () => {
  clearTimeout(sleep);
  sleep = setTimeout(() => void audio?.suspend().catch(() => undefined), SLEEP_MS);
};

function onGesture() {
  if (!on || audio) return;
  try {
    // Mix with the player's music instead of stopping it (Safari 16.4+).
    const session = (navigator as { audioSession?: { type: string } }).audioSession;
    if (session) session.type = 'ambient';
    audio = new AudioContext();
    void audio.resume().catch(() => undefined);
    rest();
  } catch {
    // No sound here; everything it says is on the screen too.
  }
}

if (typeof document !== 'undefined') {
  // Not pointerdown: Safari does not count it as a touch that may start sound.
  for (const type of ['touchend', 'click', 'keydown']) document.addEventListener(type, onGesture, { capture: true, passive: true });
}

export function playCue(cue: Cue): void {
  if (!on || !audio) return;
  const ctx = audio;
  clearTimeout(sleep);
  void ctx
    .resume()
    .then(() => {
      const t0 = ctx.currentTime + 0.02;
      for (const [hz, at, len] of CUES[cue]) {
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.type = 'triangle';
        o.frequency.value = hz;
        g.gain.setValueAtTime(0.0001, t0 + at);
        g.gain.exponentialRampToValueAtTime(VOLUME, t0 + at + 0.015);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + at + len);
        o.connect(g).connect(ctx.destination);
        o.start(t0 + at);
        o.stop(t0 + at + len + 0.02);
      }
    })
    .catch(() => undefined)
    .finally(rest);
}

/** A short buzz on phones that have it (Android; iPhones do not let pages do this). */
export function buzz(ms: number): void {
  if (on) navigator.vibrate?.(ms);
}

function setSound(next: boolean): void {
  on = next;
  try {
    localStorage.setItem(KEY, next ? 'on' : 'off');
  } catch {
    /* not remembered */
  }
  for (const cb of [...listeners]) cb(next);
  if (next) {
    onGesture();
    playCue('turn');
  }
}

export function useSound(): [boolean, (on: boolean) => void] {
  const [now, setNow] = useState(on);
  useEffect(() => {
    listeners.add(setNow);
    return () => void listeners.delete(setNow);
  }, []);
  return [now, setSound];
}
