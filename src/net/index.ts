import { LocalTransport } from './localTransport';
import { SupabaseTransport } from './supabaseTransport';
import type { Transport } from './transport';

/**
 * Public Supabase project used for Realtime rooms. The publishable key is meant
 * to ship to browsers; build-time env vars override these (e.g. for a dev project).
 */
const DEFAULT_SUPABASE_URL = 'https://scdhkdubgcdizmwbmvgs.supabase.co';
const DEFAULT_SUPABASE_KEY = 'sb_publishable_1UuHBOFvrouBZFFDjCSAmw_zz3O76yk';

let cached: Transport | undefined;

/**
 * Online (Supabase) by default. `?yerel` in the URL forces the same-browser
 * transport, which is handy for local testing without a network.
 */
export function getTransport(): Transport {
  if (cached) return cached;
  const cfg = supabaseConfig();
  cached = cfg ? new SupabaseTransport(cfg.url, cfg.key) : new LocalTransport();
  return cached;
}

/** Supabase project to use, or null in `?yerel` mode (no network). */
export function supabaseConfig(): { url: string; key: string } | null {
  const env = import.meta.env;
  const url = ((env.VITE_SUPABASE_URL as string | undefined) || DEFAULT_SUPABASE_URL).replace(/\/rest\/v1\/?$/, '');
  const key = (env.VITE_SUPABASE_ANON_KEY as string | undefined) || DEFAULT_SUPABASE_KEY;
  const forceLocal = typeof location !== 'undefined' && new URLSearchParams(location.search).has('yerel');
  return url && key && !forceLocal ? { url, key } : null;
}

export function isOnline(): boolean {
  return getTransport() instanceof SupabaseTransport;
}
