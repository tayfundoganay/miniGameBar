import { useEffect, useState } from 'preact/hooks';
import './newVersion.css';

/** The script file of a page; its name changes with every release. */
const scriptOf = (html: string) => /assets\/index-[\w-]+\.js/.exec(html)?.[0];

const EVERY_MS = 10 * 60 * 1000;
/** Coming back to the page asks again, but not more often than this. */
const GAP_MS = 60 * 1000;

/** True once the site was updated after this page was opened. */
function useNewVersion(): boolean {
  const [stale, setStale] = useState(false);
  useEffect(() => {
    const mine = scriptOf(document.querySelector<HTMLScriptElement>('script[type="module"][src]')?.src ?? '');
    if (!mine || stale) return;
    let last = Date.now();
    const check = async () => {
      if (document.visibilityState !== 'visible' || Date.now() - last < GAP_MS) return;
      last = Date.now();
      try {
        const res = await fetch(location.pathname, { cache: 'no-store' });
        const live = res.ok ? scriptOf(await res.text()) : undefined;
        if (live && live !== mine) setStale(true);
      } catch {
        /* offline: ask again later */
      }
    };
    const t = setInterval(() => void check(), EVERY_MS);
    document.addEventListener('visibilitychange', check);
    return () => {
      clearInterval(t);
      document.removeEventListener('visibilitychange', check);
    };
  }, [stale]);
  return stale;
}

/**
 * Friends who opened the site before and after an update would play different
 * versions together. `quiet` keeps the notice away while a game runs.
 */
export function NewVersion({ quiet = false }: { quiet?: boolean }) {
  const stale = useNewVersion();
  if (!stale || quiet) return null;
  return (
    <div class="new-version" role="status">
      <span>✨ Sitenin yeni sürümü çıktı.</span>
      <button class="btn small primary" type="button" onClick={() => location.reload()}>
        Yenile
      </button>
    </div>
  );
}
