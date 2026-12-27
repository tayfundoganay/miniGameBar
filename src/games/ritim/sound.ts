/**
 * Beeps for the rhythm game. Safari only lets a page make sound after the
 * player has touched it, and the game plays its pattern without a touch. So the
 * first tap anywhere (joining the room is enough) wakes the audio up, and it
 * sleeps until a rhythm game is on the screen.
 */
let audio: AudioContext | null = null;
let games = 0;

const wake = () => audio?.resume().catch(() => undefined);
const rest = () => {
  if (audio && !games) void audio.suspend().catch(() => undefined);
};

/** Runs inside a tap. Safari also stops the sound after a call or Siri ("interrupted"): the next tap brings it back. */
function onGesture() {
  try {
    if (audio && (!games || audio.state === 'running')) return;
    audio ??= new AudioContext();
    void wake()?.then(rest);
  } catch {
    // Sound is a bonus; the flashes carry the rhythm.
  }
}

if (typeof document !== 'undefined') {
  // Not pointerdown: Safari does not count it as a touch that may start sound.
  for (const type of ['touchend', 'click', 'keydown']) document.addEventListener(type, onGesture, { capture: true, passive: true });
}

/** While a rhythm game is open. Returns the cleanup. */
export function listenToRhythm(): () => void {
  games++;
  void wake();
  return () => {
    games--;
    rest();
  };
}

export function beep(high: boolean) {
  if (audio?.state !== 'running') {
    void wake();
    return;
  }
  const o = audio.createOscillator();
  const g = audio.createGain();
  o.frequency.value = high ? 880 : 520;
  g.gain.setValueAtTime(0.18, audio.currentTime);
  g.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + 0.12);
  o.connect(g).connect(audio.destination);
  o.start();
  o.stop(audio.currentTime + 0.13);
}
