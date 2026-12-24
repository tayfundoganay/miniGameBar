import { createContext } from 'preact';
import { useContext, useEffect, useRef, useState, type Dispatch, type StateUpdater } from 'preact/hooks';

/**
 * Race views run only on the player's own device, so their progress would be
 * gone after a reload. `RaceRunner` provides a keeper that saves what a view
 * declares with `useKept` / `useKeptRef` and hands it back when the player
 * returns to the same round. Without a keeper (Sis Denizi, relay races) these
 * are plain `useState` / `useRef`.
 *
 * Keep what the player earned and where they are, not short effects or timers.
 * Values must survive JSON (sets are fine).
 */
export interface Keeper {
  get(name: string): unknown;
  /** Registers how to read the current value when it is time to save. */
  bind(name: string, read: () => unknown): void;
  /** How long the round's clock had been running when the player came back (ms, 0 for a fresh start). */
  elapsed: number;
}

export const KeeperContext = createContext<Keeper | null>(null);

export function useKept<T>(name: string, init: T | (() => T)): [T, Dispatch<StateUpdater<T>>] {
  const keeper = useContext(KeeperContext);
  const [value, set] = useState<T>(() => {
    const saved = keeper?.get(name);
    if (saved !== undefined) return saved as T;
    return typeof init === 'function' ? (init as () => T)() : init;
  });
  keeper?.bind(name, () => value);
  return [value, set];
}

export function useKeptRef<T>(name: string, init: T): { current: T } {
  const keeper = useContext(KeeperContext);
  const first = useRef(true);
  const ref = useRef<T>(init);
  if (first.current) {
    first.current = false;
    const saved = keeper?.get(name);
    if (saved !== undefined) ref.current = saved as T;
  }
  keeper?.bind(name, () => ref.current);
  return ref;
}

/** Ms the round had been running before this page opened it. */
export function useResumedMs(): number {
  return useContext(KeeperContext)?.elapsed ?? 0;
}

/** An effect that skips the first render, so it does not wipe progress that was just handed back. */
export function useChange(fn: () => void, deps: unknown[]): void {
  const mounted = useRef(false);
  useEffect(() => {
    if (mounted.current) fn();
    mounted.current = true;
  }, deps);
}

// ---- Saved form ----

export function encodeKept(value: unknown): string {
  return JSON.stringify(value, (_, v) => (v instanceof Set ? { $set: [...v] } : v));
}

export function decodeKept(json: string): unknown {
  return JSON.parse(json, (_, v) => (v && typeof v === 'object' && Array.isArray(v.$set) ? new Set(v.$set) : v));
}
