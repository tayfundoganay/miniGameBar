import { useEffect } from 'preact/hooks';
import type { RefObject } from 'preact';
import { stableHeight } from './mobile';

/** A board never gets smaller than this part of its normal width. */
const MIN_SHARE = 0.6;
/** Boards shrink at once but only grow back when there is this much room, so a longer status line does not make them jump. */
const GROW_PX = 40;
const MARGIN = 8;

/** Board width that takes `overflow` px off its height. Pure, for tests. */
export function fittedWidth(width: number, height: number, overflow: number): number {
  if (overflow <= 0 || width <= 0 || height <= 0) return width;
  return Math.max(Math.floor(width - (overflow * width) / height), Math.ceil(width * MIN_SHARE));
}

/** The part of the game that must be on the screen ends here: hints and score details may stay below. */
function lastNeeded(board: HTMLElement, stage: HTMLElement): Element {
  let root: HTMLElement = board;
  while (root.parentElement && root.parentElement !== stage && !root.parentElement.classList.contains('race-stage')) root = root.parentElement;
  const marked = root.querySelectorAll('[data-fit-end]');
  if (marked.length) return marked[marked.length - 1];
  if (root === board) return board;
  let last = root.lastElementChild;
  while (last && last !== board && !last.contains(board) && last.matches('.hint, details')) last = last.previousElementSibling;
  return last ?? board;
}

/**
 * Phones: shrinks the game's board just enough that the board and the buttons
 * under it are on one screen, whatever the phone's size. A game opts in with
 * `data-fit` on its board (any element whose height follows its width) and may
 * mark the last thing that has to be visible with `data-fit-end`.
 */
export function useFitBoard(stage: RefObject<HTMLElement | null>, on: boolean) {
  useEffect(() => {
    const el = stage.current;
    if (!on || !el || typeof ResizeObserver === 'undefined') return;
    let raf = 0;
    const clear = (b: HTMLElement) => b.style.removeProperty('--fit');
    const fit = () => {
      const screen = stableHeight();
      for (const board of el.querySelectorAll<HTMLElement>('[data-fit]')) {
        const before = parseFloat(board.style.getPropertyValue('--fit')) || 0;
        clear(board);
        // Layout size: a board that is just popping in is still scaled down.
        const box = { width: board.offsetWidth || board.clientWidth, height: board.offsetHeight || board.clientHeight };
        const end = lastNeeded(board, el).getBoundingClientRect().bottom + window.scrollY;
        const width = fittedWidth(box.width, box.height, end + MARGIN - screen);
        if (width >= box.width) continue;
        board.style.setProperty('--fit', `${before && width > before && width - before < GROW_PX ? before : width}px`);
      }
    };
    const later = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(fit);
    };
    fit();
    const sizes = new ResizeObserver(later);
    sizes.observe(el);
    window.addEventListener('resize', later);
    return () => {
      cancelAnimationFrame(raf);
      sizes.disconnect();
      window.removeEventListener('resize', later);
      el.querySelectorAll<HTMLElement>('[data-fit]').forEach(clear);
    };
  }, [on]);
}
