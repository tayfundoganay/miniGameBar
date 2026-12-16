import { LocalTransport } from './localTransport';
import { SupabaseTransport } from './supabaseTransport';
import type { Transport } from './transport';

let cached: Transport | undefined;

/** Online (Supabase) when keys are configured at build time, otherwise same-browser tabs. */
export function getTransport(): Transport {
  if (cached) return cached;
  const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
  const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
  cached = url && key ? new SupabaseTransport(url, key) : new LocalTransport();
  return cached;
}

export function isOnline(): boolean {
  return getTransport() instanceof SupabaseTransport;
}
