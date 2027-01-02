import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';

/** One row of games that scrolls sideways. `onAll` opens the whole shelf as a list. */
export function Shelf({ icon, label, count, onAll, children }: { icon: string; label: string; count?: number; onAll?: () => void; children: ComponentChildren }) {
  const row = useRef<HTMLDivElement>(null);
  const [overflows, setOverflows] = useState(false);
  useEffect(() => {
    const el = row.current;
    if (!el) return;
    const sync = () => setOverflows(el.scrollWidth > el.clientWidth + 8);
    sync();
    const watch = new ResizeObserver(sync);
    watch.observe(el);
    return () => watch.disconnect();
  }, [count]);
  const slide = (by: number) => row.current?.scrollBy({ left: by * row.current.clientWidth * 0.85, behavior: 'smooth' });
  return (
    <section class="shelf" aria-label={label}>
      <div class="shelf-head">
        <h3>
          <span aria-hidden="true">{icon}</span> {label}
        </h3>
        {overflows && <span class="shelf-arrows">
          <button type="button" aria-label={`${label}: geri kaydır`} onClick={() => slide(-1)}>
            ‹
          </button>
          <button type="button" aria-label={`${label}: ileri kaydır`} onClick={() => slide(1)}>
            ›
          </button>
        </span>}
        {onAll && (
          <button type="button" class="shelf-all" aria-label={`${label}: ${count} oyunun tümü`} onClick={onAll}>
            Tümü ({count})
          </button>
        )}
      </div>
      <div class="shelf-row" ref={row}>
        {children}
      </div>
    </section>
  );
}
