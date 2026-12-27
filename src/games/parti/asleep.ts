import type { PlayerId } from '../../core/types';

/**
 * Somebody who put the phone down should not make the others wait again and
 * again: whoever lets the clock run out counts as asleep until their next
 * move, and nobody waits the full time for a sleeper.
 */

/** How long the others wait when only sleepers are missing. */
export const NAP_MS = 4_000;
/** The same when something has to be written: they may be back and typing. */
export const NAP_WRITE_MS = 20_000;

export const sleep = (asleep: PlayerId[], missed: PlayerId[]): PlayerId[] => [...asleep, ...missed.filter((p) => !asleep.includes(p))];
export const wake = (asleep: PlayerId[], p: PlayerId): PlayerId[] => (asleep.includes(p) ? asleep.filter((q) => q !== p) : asleep);

/** The end of a phase everybody plays at once: near as soon as only sleepers are missing. */
export const napEnd = (end: number, now: number, missing: PlayerId[], asleep: PlayerId[], ms = NAP_MS): number => (end && missing.length && missing.every((p) => asleep.includes(p)) ? Math.min(end, now + ms) : end);
