import type { SupabaseClient } from '@supabase/supabase-js';

let pending: Promise<SupabaseClient> | undefined;

/**
 * The page's one Supabase client, loaded on first use. supabase-js is the
 * largest part of the bundle, so it is fetched as its own chunk: the home page
 * paints without it and it downloads while the player types a name.
 */
export function supabaseClient(url: string, key: string): Promise<SupabaseClient> {
  pending ??= import('@supabase/supabase-js').then(({ createClient }) =>
    createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
      realtime: { params: { eventsPerSecond: 30 } },
    }),
  );
  return pending;
}
